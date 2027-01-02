import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Artwork } from '@/components/ui/artwork';
import { SongListItem } from '@/components/ui/song-list-item';
import { showToast } from '@/components/ui/toast';
import { playerActions, usePlayer } from '@/features/player/store';
import { showPlaybackError } from '@/features/player/play-error';
import type { PlayerTrack } from '@/features/player/types';
import {
  fetchQQArtistAlbums,
  fetchQQArtistSongs,
  type QQAlbum,
} from '@/features/qq/qq-api';
import { usePalette } from '@/hooks/use-palette';

const SONG_PAGE = 30;
const ALBUM_PAGE = 20;

function paramText(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

function avatarOf(mid: string): string {
  return `https://y.gtimg.cn/music/photo_new/T001R300x300M000${mid}.jpg`;
}

export default function QQArtistScreen() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const params = useLocalSearchParams<{ id?: string; name?: string; avatar?: string }>();
  const mid = paramText(params.id);
  const player = usePlayer();

  const [name, setName] = useState(paramText(params.name) || '歌手');
  const [avatar, setAvatar] = useState(paramText(params.avatar) || (mid ? avatarOf(mid) : null));
  const [tab, setTab] = useState<'song' | 'album'>('song');

  const [songs, setSongs] = useState<PlayerTrack[]>([]);
  const [songPage, setSongPage] = useState(1);
  const [songTotal, setSongTotal] = useState(0);
  const [songHasMore, setSongHasMore] = useState(false);
  const [songLoading, setSongLoading] = useState(true);
  const [songMore, setSongMore] = useState(false);
  const [songError, setSongError] = useState('');
  const songRun = useRef(0);

  const [albums, setAlbums] = useState<QQAlbum[]>([]);
  const [albumPage, setAlbumPage] = useState(1);
  const [albumHasMore, setAlbumHasMore] = useState(false);
  const [albumLoading, setAlbumLoading] = useState(false);
  const [albumMore, setAlbumMore] = useState(false);
  const [albumError, setAlbumError] = useState('');
  const [albumLoaded, setAlbumLoaded] = useState(false);
  const albumRun = useRef(0);

  const loadSongs = useCallback(
    async (page = 1, append = false) => {
      if (!mid) {
        setSongLoading(false);
        setSongError('歌手信息缺失');
        return;
      }
      const id = ++songRun.current;
      if (append) setSongMore(true);
      else setSongLoading(true);
      setSongError('');
      try {
        const result = await fetchQQArtistSongs(mid, page, SONG_PAGE);
        if (id !== songRun.current) return;
        setSongs((prev) => {
          if (!append) return result.tracks;
          const seen = new Set(prev.map((item) => item.hash));
          return [...prev, ...result.tracks.filter((item) => !seen.has(item.hash))];
        });
        setSongPage(page);
        setSongTotal(result.total);
        setSongHasMore(result.hasMore && result.tracks.length > 0);
        if (!append && !paramText(params.name) && result.tracks[0]?.artist) {
          setName(result.tracks[0].artist.split('/')[0]);
        }
      } catch (err) {
        if (id !== songRun.current) return;
        setSongError(err instanceof Error && err.message ? err.message : '歌手歌曲加载失败');
        if (append) showToast('加载更多失败');
      } finally {
        if (id === songRun.current) {
          setSongLoading(false);
          setSongMore(false);
        }
      }
    },
    [mid, params.name]
  );

  const loadAlbums = useCallback(
    async (page = 1, append = false) => {
      if (!mid) return;
      const id = ++albumRun.current;
      if (append) setAlbumMore(true);
      else setAlbumLoading(true);
      setAlbumError('');
      try {
        const result = await fetchQQArtistAlbums(mid, page, ALBUM_PAGE);
        if (id !== albumRun.current) return;
        setAlbums((prev) => {
          if (!append) return result.items;
          const seen = new Set(prev.map((item) => item.mid));
          return [...prev, ...result.items.filter((item) => !seen.has(item.mid))];
        });
        setAlbumPage(page);
        setAlbumHasMore(result.hasMore && result.items.length > 0);
        setAlbumLoaded(true);
      } catch (err) {
        if (id !== albumRun.current) return;
        setAlbumError(err instanceof Error && err.message ? err.message : '歌手专辑加载失败');
        if (append) showToast('加载更多失败');
      } finally {
        if (id === albumRun.current) {
          setAlbumLoading(false);
          setAlbumMore(false);
        }
      }
    },
    [mid]
  );

  useEffect(() => {
    void loadSongs(1, false);
  }, [loadSongs]);

  useEffect(() => {
    if (tab === 'album' && !albumLoaded && !albumLoading) {
      void loadAlbums(1, false);
    }
  }, [tab, albumLoaded, albumLoading, loadAlbums]);

  const playSong = async (index: number) => {
    if (!songs.length) return;
    await playerActions.playTracks(songs, index);
    router.push('/player');
  };

  const playAll = async () => {
    if (!songs.length) {
      showToast('暂无可播放的歌曲');
      return;
    }
    await playerActions.playTracks(songs, 0);
    router.push('/player');
  };

  const cardWidth = Math.floor((Math.min(width, 720) - 16 * 2 - 12) / 2);

  return (
    <View style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 160 }}>
        <View style={[styles.hero, { paddingTop: insets.top + 6 }]}>
          <View style={styles.topBar}>
            <Pressable onPress={() => router.back()} hitSlop={10} style={styles.iconButton}>
              <Ionicons name="chevron-back" size={26} color="#FFFFFF" />
            </Pressable>
            <Text style={styles.topTitle} numberOfLines={1}>
              歌手
            </Text>
            <View style={{ width: 40 }} />
          </View>
          <View style={styles.heroBody}>
            <Artwork uri={avatar} size={86} radius={43} />
            <View style={{ flex: 1 }}>
              <Text style={styles.artistName} numberOfLines={2}>
                {name}
              </Text>
              <Text style={styles.artistSub}>QQ 音乐歌手</Text>
              {songTotal > 0 ? (
                <Text style={styles.artistSub}>共 {songTotal} 首歌曲</Text>
              ) : null}
            </View>
          </View>
        </View>

        <View style={[styles.tabs, { backgroundColor: palette.background, borderBottomColor: palette.border }]}>
          {(
            [
              { key: 'song', label: `歌曲${songs.length ? ` ${songTotal || songs.length}` : ''}` },
              { key: 'album', label: `专辑${albums.length ? ` ${albums.length}` : ''}` },
            ] as const
          ).map((item) => {
            const active = tab === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => setTab(item.key)}
                style={({ pressed }) => [styles.tabItem, { opacity: pressed ? 0.7 : 1 }]}>
                <Text
                  style={[
                    styles.tabText,
                    { color: active ? palette.accent : palette.textSecondary, fontWeight: active ? '800' : '500' },
                  ]}>
                  {item.label}
                </Text>
                <View
                  style={[
                    styles.tabIndicator,
                    { backgroundColor: active ? palette.accent : 'transparent' },
                  ]}
                />
              </Pressable>
            );
          })}
        </View>

        {tab === 'song' ? (
          <>
            {songLoading && !songs.length ? (
              <View style={styles.center}>
                <ActivityIndicator color={palette.accent} />
                <Text style={[styles.statusText, { color: palette.textTertiary }]}>正在加载歌手歌曲…</Text>
              </View>
            ) : null}
            {!songLoading && songError && !songs.length ? (
              <Pressable onPress={() => void loadSongs(1, false)} style={styles.center}>
                <Text style={[styles.statusText, { color: palette.textTertiary }]}>{songError}</Text>
                <Text style={{ color: palette.accent, fontSize: 13, fontWeight: '600' }}>点击重试</Text>
              </Pressable>
            ) : null}
            {songs.length ? (
              <>
                <View style={styles.listHead}>
                  <Text style={{ color: palette.text, fontSize: 15, fontWeight: '700' }}>热门歌曲</Text>
                  <Pressable
                    onPress={() => void playAll().catch(showPlaybackError)}
                    style={({ pressed }) => [
                      styles.playAll,
                      { backgroundColor: palette.accentSoft, opacity: pressed ? 0.7 : 1 },
                    ]}>
                    <Ionicons name="play" size={15} color={palette.accent} />
                    <Text style={{ color: palette.accent, fontSize: 13, fontWeight: '700' }}>播放全部</Text>
                  </Pressable>
                </View>
                <View style={{ paddingHorizontal: 6 }}>
                  {songs.map((track, index) => (
                    <SongListItem
                      key={`${track.hash}-${index}`}
                      track={track}
                      active={player.track?.hash === track.hash && player.track?.source === 'qq'}
                      onPress={() => {
                        void playSong(index).catch(showPlaybackError);
                      }}
                    />
                  ))}
                </View>
                {songHasMore ? (
                  <Pressable
                    onPress={() => void loadSongs(songPage + 1, true)}
                    disabled={songMore}
                    style={({ pressed }) => [
                      styles.moreButton,
                      { borderColor: palette.border, opacity: pressed ? 0.7 : 1 },
                    ]}>
                    {songMore ? (
                      <ActivityIndicator size="small" color={palette.accent} />
                    ) : (
                      <Text style={{ color: palette.accent, fontSize: 13, fontWeight: '600' }}>加载更多歌曲</Text>
                    )}
                  </Pressable>
                ) : (
                  <Text style={[styles.endText, { color: palette.textTertiary }]}>— 已经到底了 —</Text>
                )}
              </>
            ) : null}
          </>
        ) : (
          <>
            {albumLoading && !albums.length ? (
              <View style={styles.center}>
                <ActivityIndicator color={palette.accent} />
                <Text style={[styles.statusText, { color: palette.textTertiary }]}>正在加载歌手专辑…</Text>
              </View>
            ) : null}
            {!albumLoading && albumError && !albums.length ? (
              <Pressable onPress={() => void loadAlbums(1, false)} style={styles.center}>
                <Text style={[styles.statusText, { color: palette.textTertiary }]}>{albumError}</Text>
                <Text style={{ color: palette.accent, fontSize: 13, fontWeight: '600' }}>点击重试</Text>
              </Pressable>
            ) : null}
            {!albumLoading && albumLoaded && !albumError && !albums.length ? (
              <Text style={[styles.statusText, { color: palette.textTertiary, paddingTop: 50 }]}>
                这位歌手暂时没有找到专辑
              </Text>
            ) : null}
            {albums.length ? (
              <View style={styles.albumGrid}>
                {albums.map((album) => (
                  <Pressable
                    key={album.mid}
                    onPress={() => {
                      const cover = album.coverUrl ? `&cover=${encodeURIComponent(album.coverUrl)}` : '';
                      router.push(
                        `/qq-album/${encodeURIComponent(album.mid)}?name=${encodeURIComponent(album.name)}${cover}&artist=${encodeURIComponent(album.artist || name)}`
                      );
                    }}
                    style={({ pressed }) => [
                      styles.albumCard,
                      { width: cardWidth, opacity: pressed ? 0.75 : 1 },
                    ]}>
                    <Artwork uri={album.coverUrl} size={cardWidth} radius={10} />
                    <Text style={[styles.albumName, { color: palette.text }]} numberOfLines={2}>
                      {album.name}
                    </Text>
                    <Text style={[styles.albumSub, { color: palette.textTertiary }]} numberOfLines={1}>
                      {album.publishDate || (album.songCount ? `${album.songCount} 首` : '专辑')}
                    </Text>
                  </Pressable>
                ))}
              </View>
            ) : null}
            {albums.length && albumHasMore ? (
              <Pressable
                onPress={() => void loadAlbums(albumPage + 1, true)}
                disabled={albumMore}
                style={({ pressed }) => [
                  styles.moreButton,
                  { borderColor: palette.border, opacity: pressed ? 0.7 : 1 },
                ]}>
                {albumMore ? (
                  <ActivityIndicator size="small" color={palette.accent} />
                ) : (
                  <Text style={{ color: palette.accent, fontSize: 13, fontWeight: '600' }}>加载更多专辑</Text>
                )}
              </Pressable>
            ) : null}
          </>
        )}
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  hero: { backgroundColor: '#C62F2F', paddingBottom: 20 },
  topBar: {
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
  },
  iconButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  topTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '700' },
  heroBody: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingHorizontal: 18,
    paddingTop: 10,
  },
  artistName: { color: '#FFFFFF', fontSize: 22, fontWeight: '800', marginBottom: 5 },
  artistSub: { color: 'rgba(255,255,255,0.82)', fontSize: 12, marginTop: 2 },
  tabs: {
    flexDirection: 'row',
    paddingHorizontal: 18,
    gap: 26,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tabItem: { alignItems: 'center', paddingTop: 10 },
  tabText: { fontSize: 15 },
  tabIndicator: { marginTop: 7, width: 22, height: 3, borderRadius: 2 },
  center: { alignItems: 'center', paddingTop: 54, gap: 10 },
  statusText: { textAlign: 'center', fontSize: 13 },
  listHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 12,
    paddingBottom: 8,
  },
  playAll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 32,
    paddingHorizontal: 13,
    borderRadius: 16,
  },
  albumGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 16,
    paddingTop: 14,
    gap: 12,
  },
  albumCard: { marginBottom: 14 },
  albumName: { fontSize: 13.5, fontWeight: '600', lineHeight: 18, marginTop: 7 },
  albumSub: { fontSize: 11, marginTop: 3 },
  moreButton: {
    alignSelf: 'center',
    marginTop: 8,
    height: 36,
    paddingHorizontal: 26,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  endText: { textAlign: 'center', fontSize: 11, paddingVertical: 16 },
});
