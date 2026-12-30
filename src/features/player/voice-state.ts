import { File, Paths } from 'expo-file-system';

import { getLibrarySnapshot, subscribeLibraryState } from '@/features/library/store';

import { getPlayerState, subscribePlayerState } from './store';

const STATE_FILE_NAME = 'qq-voice-state.json';

export type QQVoiceStatePayload = {
  hash: string;
  title: string;
  artist: string;
  album: string;
  durationMs: number;
  index: number;
  playing: boolean;
  buffering: boolean;
  mode: string;
  liked: boolean;
  likedHashes: string[];
};

/** 写入文件供同进程的 QQ 语音 AIDL Service（小爱）读取当前曲目/收藏/播放状态。 */
export function writeVoiceState(payload: QQVoiceStatePayload) {
  try {
    const file = new File(Paths.document, STATE_FILE_NAME);
    if (!file.exists) {
      file.create({ overwrite: true });
    }
    file.write(JSON.stringify(payload));
  } catch {
    // 状态文件写失败不影响播放；小爱侧最多显示上一次的收藏/播放状态
  }
}

export function writeCurrentVoiceState() {
  try {
    const { track, playing, buffering, mode, index } = getPlayerState();
    const likedMap = getLibrarySnapshot().liked;
    const hash = track?.hash ?? '';
    writeVoiceState({
      hash,
      title: track?.title ?? '',
      artist: track?.artist ?? '',
      album: track?.album ?? '',
      durationMs: track?.durationMs ?? 0,
      index,
      playing,
      buffering,
      mode,
      liked: hash ? likedMap[hash] !== undefined : false,
      likedHashes: Object.keys(likedMap),
    });
  } catch {
    // 忽略读取 store 失败
  }
}

let stopWatcher: (() => void) | null = null;

/** 无界面（Headless）执行语音指令时，用非 React 订阅把播放状态同步给小爱。 */
export function startVoiceStateWatcher(): () => void {
  if (stopWatcher) {
    return stopWatcher;
  }
  const write = () => writeCurrentVoiceState();
  const unsubscribePlayer = subscribePlayerState(write);
  const unsubscribeLibrary = subscribeLibraryState(write);
  write();
  stopWatcher = () => {
    unsubscribePlayer();
    unsubscribeLibrary();
    stopWatcher = null;
  };
  return stopWatcher;
}
