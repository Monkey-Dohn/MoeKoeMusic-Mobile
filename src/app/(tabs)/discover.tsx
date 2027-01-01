import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  useWindowDimensions,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Artwork } from '@/components/ui/artwork';
import { fetchQQToplists, type QQToplist } from '@/features/qq/qq-api';
import { usePullRefreshGate } from '@/hooks/use-pull-refresh-gate';
import { usePalette } from '@/hooks/use-palette';

export default function DiscoverScreen() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const refreshGate = usePullRefreshGate();
  const [tops, setTops] = useState<QQToplist[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const runId = useRef(0);

  const load = useCallback(async (silent = false) => {
    const id = ++runId.current;
    if (!silent) setLoading(true);
    setError('');
    try {
      const list = await fetchQQToplists();
      if (id !== runId.current) return;
      const seen = new Set<number>();
      setTops(list.filter((item) => (seen.has(item.topId) ? false : (seen.add(item.topId), true))));
    } catch (err) {
      if (id !== runId.current) return;
      setError(err instanceof Error && err.message ? err.message : '加载失败，请稍后重试');
    } finally {
      if (id === runId.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load(true);
    }, [load])
  );

  const cardWidth = Math.floor((Math.min(width, 720) - 14 * 2 - 12) / 2);

  return (
    <View style={[styles.root, { backgroundColor: palette.background, paddingTop: insets.top }]}>
      <ScrollView
        {...refreshGate.scrollProps}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 176 }}
        refreshControl={
          <RefreshControl
            enabled={refreshGate.enabled}
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load(true);
            }}
            tintColor={palette.accent}
            colors={[palette.accent]}
            progressBackgroundColor={palette.card}
          />
        }>
        <View style={styles.header}>
          <Text style={[styles.title, { color: palette.text }]}>发现</Text>
          <Pressable
            onPress={() => router.push('/qq-search')}
            hitSlop={10}
            style={({ pressed }) => [styles.searchButton, { opacity: pressed ? 0.6 : 1 }]}>
            <Ionicons name="search-outline" size={24} color={palette.text} />
          </Pressable>
        </View>

        <View style={styles.banner}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.bannerTitle, { color: palette.text }]}>排行榜</Text>
            <Text style={[styles.bannerSub, { color: palette.textTertiary }]}>
              实时更新 · 发现大家都在听的好歌
            </Text>
          </View>
          <View style={[styles.bannerBadge, { backgroundColor: palette.accentSoft }]}>
            <Ionicons name="flame" size={13} color={palette.accent} />
            <Text style={{ color: palette.accent, fontSize: 11.5, fontWeight: '700' }}>官方榜单</Text>
          </View>
        </View>

        {loading && !tops.length ? (
          <Text style={[styles.status, { color: palette.textTertiary }]}>加载中…</Text>
        ) : null}
        {!loading && error && !tops.length ? (
          <Text style={[styles.status, { color: palette.textTertiary }]}>{error}</Text>
        ) : null}

        <View style={styles.grid}>
          {tops.map((top) => (
            <Pressable
              key={top.topId}
              onPress={() => router.push(`/toplist/${top.topId}`)}
              style={({ pressed }) => [
                styles.card,
                { width: cardWidth, opacity: pressed ? 0.75 : 1 },
              ]}>
              <View
                style={[
                  styles.coverWrap,
                  { width: cardWidth, height: cardWidth, backgroundColor: palette.cardAlt },
                ]}>
                <Artwork uri={top.coverUrl} size={cardWidth} radius={10} />
                <View style={styles.playBadge}>
                  <Ionicons name="play" size={11} color="#FFFFFF" />
                </View>
              </View>
              <Text style={[styles.cardTitle, { color: palette.text }]} numberOfLines={2}>
                {top.title}
              </Text>
              {top.subtitle ? (
                <Text style={[styles.cardSub, { color: palette.textTertiary }]} numberOfLines={1}>
                  {top.subtitle}
                </Text>
              ) : null}
            </Pressable>
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    height: 52,
  },
  title: { fontSize: 22, fontWeight: '800' },
  searchButton: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 4,
    paddingBottom: 14,
  },
  bannerTitle: { fontSize: 19, fontWeight: '800' },
  bannerSub: { fontSize: 12, marginTop: 4 },
  bannerBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    height: 26,
    borderRadius: 13,
  },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    paddingHorizontal: 14,
    gap: 12,
  },
  card: { marginBottom: 14 },
  coverWrap: { borderRadius: 10, overflow: 'hidden' },
  playBadge: {
    position: 'absolute',
    right: 7,
    top: 7,
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: 'rgba(0,0,0,0.34)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: { fontSize: 13.5, fontWeight: '600', lineHeight: 18, marginTop: 7 },
  cardSub: { fontSize: 11, marginTop: 3 },
  status: { textAlign: 'center', fontSize: 13, paddingVertical: 40 },
});
