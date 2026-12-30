import { pickNumber, pickStringLike, pickText, toRecord, toRecords } from '@/lib/api-parse';
import { formatPlayCount, normalizeDurationMs, sizedImage } from '@/lib/format';
import { bootstrapMobileApi, mobileApi } from '@/lib/kugou-api';

import type { PlayerTrack } from '@/features/player/types';

export type Audiobook = {
  albumId: string;
  name: string;
  author: string;
  intro: string;
  tag: string;
  coverUrl: string | null;
  playCountText: string;
  audioTotal: number;
};

function normalizeAudiobook(record: Record<string, unknown>): Audiobook | null {
  const albumId = pickStringLike(record.album_id, record.albumid, record.id);
  const name = pickText(record.album_name, record.name, record.title);
  if (!albumId || !name) {
    return null;
  }

  const authorRecord = toRecords(record.authors)[0];
  const tagInfo = toRecord(record.tag_info);

  return {
    albumId,
    name,
    author: pickText(
      record.author_name,
      record.author,
      authorRecord ? pickText(authorRecord.author_name) : '',
      '听书'
    ),
    intro: pickText(record.intro, record.description, record.full_intro),
    tag: pickText(tagInfo.tag_name, record.tag_name),
    coverUrl: sizedImage(pickText(record.sizable_cover, record.cover, record.cover_url), 360),
    playCountText: formatPlayCount(record.play_count ?? record.play_times),
    audioTotal: pickNumber(record.audio_total, record.total, record.count),
  };
}

export async function fetchAudiobooks(
  page: number
): Promise<{ items: Audiobook[]; hasMore: boolean }> {
  await bootstrapMobileApi();
  const response = await mobileApi.longaudio_daily_recommend({ page, pagesize: 20 });
  const data = toRecord(toRecord(response.body).data);
  const items = toRecords(data.albums)
    .map(normalizeAudiobook)
    .filter((item): item is Audiobook => Boolean(item));

  return {
    items,
    hasMore: !Boolean(data.is_end) && items.length > 0,
  };
}

export async function fetchAudiobookTracks(
  albumId: string,
  page: number,
  fallbackCover: string | null
): Promise<{ tracks: PlayerTrack[]; hasMore: boolean; total: number }> {
  await bootstrapMobileApi();
  const response = await mobileApi.longaudio_album_audios({
    album_id: String(albumId),
    page,
    pagesize: 30,
  });
  const body = toRecord(response.body);
  const rawList = Array.isArray(body.data) ? toRecords(body.data) : toRecords(toRecord(body.data).list);

  const tracks = rawList
    .map<PlayerTrack | null>((item) => {
      const hash = pickText(item.hash, item.hash_128);
      const title = pickText(item.audio_name, item.songname, item.name);
      if (!hash || !title) {
        return null;
      }

      const transParam = toRecord(item.trans_param);

      return {
        hash,
        title,
        artist: pickText(item.author_name, item.album_name, '听书'),
        album: pickText(item.album_name) || undefined,
        coverUrl:
          sizedImage(pickText(transParam.union_cover, item.cover), 240) ?? fallbackCover,
        albumId: pickStringLike(item.album_id) || String(albumId),
        albumAudioId: pickStringLike(item.album_audio_id) || undefined,
        durationMs: normalizeDurationMs(item.timelength ?? item.timelength_128 ?? item.duration),
      };
    })
    .filter((item): item is PlayerTrack => Boolean(item));

  const total = pickNumber(body.total, body.count);
  return {
    tracks,
    total,
    hasMore:
      tracks.length > 0 &&
      (total > 0 ? page * 30 < total : tracks.length >= 30),
  };
}
