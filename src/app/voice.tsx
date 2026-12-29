import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { View } from 'tamagui';

import { showToast } from '@/components/ui/toast';
import { fetchLibraryPlaylists, LIKE_PLAYLIST_NAME } from '@/features/library/library-api';
import { libraryActions } from '@/features/library/store';
import { playCollection } from '@/features/player/play-collection';
import { playerActions, usePlayer } from '@/features/player/store';
import type { PlayerTrack } from '@/features/player/types';
import { fetchPlaylistTracks } from '@/features/playlist/playlist-api';
import { searchSongs, type SearchSongsPage } from '@/features/search/search-api';
import { bootstrapMobileApi } from '@/lib/kugou-api';

/**
 * 小爱语音指令落点：原生 ProviderService（酷我 kwmusicauto 协议）
 * 收到指令后转成 kugou://voice?action=...&name=...&singer=... 打开本页执行。
 */
function first(value: string | string[] | undefined): string {
  if (Array.isArray(value)) {
    return String(value[0] ?? '').trim();
  }
  return String(value ?? '').trim();
}

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, '');
}

// 搜出来同名但分低/伴奏/翻唱/DJ 版很常见，按“歌名 + 歌手 + 是否原版”打分，避免歌名对却放错版本。
const VARIANT_PATTERN = /(伴奏|纯音乐|翻唱|翻自|cover|remix|\bdj\b|串烧|铃声|片段|试听|live|现场|女声|男声|加速|降调|升调|钢琴版|吉他版|卡拉|ktv|instrumental|inst\.)/i;

function scoreTrack(track: PlayerTrack, targetName: string, targetSinger: string): number {
  const title = normalize(track.title);
  const artist = normalize(track.artist);
  let score = 0;

  if (targetName) {
    if (title === targetName) {
      score += 100;
    } else if (title.startsWith(targetName) || targetName.startsWith(title)) {
      score += 55;
    } else if (title.includes(targetName) || targetName.includes(title)) {
      score += 35;
    } else {
      return -1;
    }
  }

  if (targetSinger) {
    if (artist === targetSinger) {
      score += 60;
    } else if (artist.includes(targetSinger) || targetSinger.includes(artist)) {
      score += 45;
    } else {
      score -= 10;
    }
  }

  if (VARIANT_PATTERN.test(track.title)) {
    score -= 45;
  }
  return score;
}

function pickTrack(tracks: PlayerTrack[], name: string, singer: string): PlayerTrack | null {
  if (!tracks.length) {
    return null;
  }
  const targetName = normalize(name);
  const targetSinger = normalize(singer);
  if (!targetName) {
    return (
      tracks.find((track) => targetSinger && scoreTrack(track, '', targetSinger) > 0) ??
      tracks.find((track) => !VARIANT_PATTERN.test(track.title)) ??
      tracks[0]
    );
  }

  let best: PlayerTrack | null = null;
  let bestScore = 0;
  for (const track of tracks) {
    const score = scoreTrack(track, targetName, targetSinger);
    if (score > bestScore) {
      best = track;
      bestScore = score;
    }
  }
  return best;
}

/** 小爱/语义槽位传来的可能是“播放周杰伦的晴天”这类整句，去掉口语前缀再搜。 */
function cleanVoiceKeyword(raw: string): string {
  const cleaned = raw
    .trim()
    .replace(/^(小爱同学|小爱)[，,：:\s]*/i, '')
    .replace(/^(请|帮我|给我|我想听|我想|我要)?\s*(播放|放一首|放一首歌|放|来一首|来首|听一下|听听|听|搜索|搜一下|找一下|找)\s*/i, '')
    .replace(/(这首歌|这首|吧|呗|谢谢)[。.!！?？\s]*$/i, '')
    .trim();
  return cleaned || raw.trim();
}

async function searchAndPick(keyword: string, name: string, singer: string): Promise<{
  page: SearchSongsPage;
  track: PlayerTrack | null;
}> {
  const page = await searchSongs(keyword, 1);
  return { page, track: pickTrack(page.tracks, name, singer) };
}

type VoiceListSong = {
  name?: string;
  singer?: string;
  album?: string;
  rid?: number | string;
};

function parseVoiceList(raw: string): VoiceListSong[] {
  if (!raw) {
    return [];
  }
  try {
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) {
      return [];
    }
    return parsed.filter((item): item is VoiceListSong => Boolean(item) && typeof item === 'object');
  } catch {
    return [];
  }
}

export default function VoiceScreen() {
  const params = useLocalSearchParams<Record<string, string | string[]>>();
  const router = useRouter();
  const player = usePlayer();
  const playerRef = useRef(player);
  playerRef.current = player;
  const lastHandled = useRef('');

  const stamp = first(params.ts);
  const actionRaw = first(params.action);
  const action = actionRaw.includes('.')
    ? actionRaw.slice(actionRaw.lastIndexOf('.') + 1).toUpperCase()
    : actionRaw.toUpperCase();

  useEffect(() => {
    const token = `${stamp}|${actionRaw}`;
    if (lastHandled.current === token) {
      return;
    }
    lastHandled.current = token;

    let cancelled = false;

    async function run() {
      const name = first(params.name);
      const singer = first(params.singer);
      const album = first(params.album);
      const explicitKeyword = first(params.keyword) || first(params.keywords) || first(params.query);
      const listRaw = first(params.music_all_list_key);
      const list = parseVoiceList(listRaw);

      const goHome = () => {
        if (!cancelled) {
          router.replace('/');
        }
      };

      const playSearchResult = async (keyword: string, title: string, artist: string) => {
        await bootstrapMobileApi();
        const { page, track } = await searchAndPick(keyword, title, artist);
        if (cancelled) {
          return;
        }
        if (!track || !page.tracks.length) {
          showToast(`没找到「${title || keyword}」`);
          goHome();
          return;
        }
        const index = Math.max(
          0,
          page.tracks.findIndex((item) => item.hash === track.hash)
        );
        await playerActions.playTracks(page.tracks, index);
        if (cancelled) {
          return;
        }
        showToast(`正在播放：${track.title} - ${track.artist}`);
        router.replace('/player');
      };

      const playVoiceList = async () => {
        const items = list.slice(0, 12).filter((item) => (item.name || '').trim());
        if (!items.length) {
          if (name) {
            await playSearchResult([name, singer, album].filter(Boolean).join(' '), name, singer);
          } else {
            goHome();
          }
          return;
        }
        await bootstrapMobileApi();
        const settled = await Promise.allSettled(
          items.map((item) =>
            searchAndPick(
              [item.name, item.singer].filter(Boolean).join(' '),
              item.name ?? '',
              item.singer ?? ''
            )
          )
        );
        const tracks: PlayerTrack[] = [];
        const seen = new Set<string>();
        for (const result of settled) {
          if (result.status !== 'fulfilled') {
            continue;
          }
          const track = result.value.track;
          if (track && !seen.has(track.hash)) {
            seen.add(track.hash);
            tracks.push(track);
          }
        }
        if (cancelled) {
          return;
        }
        if (!tracks.length) {
          showToast('没找到歌单里的歌');
          goHome();
          return;
        }
        const rawIndex = Number.parseInt(first(params.music_index_key), 10);
        const startIndex = Number.isFinite(rawIndex) && rawIndex > 0 ? Math.min(rawIndex, tracks.length - 1) : 0;
        await playerActions.playTracks(tracks, startIndex);
        if (cancelled) {
          return;
        }
        showToast(`正在播放：${tracks[startIndex].title} - ${tracks[startIndex].artist}`);
        router.replace('/player');
      };

      try {
        switch (action) {
          case 'SEARCH_MUSIC':
          case 'PLAY_MUSIC':
          case 'PREFETCH_MUSIC':
          case 'PLAY_INSERT_MUSIC':
          case 'PLAY_ALL_MUSIC':
          case 'PLAY_COMMON_MUSIC_LIST': {
            if (list.length) {
              await playVoiceList();
              return;
            }
            const rawKeyword =
              explicitKeyword ||
              [name, singer].filter(Boolean).join(' ') ||
              [name, singer, album].filter(Boolean).join(' ');
            const keyword = explicitKeyword ? cleanVoiceKeyword(explicitKeyword) : rawKeyword;
            if (!keyword) {
              goHome();
              return;
            }
            await playSearchResult(keyword, name, singer);
            return;
          }
          case 'PLAY_FAVORITE':
          case 'PLAY_MY_FAVORITE':
          case 'PLAY_LIKE': {
            await bootstrapMobileApi();
            const playlists = await fetchLibraryPlaylists();
            const favorite =
              playlists.find((item) => item.isLike) ??
              playlists.find((item) => item.name === LIKE_PLAYLIST_NAME);
            if (!favorite) {
              showToast('没找到「我喜欢」歌单，请先登录酷狗账号');
              goHome();
              return;
            }
            const firstPage = await fetchPlaylistTracks(favorite.gid, 1);
            if (!firstPage.tracks.length) {
              showToast('「我喜欢」里还没有歌曲');
              goHome();
              return;
            }
            await playCollection({
              tracks: firstPage.tracks,
              startIndex: 0,
              loadedPage: 1,
              hasMore: firstPage.hasMore,
              loadPage: (page) => fetchPlaylistTracks(favorite.gid, page),
            });
            if (cancelled) {
              return;
            }
            showToast(`正在播放「我喜欢」：${firstPage.tracks[0].title}`);
            router.replace('/player');
            return;
          }
          case 'FAV_MUSIC': {
            await bootstrapMobileApi();
            const current = playerRef.current.track;
            if (!current) {
              showToast('当前没有正在播放的歌曲');
              goHome();
              return;
            }
            const result = await libraryActions.toggleLike(current);
            showToast(result === 'liked' ? `已加入「我喜欢」：${current.title}` : `已移出「我喜欢」：${current.title}`);
            goHome();
            return;
          }
          case 'LIKE_CURRENT':
          case 'UNLIKE_CURRENT': {
            await bootstrapMobileApi();
            const current = playerRef.current.track;
            if (!current) {
              goHome();
              return;
            }
            try {
              const result = await libraryActions.setLiked(current, action === 'LIKE_CURRENT');
              showToast(result === 'liked' ? `已加入「我喜欢」：${current.title}` : `已移出「我喜欢」：${current.title}`);
            } catch (error) {
              showToast(error instanceof Error ? error.message : '收藏操作失败');
            }
            goHome();
            return;
          }
          case 'MEDIA_BUTTON': {
            const keyCode = first(params.keyCode);
            if (keyCode === '87') {
              playerActions.next();
            } else if (keyCode === '88') {
              playerActions.previous();
            } else if (keyCode === '127' || keyCode === '86') {
              if (playerRef.current.playing) {
                playerActions.pause();
              }
            } else if (keyCode === '126' || keyCode === '85') {
              if (keyCode === '85') {
                playerActions.toggle();
              } else if (!playerRef.current.playing) {
                playerActions.toggle();
              }
            }
            goHome();
            return;
          }
          case 'PLAY_RADIO': {
            showToast('暂不支持语音播放电台');
            goHome();
            return;
          }
          case 'PLAY_RECENT': {
            showToast('暂不支持语音播放最近播放');
            goHome();
            return;
          }
          case 'PLAY_LOCAL': {
            showToast('暂不支持语音播放本地歌曲');
            goHome();
            return;
          }
          case 'OPEN_APP': {
            goHome();
            return;
          }
          default: {
            goHome();
          }
        }
      } catch (error) {
        if (!cancelled) {
          showToast(error instanceof Error ? error.message : '语音指令执行失败');
          goHome();
        }
      }
    }

    void run();

    return () => {
      cancelled = true;
    };
    // 仅在深链参数变化时重新执行
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stamp, actionRaw]);

  return <View flex={1} backgroundColor="$background" />;
}