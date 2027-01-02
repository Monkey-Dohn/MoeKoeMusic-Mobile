import {
  clearAllPreloadedSources,
  clearPreloadedSource,
  createAudioPlayer,
  preload as preloadAudio,
  setAudioModeAsync,
  type AudioLockScreenOptions,
  type AudioMetadata,
  type AudioPlayer,
  type AudioStatus,
} from 'expo-audio';
import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';

import { router } from 'expo-router';

import { showToast } from '@/components/ui/toast';
import { hydrateQQAccount } from '@/features/qq/qq-api';
import { sizedImage } from '@/lib/format';

import { loadLyricLines } from './lyrics';
import { PlaybackUnavailableError } from './song-url';
import { applySoundEffect, setSoundEffect as changeSoundEffect, type SoundEffectId } from './sound-effects';
import { prefetchSongSource, resolveSongSource, resolveSongSourceFast } from './song-url';
import type { LyricLine, LyricsStatus, PlayMode, PlayerTrack } from './types';

export type PlayerState = {
  queue: PlayerTrack[];
  index: number;
  track: PlayerTrack | null;
  playing: boolean;
  buffering: boolean;
  loading: boolean;
  mode: PlayMode;
  error: string;
  lyrics: LyricLine[];
  lyricsStatus: LyricsStatus;
};

export type ProgressState = {
  positionMs: number;
  durationMs: number;
};

const INITIAL_PLAYER_STATE: PlayerState = {
  queue: [],
  index: -1,
  track: null,
  playing: false,
  buffering: false,
  loading: false,
  mode: 'sequence',
  error: '',
  lyrics: [],
  lyricsStatus: 'idle',
};

const INITIAL_PROGRESS_STATE: ProgressState = {
  positionMs: 0,
  durationMs: 0,
};

function createStore<T extends object>(initial: T) {
  let state = initial;
  const listeners = new Set<() => void>();

  return {
    getState: () => state,
    getInitialState: () => initial,
    setState(partial: Partial<T>) {
      let changed = false;
      for (const key of Object.keys(partial) as (keyof T)[]) {
        if (!Object.is(state[key], partial[key])) {
          changed = true;
          break;
        }
      }

      if (!changed) {
        return;
      }

      state = { ...state, ...partial };
      for (const listener of listeners) {
        listener();
      }
    },
    subscribe(listener: () => void) {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
  };
}

const playerStore = createStore(INITIAL_PLAYER_STATE);
const progressStore = createStore(INITIAL_PROGRESS_STATE);

const PLAY_MODE_STORAGE_KEY = 'player_play_mode';
let playModeUserChanged = false;

function isValidPlayMode(value: string | null): value is PlayMode {
  return value === 'sequence' || value === 'shuffle' || value === 'single';
}

function savePlayMode(mode: PlayMode) {
  playModeUserChanged = true;
  void SecureStore.setItemAsync(PLAY_MODE_STORAGE_KEY, mode).catch(() => {});
}

// 启动时恢复上次选择的播放模式，避免语音点歌/首次播放又回到顺序播放。
void SecureStore.getItemAsync(PLAY_MODE_STORAGE_KEY)
  .then((saved) => {
    if (!playModeUserChanged && isValidPlayMode(saved)) {
      playerStore.setState({ mode: saved });
    }
  })
  .catch(() => {});

let audioPlayer: AudioPlayer | null = null;
let loadSequence = 0;
let failStreak = 0;
let recoverAttempts = 0;
let recoverInFlight = false;
let lastFailureAt = 0;
let trialNoticeHash = '';
let lastObservedPosition = -1;
let lastProgressAt = 0;
let advanceTimer: ReturnType<typeof setTimeout> | null = null;
let prefetchTimers: ReturnType<typeof setTimeout>[] = [];
let clearPreloadTimer: ReturnType<typeof setTimeout> | null = null;
let audioPreloadToken = 0;
let preloadedAudioHash = '';
let preloadingAudioHash = '';
let loadedAt = 0;
let finishedSequence = -1;
let finishedAt = 0;
let plannedShuffleIndex = -1;
let preloadReadySequence = -1;
let pendingAudioPreload: { track: PlayerTrack; sourceUri: string; sequence: number } | null = null;
// 每次“建立新队列”都会自增；后台补齐歌单剩余曲目时靠它判断队列是否已被替换。
let queueGeneration = 0;

function clearPrefetchTimers() {
  for (const timer of prefetchTimers) {
    clearTimeout(timer);
  }
  prefetchTimers = [];
}

function resetAudioPreloadState() {
  if (clearPreloadTimer) {
    clearTimeout(clearPreloadTimer);
    clearPreloadTimer = null;
  }
  audioPreloadToken += 1;
  preloadedAudioHash = '';
  preloadingAudioHash = '';
  preloadReadySequence = -1;
  pendingAudioPreload = null;
}

/**
 * 换曲后延迟清理旧的内存预载，避免把刚替换进去的预载字节立刻清掉。
 * 清理完成后再启动下一首的音频预载，避免旧清理把新预载一起删掉。
 */
function scheduleClearPreloadedAudio(sequence: number) {
  if (clearPreloadTimer) {
    clearTimeout(clearPreloadTimer);
  }
  clearPreloadTimer = setTimeout(() => {
    clearPreloadTimer = null;
    audioPreloadToken += 1;
    preloadedAudioHash = '';
    preloadingAudioHash = '';
    void clearAllPreloadedSources()
      .catch(() => {})
      .finally(() => {
        if (sequence !== loadSequence) {
          return;
        }
        preloadReadySequence = sequence;
        const pending = pendingAudioPreload;
        pendingAudioPreload = null;
        if (pending && pending.sequence === sequence) {
          preloadTrackAudio(pending.track, pending.sourceUri, pending.sequence);
        }
      });
  }, 1200);
}

function queueNextAudioPreload(track: PlayerTrack, sourceUri: string, sequence: number) {
  if (sequence !== loadSequence || !sourceUri) {
    return;
  }
  if (preloadReadySequence === sequence) {
    preloadTrackAudio(track, sourceUri, sequence);
    return;
  }
  pendingAudioPreload = { track, sourceUri, sequence };
}

function preloadTrackAudio(track: PlayerTrack, sourceUri: string, sequence: number) {
  if (!sourceUri || preloadedAudioHash === track.hash || preloadingAudioHash === track.hash) {
    return;
  }
  preloadingAudioHash = track.hash;
  const token = audioPreloadToken;
  void preloadAudio({ uri: sourceUri }, { preferredForwardBufferDuration: 10 })
    .then(() => {
      if (token !== audioPreloadToken || sequence !== loadSequence) {
        void clearPreloadedSource({ uri: sourceUri }).catch(() => {});
        return;
      }
      preloadedAudioHash = track.hash;
    })
    .catch(() => {
      // 预载失败不影响正常网络播放
    })
    .finally(() => {
      if (preloadingAudioHash === track.hash) {
        preloadingAudioHash = '';
      }
    });
}

function resolvePlannedShuffleIndex(queueLength: number, index: number): number {
  if (queueLength <= 1) {
    return -1;
  }
  if (plannedShuffleIndex < 0 || plannedShuffleIndex >= queueLength || plannedShuffleIndex === index) {
    let candidate = index;
    while (candidate === index) {
      candidate = Math.floor(Math.random() * queueLength);
    }
    plannedShuffleIndex = candidate;
  }
  return plannedShuffleIndex;
}

/**
 * 当前曲目开始播放后立刻预取下一首播放地址（API 可能耗时，不能依赖后台定时器），
 * 旧内存预载清理后再预载下一首音频字节；上一首地址稍后预取。
 */
function schedulePrefetchAround() {
  clearPrefetchTimers();
  const { queue, index, mode } = playerStore.getState();
  if (queue.length < 2 || index < 0) {
    return;
  }

  const nextIndex = mode === 'shuffle'
    ? resolvePlannedShuffleIndex(queue.length, index)
    : (index + 1) % queue.length;
  const prevIndex = (index - 1 + queue.length) % queue.length;
  const sequence = loadSequence;

  const prefetchNext = (preloadAudio: boolean) => {
    const state = playerStore.getState();
    const track = state.queue[nextIndex];
    if (!track || track.hash === state.track?.hash) {
      return;
    }
    const promise = prefetchSongSource(track);
    if (!promise) {
      return;
    }
    promise
      .then((source) => {
        if (sequence !== loadSequence) {
          return;
        }
        const latest = playerStore.getState();
        if (latest.queue[nextIndex]?.hash !== track.hash || latest.track?.hash === track.hash) {
          return;
        }
        if (preloadAudio) {
          queueNextAudioPreload(track, source.uri, sequence);
        }
      })
      .catch(() => {});
  };

  // 下一首：立即请求地址；音频字节交给 scheduleClearPreloadedAudio 清理完旧预载后再开始。
  if (nextIndex >= 0 && nextIndex !== index) {
    prefetchNext(true);
  }

  // 上一首只预取地址，不预载音频，稍后执行避免和下一首抢网络。
  if (prevIndex !== nextIndex && prevIndex !== index) {
    const timer = setTimeout(() => {
      prefetchTimers = prefetchTimers.filter((item) => item !== timer);
      if (sequence !== loadSequence) {
        return;
      }
      prefetchSongSource(playerStore.getState().queue[prevIndex]);
    }, 2600);
    prefetchTimers.push(timer);
  }
}

// 锁屏/通知栏/语音助手的控制：原生补丁(scripts/apply-patches.mjs)开放了上一首/下一首，
// 通知栏按钮为 上一首 | 播放暂停 | 下一首，命令经 SharedObject 的 remoteCommand 事件回到 JS。
const LOCK_SCREEN_OPTIONS: AudioLockScreenOptions = {
  showSeekForward: true,
  showSeekBackward: true,
};

function lockScreenMetadataFor(track: PlayerTrack): AudioMetadata {
  return {
    title: track.title,
    artist: track.artist,
    albumTitle: track.album,
    artworkUrl: sizedImage(track.coverUrl, 480) ?? undefined,
  };
}

function ensureAudioPlayer(): AudioPlayer {
  if (audioPlayer) {
    return audioPlayer;
  }

  audioPlayer = createAudioPlayer(null, { updateInterval: 500 });
  audioPlayer.addListener('playbackStatusUpdate', handlePlaybackStatus);
  applySoundEffect(audioPlayer);
  // 原生补丁：媒体会话/通知栏/语音助手发来的 上一首/下一首 命令
  (audioPlayer as unknown as {
    addListener: (event: string, listener: (payload: { command?: string }) => void) => void;
  }).addListener('remoteCommand', (payload) => {
    if (payload?.command === 'next') {
      void skip(1);
    } else if (payload?.command === 'previous') {
      void skip(-1);
    }
  });
  void setAudioModeAsync({
    playsInSilentMode: true,
    shouldPlayInBackground: true,
    interruptionMode: 'mixWithOthers',
  });

  return audioPlayer;
}

function handlePlaybackStatus(status: AudioStatus) {
  const current = progressStore.getState();
  const positionMs = Math.max(0, Math.round(status.currentTime * 1000));
  const durationMs = status.duration > 0 ? Math.round(status.duration * 1000) : current.durationMs;
  progressStore.setState({ positionMs, durationMs });

  const state = playerStore.getState();
  const playing = status.playing;
  const buffering = status.isBuffering && !status.playing;
  if (state.playing !== playing || state.buffering !== buffering) {
    playerStore.setState({ playing, buffering });
  }

  // 看门狗：进度连续 10 秒不动（卡缓冲 / 网络断流）时主动续播或切歌。
  const now = Date.now();
  if (positionMs !== lastObservedPosition) {
    lastObservedPosition = positionMs;
    lastProgressAt = now;
  }
  const waiting = status.playing || status.isBuffering;
  const notNearEnd = durationMs <= 0 || positionMs < durationMs - 800;
  if (waiting && notNearEnd && lastProgressAt > 0 && now - lastProgressAt > 10000 && !state.loading) {
    lastProgressAt = now;
    handlePlaybackFailure('播放停滞');
    return;
  }

  // 播放中途出错（CDN 断流 / 链接过期等）：尝试续播，失败则自动下一首，避免一直卡住。
  if (status.error && state.track && !state.loading) {
    handlePlaybackFailure(status.error);
    return;
  }

  if (status.didJustFinish || status.playbackState === 'ended') {
    // 正在换曲加载时忽略旧曲目残留的结束状态，避免连续跳歌。
    if (state.loading) {
      return;
    }
    // 切歌瞬间可能收到上一首的结束事件，避免把刚加载的新歌误跳下一首。
    if (Date.now() - loadedAt < 1200) {
      return;
    }
    handleTrackFinished();
  }
}

function handlePlaybackFailure(_message: string) {
  const state = playerStore.getState();
  const track = state.track;
  if (!track || state.loading || recoverInFlight) {
    return;
  }

  const now = Date.now();
  if (now - lastFailureAt < 1500) {
    return;
  }
  lastFailureAt = now;

  const { positionMs, durationMs } = progressStore.getState();
  // 已经播到结尾附近，按正常播完处理。
  if (durationMs > 0 && positionMs >= durationMs - 1500) {
    handleTrackFinished();
    return;
  }

  if (recoverAttempts < 2) {
    recoverAttempts += 1;
    recoverInFlight = true;
    const sequence = loadSequence;
    const resumeAt = Math.max(0, positionMs - 900);
    void (async () => {
      try {
        const source = await resolveSongSource(track);
        if (sequence !== loadSequence) {
          return;
        }
        const player = ensureAudioPlayer();
        player.replace({ uri: source.uri });
        player.setActiveForLockScreen(true, lockScreenMetadataFor(track), LOCK_SCREEN_OPTIONS);
        if (source.durationMs > 0) {
          progressStore.setState({ durationMs: source.durationMs });
        }
        await player.seekTo(resumeAt / 1000);
        player.play();
        applySoundEffect(player);
      } catch {
        if (sequence === loadSequence) {
          handlePlaybackFailureFinal();
        }
      } finally {
        recoverInFlight = false;
      }
    })();
    return;
  }

  handlePlaybackFailureFinal();
}

function handlePlaybackFailureFinal() {
  recoverInFlight = false;
  const { queue } = playerStore.getState();
  if (queue.length > 1) {
    playerStore.setState({ playing: false, buffering: false });
    void skip(1, true);
    return;
  }
  audioPlayer?.pause();
  playerStore.setState({ playing: false, buffering: false, error: '播放中断，请重试' });
}

function handleTrackFinished() {
  const now = Date.now();
  if (finishedSequence === loadSequence && now - finishedAt < 1500) {
    return;
  }
  finishedSequence = loadSequence;
  finishedAt = now;

  const { mode, queue } = playerStore.getState();

  if (mode === 'single' || queue.length <= 1) {
    const player = ensureAudioPlayer();
    const sequence = loadSequence;
    void player.seekTo(0).then(() => {
      if (sequence !== loadSequence) {
        return;
      }
      player.play();
      if (finishedSequence === sequence) {
        finishedSequence = -1;
      }
    });
    return;
  }

  void skip(1, true);
}

function pickNextIndex(step: 1 | -1, auto: boolean): number {
  const { queue, index, mode } = playerStore.getState();
  if (!queue.length) {
    return -1;
  }

  if (mode === 'shuffle' && queue.length > 1 && (auto || step === 1)) {
    if (
      auto &&
      plannedShuffleIndex >= 0 &&
      plannedShuffleIndex < queue.length &&
      plannedShuffleIndex !== index
    ) {
      const candidate = plannedShuffleIndex;
      plannedShuffleIndex = -1;
      return candidate;
    }
    let candidate = index;
    while (candidate === index) {
      candidate = Math.floor(Math.random() * queue.length);
    }
    return candidate;
  }

  return (index + step + queue.length) % queue.length;
}

function errorMessageOf(error: unknown): string {
  if (typeof error === 'string') return error.trim();
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string') return message.trim();
  }
  return '';
}

/**
 * 新包名（com.tencent.qqmusic1）是独立安装的全新 App，旧登录不会自动带过来。
 * QQ 曲库取播放地址必须有登录态：未登录时直接引导登录，不再把整队列塞进去逐首失败。
 */
async function ensureQQLoginFor(track: PlayerTrack): Promise<void> {
  if (track.source !== 'qq') {
    return;
  }
  const account = await hydrateQQAccount();
  if (account) {
    return;
  }
  showToast('请先登录 QQ 音乐');
  router.push('/qq-login');
  throw new PlaybackUnavailableError('请先登录 QQ 音乐');
}

async function loadTrackAt(index: number, options?: { autoplay?: boolean }) {
  const { queue } = playerStore.getState();
  const track = queue[index];
  if (!track) {
    return;
  }

  if (advanceTimer) {
    clearTimeout(advanceTimer);
    advanceTimer = null;
  }
  clearPrefetchTimers();
  resetAudioPreloadState();

  // 解析新歌 URL 时让上一首继续播放到 replace 生效，避免切歌瞬间出现空档，
  // 也避免播放器被提前 pause 导致前台服务被系统降级/回收。
  const sequence = ++loadSequence;
  recoverAttempts = 0;
  recoverInFlight = false;
  lastFailureAt = 0;
  lastObservedPosition = -1;
  lastProgressAt = 0;
  plannedShuffleIndex = -1;
  playerStore.setState({
    index,
    track,
    loading: true,
    error: '',
    lyrics: [],
    lyricsStatus: 'idle',
  });
  progressStore.setState({ positionMs: 0, durationMs: track.durationMs ?? 0 });

  try {
    const source = await resolveSongSourceFast(track);
    if (sequence !== loadSequence) {
      return;
    }

    const player = ensureAudioPlayer();
    player.replace({ uri: source.uri });
    // 每次换曲重新激活即可同步刷新锁屏元数据;Android 侧同时启动前台服务,
    // 保证息屏后台连续播放不受系统 3 分钟限制。
    player.setActiveForLockScreen(true, lockScreenMetadataFor(track), LOCK_SCREEN_OPTIONS);
    if (options?.autoplay !== false) {
      player.play();
    }
    applySoundEffect(player);

    if (source.trial && trialNoticeHash !== track.hash) {
      trialNoticeHash = track.hash;
      showToast('当前为 VIP 试听片段，登录并领取 VIP 可听完整版');
    }

    failStreak = 0;
    loadedAt = Date.now();
    playerStore.setState({ loading: false });
    if (source.durationMs > 0) {
      progressStore.setState({ durationMs: source.durationMs });
    }
    scheduleClearPreloadedAudio(sequence);
    schedulePrefetchAround();

  } catch (error) {
    if (sequence !== loadSequence) {
      return;
    }

    failStreak += 1;
    const message = errorMessageOf(error) || '播放失败，请稍后重试';
    const needLogin = message.includes('登录');
    // 解析失败时确保旧音频不会顶着新歌名继续播放。
    audioPlayer?.pause();
    playerStore.setState({
      loading: false,
      playing: false,
      buffering: false,
      lyricsStatus: 'empty',
      error: message,
    });

    if (needLogin) {
      showToast(message);
      router.push('/qq-login');
      return;
    }

    const { queue: currentQueue } = playerStore.getState();
    const maxStreak = Math.min(currentQueue.length, 6);
    if (currentQueue.length > 1 && failStreak < maxStreak) {
      advanceTimer = setTimeout(() => {
        advanceTimer = null;
        void skip(1, true);
      }, 1400);
    }
  }
}

async function loadLyricsFor(track: PlayerTrack, sequence: number) {
  try {
    const lines = await loadLyricLines(track);
    if (sequence !== loadSequence) {
      return;
    }

    playerStore.setState({
      lyrics: lines,
      lyricsStatus: lines.length ? 'ready' : 'empty',
    });
  } catch {
    if (sequence === loadSequence) {
      playerStore.setState({ lyrics: [], lyricsStatus: 'error' });
    }
  }
}

async function skip(step: 1 | -1, auto = false) {
  const nextIndex = pickNextIndex(step, auto);
  if (nextIndex < 0) {
    return;
  }

  await loadTrackAt(nextIndex);
}

/** 当前队列的 generation 是否仍是 expected（供后台补齐判断队列是否已被替换/清空）。 */
export function isCurrentQueueGeneration(expected: number): boolean {
  return expected === queueGeneration;
}

export const playerActions = {
  async loadLyrics() {
    const { track, lyricsStatus } = playerStore.getState();
    if (!track || (lyricsStatus !== 'idle' && lyricsStatus !== 'error')) {
      return;
    }

    const sequence = loadSequence;
    playerStore.setState({ lyricsStatus: 'loading' });
    await loadLyricsFor(track, sequence);
  },

  /**
   * 用一批曲目建立新队列并从 startIndex 开始播放。
   * 返回本次队列的 generation，供 appendTracks 后台补齐时校验队列未被替换；
   * 无可播曲目时返回 null。
   */
  async playTracks(tracks: PlayerTrack[], startIndex = 0): Promise<number | null> {
    const playable = tracks.filter((track) => track.hash);
    if (!playable.length) {
      return null;
    }

    const targetHash = tracks[startIndex]?.hash;
    const index = Math.max(
      0,
      playable.findIndex((track) => track.hash === targetHash)
    );

    await ensureQQLoginFor(playable[index]);

    failStreak = 0;
    const generation = ++queueGeneration;
    playerStore.setState({ queue: playable });
    await loadTrackAt(index);
    return generation;
  },

  /**
   * 把后续分页的曲目追加到当前队列末尾（按 hash 去重）。
   * generation 与当前队列不一致（队列已被替换/清空）时不追加并返回 false。
   */
  appendTracks(tracks: PlayerTrack[], generation: number): boolean {
    if (generation !== queueGeneration) {
      return false;
    }

    const { queue } = playerStore.getState();
    if (!queue.length) {
      return false;
    }

    const seen = new Set(queue.map((track) => track.hash));
    const fresh = tracks.filter((track) => track.hash && !seen.has(track.hash));
    if (fresh.length) {
      playerStore.setState({ queue: [...queue, ...fresh] });
    }

    return true;
  },

  async playTrackNow(track: PlayerTrack) {
    if (!track.hash) {
      return;
    }

    await ensureQQLoginFor(track);

    const { queue, index } = playerStore.getState();
    const existing = queue.findIndex((item) => item.hash === track.hash);
    if (existing >= 0) {
      await loadTrackAt(existing);
      return;
    }

    // 插播只是把歌插到当前曲目之后，不改变队列归属：
    // 歌单的后台补齐继续追加到队尾，顺序仍与歌单一致。
    const nextQueue = [...queue];
    nextQueue.splice(index + 1, 0, track);
    failStreak = 0;
    playerStore.setState({ queue: nextQueue });
    await loadTrackAt(index + 1);
  },

  pause() {
    playerStore.getState().track && audioPlayer?.pause();
  },

  toggle() {
    const { track, playing, loading, error } = playerStore.getState();
    if (!track || loading) {
      return;
    }

    if (error) {
      void loadTrackAt(playerStore.getState().index);
      return;
    }

    const player = ensureAudioPlayer();
    if (playing) {
      player.pause();
      return;
    }

    const { positionMs, durationMs } = progressStore.getState();
    if (durationMs > 0 && positionMs >= durationMs - 300) {
      void player.seekTo(0);
    }
    player.play();
  },

  next() {
    void skip(1);
  },

  previous() {
    void skip(-1);
  },

  seekToMs(positionMs: number) {
    const { track } = playerStore.getState();
    if (!track || !audioPlayer) {
      return;
    }

    const { durationMs } = progressStore.getState();
    const clamped = Math.max(0, durationMs > 0 ? Math.min(positionMs, durationMs) : positionMs);
    progressStore.setState({ positionMs: clamped });
    void audioPlayer.seekTo(clamped / 1000);
  },

  setMode(mode: PlayMode) {
    playerStore.setState({ mode });
    savePlayMode(mode);
  },

  cycleMode() {
    const { mode } = playerStore.getState();
    const order: PlayMode[] = ['sequence', 'shuffle', 'single'];
    const next = order[(order.indexOf(mode) + 1) % order.length];
    playerStore.setState({ mode: next });
    savePlayMode(next);
    return next;
  },

  setSoundEffect(id: SoundEffectId) {
    changeSoundEffect(id, audioPlayer);
  },

  async jumpTo(index: number) {
    const { queue } = playerStore.getState();
    if (index < 0 || index >= queue.length) {
      return;
    }

    await loadTrackAt(index);
  },

  removeAt(index: number) {
    const { queue, index: currentIndex } = playerStore.getState();
    if (index < 0 || index >= queue.length) {
      return;
    }

    const nextQueue = queue.filter((_, itemIndex) => itemIndex !== index);

    if (!nextQueue.length) {
      playerActions.clearQueue();
      return;
    }

    if (index === currentIndex) {
      playerStore.setState({ queue: nextQueue });
      void loadTrackAt(Math.min(index, nextQueue.length - 1));
      return;
    }

    playerStore.setState({
      queue: nextQueue,
      index: index < currentIndex ? currentIndex - 1 : currentIndex,
    });
  },

  clearQueue() {
    loadSequence += 1;
    queueGeneration += 1;
    if (advanceTimer) {
      clearTimeout(advanceTimer);
      advanceTimer = null;
    }
    clearPrefetchTimers();
    resetAudioPreloadState();
    plannedShuffleIndex = -1;
    finishedSequence = -1;

    audioPlayer?.pause();
    audioPlayer?.clearLockScreenControls();
    playerStore.setState({
      ...INITIAL_PLAYER_STATE,
      mode: playerStore.getState().mode,
    });
    progressStore.setState(INITIAL_PROGRESS_STATE);
  },
};

export function getPlayerState(): PlayerState {
  return playerStore.getState();
}

export function subscribePlayerState(listener: () => void): () => void {
  return playerStore.subscribe(listener);
}

export function usePlayer(): PlayerState {
  return useSyncExternalStore(
    playerStore.subscribe,
    playerStore.getState,
    playerStore.getInitialState
  );
}

/** 仅订阅“是否有曲目”这一布尔值，供布局类组件使用，避免高频重渲染。 */
export function useHasTrack(): boolean {
  return useSyncExternalStore(
    playerStore.subscribe,
    () => Boolean(playerStore.getState().track),
    () => false
  );
}

export function usePlayerProgress(): ProgressState {
  return useSyncExternalStore(
    progressStore.subscribe,
    progressStore.getState,
    progressStore.getInitialState
  );
}

type ProgressSelection = string | number | boolean | null | undefined;

export function usePlayerProgressSelector<T extends ProgressSelection>(
  selector: (state: ProgressState) => T
): T {
  return useSyncExternalStore(
    progressStore.subscribe,
    () => selector(progressStore.getState()),
    () => selector(progressStore.getInitialState())
  );
}
