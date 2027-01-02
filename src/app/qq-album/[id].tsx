import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Artwork } from '@/components/ui/artwork';
import { SongListItem } from '@/components/ui/song-list-item';
import { showToast } from '@/components/ui/toast';
import { playerActions, usePlayer } from '@/features/player/store';
import { showPlaybackError } from '@/features/player/play-error';
import type { PlayerTrack } from '@/features/player/types';
import { fetchQQAlbumDetail, fetchQQAlbumSongs, type QQAlbum } from '@/features/qq/qq-api';
import { usePalette } from '@/hooks/use-palette';

const PAGE_SIZE = 30;

function paramText(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  if (!raw) return '';
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}

export default function QQAlbumScreen() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const params = useLocalSearchParams<{
    id?: string;
    name?: string;
    cover?: string;
    artist?: string;
    artistMid?: string;
  }>();
  const mid = paramText(params.id);
  const player = usePlayer();

  const [album, setAlbum] = useState<QQAlbum>({
    mid,
    name: paramText(params.name) || '专辑',
    coverUrl: paramText(params.cover) || null,
    artist: paramText(params.artist) || '未知歌手',
    artistMid: paramText(params.artistMid) || undefined,
  });
  const [tracks, setTracks] = useState<PlayerTrack[]>([]);
  const [page, setPage] = useState(1);
  const [total, setTotal] = useState(0);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const runId = useRef(0);
  const [descExpanded, setDescExpanded] = useState(false);

  const load = useCallback(
    async (pageNo = 1, append = false) => {
      if (!mid) {
        setLoading(false);
        setError('专辑信息缺失');
        return;
      }
      const id = ++runId.current;
      if (append) setLoadingMore(true);
      else setLoading(true);
      setError('');
      const detailTask = pageNo === 1 && !append ? fetchQQAlbumDetail(mid).catch(() => null) : Promise.resolve(null);
      try {
        const [detail, songsResult] = await Promise.all([
          detailTask,
          fetchQQAlbumSongs(mid, pageNo, PAGE_SIZE),
        ]);
        if (id !== runId.current) return;
        if (detail) {
          setAlbum((prev) => ({
            mid: detail.mid || prev.mid,
            id: detail.id ?? prev.id,
            name: detail.name || prev.name,
            coverUrl: detail.coverUrl || prev.coverUrl,
            artist: detail.artist && detail.artist !== '未知歌手' ? detail.artist : prev.artist,
            artistMid: detail.artistMid || prev.artistMid,
            publishDate: detail.publishDate || prev.publishDate,
            description: detail.description || prev.description,
            albumType: detail.albumType || prev.albumType,
            songCount: detail.songCount ?? prev.songCount,
          }));
        }
        setTracks((prev) => {
          if (!append) return songsResult.tracks;
          const seen = new Set(prev.map((item) => item.hash));
          return [...prev, ...songsResult.tracks.filter((item) => !seen.has(item.hash))];
        });
        setPage(pageNo);
        setTotal(songsResult.total);
        setHasMore(songsResult.hasMore && songsResult.tracks.length > 0);
      } catch (err) {
        if (id !== runId.current) return;
        setError(err instanceof Error && err.message ? err.message : '专辑加载失败，请稍后重试');
        if (append) showToast('加载更多失败');
      } finally {
        if (id === runId.current) {
          setLoading(false);
          setLoadingMore(false);
        }
      }
    },
    [mid]
  );

  useEffect(() => {
    void load(1, false);
  }, [load]);

  const play = async (index: number) => {
    if (!tracks.length) return;
    await playerActions.playTracks(tracks, index);
    router.push('/player');
  };

  const playAll = async () => {
    if (!tracks.length) {
      showToast('暂无可播放的歌曲');
      return;
    }
    await playerActions.playTracks(tracks, 0);
    router.push('/player');
  };

  const openArtist = () => {
    if (!album.artistMid) return;
    const primary = album.artist.split('/')[0] || album.artist;
    router.push(
      `/qq-artist/${encodeURIComponent(album.artistMid)}?name=${encodeURIComponent(primary)}`
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: palette.background, paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={styles.iconButton}>
          <Ionicons name="chevron-back" size={26} color={palette.text} />
        </Pressable>
        <Text style={[styles.topTitle, { color: palette.text }]} numberOfLines={1}>
          专辑
        </Text>
        <View style={{ width: 40 }} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 160 }}>
        <View style={styles.hero}>
          <Artwork uri={album.coverUrl} size={132} radius={10} />
          <View style={{ flex: 1 }}>
            <Text style={[styles.albumName, { color: palette.text }]} numberOfLines={2}>
              {album.name}
            </Text>
            {album.artistMid ? (
              <Pressable
                onPress={openArtist}
                hitSlop={6}
                style={({ pressed }) => [styles.artistRow, { opacity: pressed ? 0.6 : 1 }]}>
                <Text style={{ color: palette.accent, fontSize: 13.5, fontWeight: '600' }} numberOfLines={1}>
                  {album.artist}
                </Text>
                <Ionicons name="chevron-forward" size={14} color={palette.accent} />
              </Pressable>
            ) : (
              <Text style={{ color: palette.textSecondary, fontSize: 13, marginTop: 6 }} numberOfLines={1}>
                {album.artist}
              </Text>
            )}
            {album.publishDate || album.albumType ? (
              <Text style={[styles.meta, { color: palette.textTertiary }]} numberOfLines={2}>
                {[album.publishDate, album.albumType].filter(Boolean).join(' · ')}
              </Text>
            ) : null}
            {total > 0 ? (
              <Text style={[styles.meta, { color: palette.textTertiary }]}>共 {total} 首歌曲</Text>
            ) : null}
          </View>
        </View>

        {album.description ? (
          <Pressable
            onPress={() => setDescExpanded((prev) => !prev)}
            style={[styles.descBox, { backgroundColor: palette.card }]}>
            <Text
              style={[styles.desc, { color: palette.textSecondary }]}
              numberOfLines={descExpanded ? undefined : 2}>
              {album.description}
            </Text>
            <Text style={{ color: palette.accent, fontSize: 11.5, marginTop: 4 }}>
              {descExpanded ? '收起' : '展开简介'}
            </Text>
          </Pressable>
        ) : null}

        {loading && !tracks.length ? (
          <View style={styles.center}>
            <ActivityIndicator color={palette.accent} />
            <Text style={[styles.statusText, { color: palette.textTertiary }]}>正在加载专辑歌曲…</Text>
          </View>
        ) : null}
        {!loading && error && !tracks.length ? (
          <Pressable onPress={() => void load(1, false)} style={styles.center}>
            <Text style={[styles.statusText, { color: palette.textTertiary }]}>{error}</Text>
            <Text style={{ color: palette.accent, fontSize: 13, fontWeight: '600' }}>点击重试</Text>
          </Pressable>
        ) : null}

        {tracks.length ? (
          <>
            <View style={styles.listHead}>
              <Text style={{ color: palette.text, fontSize: 15, fontWeight: '700' }}>歌曲列表</Text>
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
              {tracks.map((track, index) => (
                <SongListItem
                  key={`${track.hash}-${index}`}
                  track={track}
                  active={player.track?.hash === track.hash && player.track?.source === 'qq'}
                  onPress={() => {
                    void play(index).catch(showPlaybackError);
                  }}
                />
              ))}
            </View>
            {hasMore ? (
              <Pressable
                onPress={() => void load(page + 1, true)}
                disabled={loadingMore}
                style={({ pressed }) => [
                  styles.moreButton,
                  { borderColor: palette.border, opacity: pressed ? 0.7 : 1 },
                ]}>
                {loadingMore ? (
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
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
  },
  iconButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  topTitle: { fontSize: 16, fontWeight: '700' },
  hero: { flexDirection: 'row', gap: 14, paddingHorizontal: 18, paddingTop: 8, paddingBottom: 14 },
  albumName: { fontSize: 19, fontWeight: '800', lineHeight: 25 },
  artistRow: { flexDirection: 'row', alignItems: 'center', gap: 2, marginTop: 6 },
  meta: { fontSize: 12, marginTop: 6 },
  descBox: { marginHorizontal: 18, marginBottom: 8, borderRadius: 10, paddingHorizontal: 12, paddingVertical: 10 },
  desc: { fontSize: 12.5, lineHeight: 19 },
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
