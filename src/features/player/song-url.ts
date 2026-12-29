import { normalizeDurationMs } from '@/lib/format';
import { mobileApi } from '@/lib/kugou-api';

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
};

async function requestSongUrl(track: PlayerTrack, freePart: 0 | 1): Promise<SongUrlResult> {
  const response = await mobileApi.song_url({
    hash: track.hash,
    album_id: track.albumId ?? 0,
    album_audio_id: track.albumAudioId ?? 0,
    free_part: freePart,
  });

  const body = toRecord(response.body);
  const status = Number(body.status ?? 0);
  const urls = [
    ...collectUrls(body.url),
    ...collectUrls(body.backupUrl),
    ...collectUrls(body.backup_url),
  ];

  return { body, status, urls };
}

/** 解析歌曲真实播放地址；无版权/需付费时抛 PlaybackUnavailableError。 */
export async function resolveSongSource(track: PlayerTrack): Promise<ResolvedSongSource> {
  if (track.source === 'cloud') {
    return resolveCloudSource(track);
  }

  // 先请求完整歌曲地址（有 VIP / 免费歌曲直接拿到完整版）；拿不到再退而拿试听片段，
  // 避免一开始就只要 free_part 导致有会员也播到一半断掉。
  let result = await requestSongUrl(track, 0);
  let trial = false;
  if (!result.urls.length) {
    result = await requestSongUrl(track, 1);
    trial = result.urls.length > 0;
  }

  if (!result.urls.length) {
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
