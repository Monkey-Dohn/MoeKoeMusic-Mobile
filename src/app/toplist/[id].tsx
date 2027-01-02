import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useLocalSearchParams } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Artwork } from '@/components/ui/artwork';
import { SongListItem } from '@/components/ui/song-list-item';
import { showToast } from '@/components/ui/toast';
import { playerActions, usePlayer } from '@/features/player/store';
import { showPlaybackError } from '@/features/player/play-error';
import type { PlayerTrack } from '@/features/player/types';
import { fetchQQTopSongs, fetchQQToplists, type QQToplist } from '@/features/qq/qq-api';
import { usePalette } from '@/hooks/use-palette';

export default function ToplistDetailScreen() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const player = usePlayer();
  const params = useLocalSearchParams<{ id?: string }>();
  const topId = Number(Array.isArray(params.id) ? params.id[0] : params.id);
  const [info, setInfo] = useState<QQToplist | null>(null);
  const [tracks, setTracks] = useState<PlayerTrack[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    if (!Number.isFinite(topId) || topId <= 0) {
      setError('榜单不存在');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const [list, res] = await Promise.all([
        fetchQQToplists().catch(() => [] as QQToplist[]),
        fetchQQTopSongs(topId, 1, 30),
      ]);
      setInfo(list.find((item) => item.topId === topId) ?? null);
      setTracks(res.tracks);
      setTotal(res.total);
      setPage(1);
      setHasMore(res.hasMore);
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : '榜单加载失败');
    } finally {
      setLoading(false);
    }
  }, [topId]);

  useEffect(() => {
    void load();
  }, [load]);

  const loadMore = async () => {
    if (loadingMore || !hasMore) return;
    setLoadingMore(true);
    try {
      const next = page + 1;
      const res = await fetchQQTopSongs(topId, next, 30);
      setTracks((prev) => {
        const seen = new Set(prev.map((item) => item.hash));
        return [...prev, ...res.tracks.filter((item) => !seen.has(item.hash))];
      });
      setPage(next);
      setHasMore(res.hasMore);
      setTotal(res.total);
    } catch {
      showToast('加载更多失败');
    } finally {
      setLoadingMore(false);
    }
  };

  const title = info?.title || '排行榜';
  const cover = info?.coverUrl || tracks[0]?.coverUrl || null;

  return (
    <View style={[styles.root, { backgroundColor: palette.background }]}>
      <LinearGradient
        colors={['#4A1E1E', '#281719', palette.background]}
        locations={[0, 0.62, 1]}
        style={[styles.hero, { paddingTop: insets.top + 4 }]}>
        <View style={styles.topBar}>
          <Pressable onPress={() => router.back()} hitSlop={10} style={styles.iconButton}>
            <Ionicons name="chevron-back" size={26} color="#FFFFFF" />
          </Pressable>
          <Text style={styles.topTitle} numberOfLines={1}>
            {title}
          </Text>
          <View style={{ width: 40 }} />
        </View>
        <View style={styles.heroBody}>
          <View style={styles.coverWrap}>
            <Artwork uri={cover} size={116} radius={10} />
          </View>
          <View style={{ flex: 1, marginLeft: 14 }}>
            <Text style={styles.title} numberOfLines={2}>
              {title}
            </Text>
            <Text style={styles.sub} numberOfLines={1}>
              {info?.subtitle || '实时更新'}
            </Text>
            <Text style={styles.sub}>{total ? `共 ${total} 首歌曲` : 'QQ 音乐榜单'}</Text>
            {tracks.length ? (
              <Pressable
                onPress={() => {
                  void playerActions
                    .playTracks(tracks, 0)
                    .then(() => router.push('/player'))
                    .catch(showPlaybackError);
                }}
                style={({ pressed }) => [
                  styles.playAll,
                  { backgroundColor: palette.accent, opacity: pressed ? 0.8 : 1 },
                ]}>
                <Ionicons name="play" size={14} color="#FFFFFF" />
                <Text style={styles.playAllText}>播放全部</Text>
              </Pressable>
            ) : null}
          </View>
        </View>
      </LinearGradient>

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={palette.accent} />
        </View>
      ) : error ? (
        <View style={styles.center}>
          <Text style={{ color: palette.textSecondary, fontSize: 14 }}>{error}</Text>
          <Pressable onPress={() => void load()} style={[styles.retry, { backgroundColor: palette.accent }]}>
            <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '700' }}>重新加载</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 130 }}>
          <View style={{ paddingHorizontal: 6, paddingTop: 8 }}>
            {tracks.map((track, index) => (
              <SongListItem
                key={`${track.hash}-${index}`}
                track={track}
                rank={index + 1}
                active={player.track?.hash === track.hash && player.track?.source === 'qq'}
                onPress={() => {
                  void playerActions
                    .playTracks(tracks, index)
                    .then(() => router.push('/player'))
                    .catch(showPlaybackError);
                }}
              />
            ))}
          </View>
          {hasMore ? (
            <Pressable
              onPress={() => void loadMore()}
              disabled={loadingMore}
              style={[styles.more, { borderColor: palette.border }]}>
              {loadingMore ? (
                <ActivityIndicator size="small" color={palette.accent} />
              ) : (
                <Text style={{ color: palette.accent, fontSize: 13, fontWeight: '600' }}>加载更多</Text>
              )}
            </Pressable>
          ) : tracks.length ? (
            <Text style={[styles.end, { color: palette.textTertiary }]}>— 已经到底了 —</Text>
          ) : null}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  hero: { paddingBottom: 16 },
  topBar: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
  },
  iconButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  topTitle: { flex: 1, color: '#FFFFFF', fontSize: 16, fontWeight: '700', textAlign: 'center' },
  heroBody: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 16, paddingTop: 8 },
  coverWrap: { borderRadius: 10, overflow: 'hidden', backgroundColor: '#2A2022' },
  title: { color: '#FFFFFF', fontSize: 20, fontWeight: '800', lineHeight: 26 },
  sub: { color: 'rgba(255,255,255,0.62)', fontSize: 12, marginTop: 5 },
  playAll: {
    marginTop: 10,
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    height: 33,
    paddingHorizontal: 14,
    borderRadius: 17,
  },
  playAllText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  center: { alignItems: 'center', paddingTop: 60, gap: 14 },
  retry: { height: 34, paddingHorizontal: 18, borderRadius: 17, justifyContent: 'center' },
  more: {
    alignSelf: 'center',
    marginTop: 10,
    height: 36,
    paddingHorizontal: 26,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  end: { textAlign: 'center', fontSize: 11, paddingVertical: 16 },
});
