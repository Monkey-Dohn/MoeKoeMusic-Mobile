import { normalizeDurationMs } from '@/lib/format';
import { mobileApi } from '@/lib/kugou-api';
import { resolveQQSongUrl } from '@/features/qq/qq-api';

import type { PlayerTrack } from './types';

type UnknownRecord = Record<string, unknown>;

function toRecord(value: unknown): UnknownRecord {
  return value && typeof value === 'object' ? (value as UnknownRecord) : {};
}

function collectUrls(value: unknown): string[] {
  if (typeof value === 'string' && value.trim()) {
    return [value.trim()];
  }

  if (Array.isArray(value)) {
    return value.filter((item): item is string => typeof item === 'string' && item.trim().length > 0);
  }

  return [];
}

export class PlaybackUnavailableError extends Error {}

export type ResolvedSongSource = {
  uri: string;
  durationMs: number;
  /** 仅拿到 VIP 试听片段时为 true。 */
  trial?: boolean;
};

type SongUrlResult = {
  body: UnknownRecord;
  status: number;
  urls: string[];
  hash: string;
};

async function requestSongUrl(
  track: PlayerTrack,
  freePart: 0 | 1,
  withIds = true
): Promise<SongUrlResult> {
  const response = await mobileApi.song_url({
    hash: track.hash,
    album_id: withIds ? track.albumId ?? 0 : 0,
    album_audio_id: withIds ? track.albumAudioId ?? 0 : 0,
    free_part: freePart,
  });

  const body = toRecord(response.body);
  const status = Number(body.status ?? 0);
  const urls = [
    ...collectUrls(body.url),
    ...collectUrls(body.backupUrl),
    ...collectUrls(body.backup_url),
  ];
  // 接口偶尔会带返回的 hash；不一致说明取到的不是这首歌，宁可不播也不要放错。
  const hash = typeof body.hash === 'string' ? body.hash.trim().toLowerCase() : '';

  return { body, status, urls, hash };
}

function urlsMatchTrack(result: SongUrlResult, track: PlayerTrack): boolean {
  return !result.hash || !track.hash || result.hash === track.hash.trim().toLowerCase();
}

/** 解析歌曲真实播放地址；无版权/需付费时抛 PlaybackUnavailableError。 */
export async function resolveSongSource(track: PlayerTrack): Promise<ResolvedSongSource> {
  if (track.source === 'qq') {
    try {
      return await resolveQQSongUrl(track);
    } catch (error) {
      throw new PlaybackUnavailableError(
        error instanceof Error && error.message ? error.message : '这首歌暂时无法播放'
      );
    }
  }

  if (track.source === 'cloud') {
    return resolveCloudSource(track);
  }

  // 1) 先用完整参数拿完整歌曲地址；2) 失败则退回只用 hash（不带 album_id/album_audio_id，
  // 防止某些接口的 audio_id 被错当 album_audio_id 导致 "Hash not found"）；
  // 3) 再拿不到才退而拿 VIP 试听片段。
  let result = await requestSongUrl(track, 0, true);
  if (!result.urls.length || !urlsMatchTrack(result, track)) {
    result = await requestSongUrl(track, 0, false);
  }

  let trial = false;
  if (!result.urls.length || !urlsMatchTrack(result, track)) {
    result = await requestSongUrl(track, 1, false);
    trial = result.urls.length > 0;
  }

  if (!result.urls.length || !urlsMatchTrack(result, track)) {
    if (result.status === 3) {
      throw new PlaybackUnavailableError('这首歌暂无版权，无法播放');
    }

    throw new PlaybackUnavailableError('这首歌需要 VIP，暂时无法播放');
  }

  return {
    uri: result.urls[0],
    durationMs: normalizeDurationMs(result.body.timeLength) || track.durationMs || 0,
    trial,
  };
}

type CachedSourceEntry = {
  promise: Promise<ResolvedSongSource>;
  resolvedAt: number;
};

// 切歌前预取相邻曲目的取流地址，避免每次点下一首都等 1~2 秒的取流接口。
// 酷狗播放地址有时效，缓存超过 10 分钟就丢弃重新解析。
const SOURCE_CACHE_TTL_MS = 10 * 60 * 1000;
const SOURCE_CACHE_MAX = 8;
const sourceCache = new Map<string, CachedSourceEntry>();

function sourceCacheKey(track: PlayerTrack): string {
  return `${track.source ?? 'kugou'}:${track.hash}:${track.albumId ?? 0}:${track.albumAudioId ?? 0}`;
}

function pruneSourceCache() {
  if (sourceCache.size <= SOURCE_CACHE_MAX) {
    return;
  }
  const resolved = [...sourceCache.entries()]
    .filter(([, entry]) => entry.resolvedAt > 0)
    .sort((a, b) => a[1].resolvedAt - b[1].resolvedAt);
  for (const [key] of resolved) {
    if (sourceCache.size <= SOURCE_CACHE_MAX) {
      break;
    }
    sourceCache.delete(key);
  }
}

function startSourcePrefetch(track: PlayerTrack): CachedSourceEntry {
  const key = sourceCacheKey(track);
  const now = Date.now();
  const existing = sourceCache.get(key);
  if (existing && (existing.resolvedAt === 0 || now - existing.resolvedAt < SOURCE_CACHE_TTL_MS)) {
    return existing;
  }
  if (existing) {
    sourceCache.delete(key);
  }

  const entry: CachedSourceEntry = {
    resolvedAt: 0,
    promise: null as unknown as Promise<ResolvedSongSource>,
  };
  const promise = resolveSongSource(track).then(
    (source) => {
      entry.resolvedAt = Date.now();
      pruneSourceCache();
      return source;
    },
    (error) => {
      if (sourceCache.get(key) === entry) {
        sourceCache.delete(key);
      }
      throw error;
    }
  );
  // 预取失败不弹全局未处理拒绝；真正切到这首歌时会再走正常报错流程。
  promise.catch(() => {});
  entry.promise = promise;
  sourceCache.set(key, entry);
  pruneSourceCache();
  return entry;
}

/** 后台预取一首歌的播放地址（失败静默），返回解析 Promise 供音频预载串联。 */
export function prefetchSongSource(track: PlayerTrack | null | undefined): Promise<ResolvedSongSource> | null {
  if (!track || !track.hash) {
    return null;
  }
  try {
    return startSourcePrefetch(track).promise;
  } catch {
    // 预取失败不影响当前播放
    return null;
  }
}

/** 切歌时优先使用预取结果；没有缓存再即时请求。 */
export async function resolveSongSourceFast(track: PlayerTrack): Promise<ResolvedSongSource> {
  if (!track.hash) {
    return resolveSongSource(track);
  }
  const key = sourceCacheKey(track);
  const existing = sourceCache.get(key);
  const now = Date.now();
  if (existing && (existing.resolvedAt === 0 || now - existing.resolvedAt < SOURCE_CACHE_TTL_MS)) {
    return existing.promise;
  }
  if (existing) {
    sourceCache.delete(key);
  }
  return startSourcePrefetch(track).promise;
}

/** 云盘歌曲的播放地址走 mcloud 专用接口。 */
async function resolveCloudSource(track: PlayerTrack): Promise<ResolvedSongSource> {
  const response = await mobileApi.user_cloud_url({
    hash: track.hash,
    album_audio_id: track.albumAudioId ?? 0,
    name: track.title,
  });

  const body = toRecord(response.body);
  const data = toRecord(body.data);
  const urls = collectUrls(data.url);

  if (Number(body.status ?? 0) !== 1 || !urls.length) {
    throw new PlaybackUnavailableError('云盘歌曲暂时无法播放');
  }

  return {
    uri: urls[0],
    durationMs: track.durationMs ?? 0,
  };
}
