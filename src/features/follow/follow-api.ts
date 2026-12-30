import type { PlayerTrack } from '@/features/player/types';
import {
  pickAlbumAudioId,
  pickNumber,
  pickStringLike,
  pickText,
  toRecord,
  toRecords,
} from '@/lib/api-parse';
import { normalizeDurationMs, sizedImage, splitArtistTitle } from '@/lib/format';
import { bootstrapMobileApi, mobileApi } from '@/lib/kugou-api';

export type FollowedArtist = {
  id: string;
  name: string;
  avatarUrl: string | null;
  fansCount: number;
  signature: string;
};

export type FollowUpdate = {
  id: string;
  title: string;
  subtitle: string;
  date: string;
  coverUrl: string | null;
  albumId?: string;
  track?: PlayerTrack;
};

function findObjectArray(value: unknown): Record<string, unknown>[] {
  if (Array.isArray(value)) {
    return toRecords(value);
  }
  if (!value || typeof value !== 'object') {
    return [];
  }
  const record = value as Record<string, unknown>;
  for (const key of ['lists', 'list', 'info', 'album_list', 'albums', 'songs', 'song_list', 'data']) {
    const candidate = record[key];
    if (Array.isArray(candidate) && candidate.length) {
      return toRecords(candidate);
    }
  }
  return [];
}

export async function fetchFollowedArtists(page = 1): Promise<FollowedArtist[]> {
  await bootstrapMobileApi();
  const response = await mobileApi.user_follow({ page, pagesize: 30 });
  const body = toRecord(response.body);
  const data = toRecord(body.data);
  const raw = Array.isArray(body.data)
    ? toRecords(body.data)
    : findObjectArray(data.lists).length
      ? findObjectArray(data.lists)
      : findObjectArray(data.info).length
        ? findObjectArray(data.info)
        : findObjectArray(data.list).length
          ? findObjectArray(data.list)
          : findObjectArray(body);

  const seen = new Set<string>();
  return raw
    .map<FollowedArtist | null>((item) => {
      const id = pickStringLike(item.userid, item.user_id, item.singerid, item.id);
      const name = pickText(item.nickname, item.user_name, item.singername, item.name);
      if (!id || !name || seen.has(id)) {
        return null;
      }
      seen.add(id);
      return {
        id,
        name,
        avatarUrl: sizedImage(
          pickText(item.pic, item.avatar, item.user_pic, item.imgurl, item.sizable_avatar),
          180
        ),
        fansCount: pickNumber(item.fans, item.fanscount, item.fans_count),
        signature: pickText(item.signature, item.intro, item.remark),
      };
    })
    .filter((item): item is FollowedArtist => Boolean(item));
}

export async function fetchFollowUpdates(pagesize = 30): Promise<FollowUpdate[]> {
  await bootstrapMobileApi();
  const response = await mobileApi.artist_follow_newsongs({ pagesize, opt_sort: 1 });
  const body = toRecord(response.body);
  const data = toRecord(body.data);
  const raw = Array.isArray(body.data)
    ? toRecords(body.data)
    : findObjectArray(data.list).length
      ? findObjectArray(data.list)
      : findObjectArray(data.info).length
        ? findObjectArray(data.info)
        : findObjectArray(data.albums).length
          ? findObjectArray(data.albums)
          : findObjectArray(data.album_list).length
            ? findObjectArray(data.album_list)
            : findObjectArray(body);

  const updates: FollowUpdate[] = [];
  for (const item of raw) {
    const albumId = pickStringLike(item.album_id, item.albumid);
    const trackHash = pickText(item.hash, item.hash_128);
    const title = pickText(item.album_name, item.songname, item.audio_name, item.title, item.name);
    if (!title) {
      continue;
    }

    const authorName = pickText(item.author_name, item.singername, item.author);
    const date = pickText(item.publish_date, item.publish_time, item.pub_time, item.addtime);
    const cover = sizedImage(
      pickText(
        item.sizable_cover,
        item.cover,
        toRecord(item.trans_param).union_cover,
        item.imgurl
      ),
      320
    );

    let track: PlayerTrack | undefined;
    if (trackHash) {
      const parsed = splitArtistTitle(pickText(item.filename, item.songname, title));
      track = {
        hash: trackHash,
        title: parsed.title || title,
        artist: authorName || parsed.artist || '未知歌手',
        album: pickText(item.album_name) || undefined,
        coverUrl: cover,
        albumId: albumId || undefined,
        albumAudioId: pickAlbumAudioId(item) || undefined,
        durationMs: normalizeDurationMs(item.timelength ?? item.duration),
      };
    }

    if (!albumId && !track) {
      continue;
    }

    updates.push({
      id: `${albumId || trackHash}-${title}`,
      title,
      subtitle: authorName || '关注歌手',
      date,
      coverUrl: cover,
      albumId: albumId || undefined,
      track,
    });
  }

  return updates;
}
