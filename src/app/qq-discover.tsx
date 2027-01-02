import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect, useLocalSearchParams } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  ActivityIndicator,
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
import {
  fetchQQCategoryPlaylists,
  fetchQQPlaylistSquare,
  fetchQQToplists,
  type QQPlaylistSquareItem,
  type QQToplist,
} from '@/features/qq/qq-api';
import { usePullRefreshGate } from '@/hooks/use-pull-refresh-gate';
import { usePalette } from '@/hooks/use-palette';

const SQUARE_PAGE_SIZE = 20;
const CATEGORIES: { id: number; name: string }[] = [
  { id: 10000000, name: '全部' },
  { id: 6, name: '流行' },
  { id: 11, name: '摇滚' },
  { id: 28, name: '民谣' },
  { id: 153, name: '嘻哈' },
  { id: 24, name: '电子' },
  { id: 15, name: '轻音乐' },
  { id: 165, name: '国语' },
  { id: 166, name: '粤语' },
  { id: 167, name: '英语' },
  { id: 169, name: '日语' },
  { id: 168, name: '韩语' },
  { id: 52, name: '伤感' },
  { id: 122, name: '安静' },
  { id: 116, name: '治愈' },
  { id: 99, name: '运动' },
  { id: 85, name: '开车' },
  { id: 101, name: '学习' },
  { id: 194, name: '古风' },
];

function loadSquarePage(categoryId: number, page: number) {
  if (categoryId === 10000000) {
    return fetchQQPlaylistSquare(page, SQUARE_PAGE_SIZE);
  }
  return fetchQQCategoryPlaylists(categoryId, page, SQUARE_PAGE_SIZE);
}

function formatCount(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return '';
  if (value >= 100000000) return `${(value / 100000000).toFixed(1).replace(/\.0$/, '')}亿`;
  if (value >= 10000) return `${Math.round(value / 10000)}万`;
  return String(value);
}

export default function DiscoverScreen() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const refreshGate = usePullRefreshGate();
  const params = useLocalSearchParams<{ tab?: string }>();
  const [tab, setTab] = useState<'square' | 'toplist'>(
    params.tab === 'toplist' ? 'toplist' : 'square'
  );
  const [categoryId, setCategoryId] = useState(10000000);

  const [square, setSquare] = useState<QQPlaylistSquareItem[]>([]);
  const [squarePage, setSquarePage] = useState(1);
  const [squareHasMore, setSquareHasMore] = useState(false);
  const [squareLoading, setSquareLoading] = useState(true);
  const [squareMore, setSquareMore] = useState(false);
  const [squareError, setSquareError] = useState('');
  const squareRun = useRef(0);

  const [tops, setTops] = useState<QQToplist[]>([]);
  const [topsLoading, setTopsLoading] = useState(true);
  const [topsError, setTopsError] = useState('');
  const topsRun = useRef(0);

  const [refreshing, setRefreshing] = useState(false);

  const loadSquareFor = useCallback(async (catId: number, silent = false) => {
    const id = ++squareRun.current;
    if (!silent) {
      setSquareLoading(true);
      setSquare([]);
      setSquareHasMore(false);
      setSquarePage(1);
    }
    setSquareError('');
    try {
      const result = await loadSquarePage(catId, 1);
      if (id !== squareRun.current) return;
      setSquare(result.items);
      setSquarePage(1);
      setSquareHasMore(result.hasMore);
    } catch (err) {
      if (id !== squareRun.current) return;
      setSquareError(err instanceof Error && err.message ? err.message : '加载失败，请稍后重试');
    } finally {
      if (id === squareRun.current) setSquareLoading(false);
    }
  }, []);

  const loadSquare = useCallback(
    (silent = false) => loadSquareFor(categoryId, silent),
    [categoryId, loadSquareFor]
  );

  const loadTops = useCallback(async (silent = false) => {
    const id = ++topsRun.current;
    if (!silent) setTopsLoading(true);
    setTopsError('');
    try {
      const list = await fetchQQToplists();
      if (id !== topsRun.current) return;
      const seen = new Set<number>();
      setTops(list.filter((item) => (seen.has(item.topId) ? false : (seen.add(item.topId), true))));
    } catch (err) {
      if (id !== topsRun.current) return;
      setTopsError(err instanceof Error && err.message ? err.message : '加载失败，请稍后重试');
    } finally {
      if (id === topsRun.current) setTopsLoading(false);
    }
  }, []);

  const refreshAll = useCallback(async () => {
    await Promise.all([loadSquare(true), loadTops(true)]);
  }, [loadSquare, loadTops]);

  useFocusEffect(
    useCallback(() => {
      void loadSquare(true);
      void loadTops(true);
    }, [loadSquare, loadTops])
  );

  const loadMoreSquare = async () => {
    if (squareMore || squareLoading || !squareHasMore) return;
    const id = squareRun.current;
    const next = squarePage + 1;
    setSquareMore(true);
    try {
      const result = await loadSquarePage(categoryId, next);
      if (id !== squareRun.current) return;
      setSquare((prev) => {
        const seen = new Set(prev.map((item) => item.id));
        return [...prev, ...result.items.filter((item) => !seen.has(item.id))];
      });
      setSquarePage(next);
      setSquareHasMore(result.hasMore && result.items.length > 0);
    } catch {
      // 加载更多失败时保持现有列表，按钮可再次点击重试
    } finally {
      setSquareMore(false);
    }
  };

  const cardWidth = Math.floor((Math.min(width, 720) - 14 * 2 - 12) / 2);

  return (
    <View style={[styles.root, { backgroundColor: palette.background, paddingTop: insets.top }]}>
      <ScrollView
        {...refreshGate.scrollProps}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 60 }}
        refreshControl={
          <RefreshControl
            enabled={refreshGate.enabled}
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void refreshAll().finally(() => setRefreshing(false));
            }}
            tintColor={palette.accent}
            colors={[palette.accent]}
            progressBackgroundColor={palette.card}
          />
        }>
        <View style={styles.header}>
          <Pressable onPress={() => router.back()} hitSlop={10} style={styles.searchButton}>
            <Ionicons name="chevron-back" size={25} color={palette.text} />
          </Pressable>
          <Text style={[styles.title, { color: palette.text, flex: 1 }]}>发现</Text>
          <Pressable
            onPress={() => router.push('/qq-search')}
            hitSlop={10}
            style={({ pressed }) => [styles.searchButton, { opacity: pressed ? 0.6 : 1 }]}>
            <Ionicons name="search-outline" size={24} color={palette.text} />
          </Pressable>
        </View>

        <View style={styles.tabs}>
          {(
            [
              { key: 'square', label: '歌单广场' },
              { key: 'toplist', label: '排行榜' },
            ] as const
          ).map((item) => {
            const active = tab === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => setTab(item.key)}
                style={({ pressed }) => [styles.tabItem, { opacity: pressed ? 0.75 : 1 }]}>
                <Text
                  style={[
                    styles.tabText,
                    { color: active ? palette.text : palette.textTertiary, fontWeight: active ? '800' : '500' },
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

        {tab === 'square' ? (
          <>
            <View style={styles.banner}>
              <View style={{ flex: 1 }}>
                <Text style={[styles.bannerTitle, { color: palette.text }]}>歌单广场</Text>
                <Text style={[styles.bannerSub, { color: palette.textTertiary }]}>
                  精选分类推荐 · 总有一张歌单合你口味
                </Text>
              </View>
              <View style={[styles.bannerBadge, { backgroundColor: palette.accentSoft }]}>
                <Ionicons name="albums" size={13} color={palette.accent} />
                <Text style={{ color: palette.accent, fontSize: 11.5, fontWeight: '700' }}>推荐歌单</Text>
              </View>
            </View>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.chipsRow}>
              {CATEGORIES.map((cat) => {
                const active = categoryId === cat.id;
                return (
                  <Pressable
                    key={cat.id}
                    onPress={() => {
                      if (active) return;
                      setCategoryId(cat.id);
                      void loadSquareFor(cat.id, false);
                    }}
                    style={({ pressed }) => [
                      styles.chip,
                      {
                        backgroundColor: active ? palette.accent : palette.card,
                        borderColor: active ? palette.accent : palette.border,
                        opacity: pressed ? 0.75 : 1,
                      },
                    ]}>
                    <Text
                      style={{
                        color: active ? '#FFFFFF' : palette.textSecondary,
                        fontSize: 12.5,
                        fontWeight: active ? '700' : '500',
                      }}>
                      {cat.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            {squareLoading && !square.length ? (
              <Text style={[styles.status, { color: palette.textTertiary }]}>加载中…</Text>
            ) : null}
            {!squareLoading && squareError && !square.length ? (
              <Pressable onPress={() => void loadSquare()} style={styles.retryWrap}>
                <Text style={[styles.status, { color: palette.textTertiary }]}>{squareError}</Text>
                <Text style={{ color: palette.accent, fontSize: 13, fontWeight: '600' }}>点击重试</Text>
              </Pressable>
            ) : null}

            <View style={styles.grid}>
              {square.map((pl) => {
                const playText = formatCount(pl.playCount);
                return (
                  <Pressable
                    key={pl.id}
                    onPress={() => router.push(`/qq-playlist/${pl.id}?dirid=${pl.dirid}`)}
                    style={({ pressed }) => [
                      styles.card,
                      { width: cardWidth, opacity: pressed ? 0.75 : 1 },
                    ]}>
                    <View
                      style={[
                        styles.coverWrap,
                        { width: cardWidth, height: cardWidth, backgroundColor: palette.cardAlt },
                      ]}>
                      <Artwork uri={pl.coverUrl} size={cardWidth} radius={10} />
                      {playText ? (
                        <View style={styles.playCountBadge}>
                          <Ionicons name="play" size={10} color="#FFFFFF" />
                          <Text style={styles.playCountText}>{playText}</Text>
                        </View>
                      ) : null}
                    </View>
                    <Text style={[styles.cardTitle, { color: palette.text }]} numberOfLines={2}>
                      {pl.title}
                    </Text>
                    {pl.tags?.length ? (
                      <Text style={[styles.cardSub, { color: palette.textTertiary }]} numberOfLines={1}>
                        {pl.tags.join(' · ')}
                      </Text>
                    ) : pl.creator ? (
                      <Text style={[styles.cardSub, { color: palette.textTertiary }]} numberOfLines={1}>
                        {pl.creator}
                      </Text>
                    ) : null}
                  </Pressable>
                );
              })}
            </View>

            {square.length && squareHasMore ? (
              <Pressable
                onPress={() => void loadMoreSquare()}
                disabled={squareMore}
                style={({ pressed }) => [
                  styles.moreButton,
                  { borderColor: palette.border, opacity: pressed ? 0.7 : 1 },
                ]}>
                {squareMore ? (
                  <ActivityIndicator size="small" color={palette.accent} />
                ) : (
                  <Text style={{ color: palette.accent, fontSize: 13, fontWeight: '600' }}>加载更多歌单</Text>
                )}
              </Pressable>
            ) : null}
            {square.length && !squareHasMore ? (
              <Text style={[styles.endText, { color: palette.textTertiary }]}>— 已经到底了 —</Text>
            ) : null}
          </>
        ) : (
          <>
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

            {topsLoading && !tops.length ? (
              <Text style={[styles.status, { color: palette.textTertiary }]}>加载中…</Text>
            ) : null}
            {!topsLoading && topsError && !tops.length ? (
              <Pressable onPress={() => void loadTops()} style={styles.retryWrap}>
                <Text style={[styles.status, { color: palette.textTertiary }]}>{topsError}</Text>
                <Text style={{ color: palette.accent, fontSize: 13, fontWeight: '600' }}>点击重试</Text>
              </Pressable>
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
          </>
        )}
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
  tabs: {
    flexDirection: 'row',
    paddingHorizontal: 16,
    gap: 22,
    marginBottom: 4,
  },
  tabItem: { alignItems: 'center', paddingTop: 2, paddingBottom: 4 },
  tabText: { fontSize: 16 },
  tabIndicator: { marginTop: 5, width: 22, height: 3, borderRadius: 2 },
  banner: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 16,
    paddingTop: 10,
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
  chipsRow: { paddingHorizontal: 14, paddingBottom: 12, gap: 8 },
  chip: {
    height: 30,
    paddingHorizontal: 13,
    borderRadius: 15,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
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
  playCountBadge: {
    position: 'absolute',
    right: 6,
    top: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    height: 22,
    borderRadius: 11,
    backgroundColor: 'rgba(0,0,0,0.42)',
  },
  playCountText: { color: '#FFFFFF', fontSize: 10.5, fontWeight: '600' },
  cardTitle: { fontSize: 13.5, fontWeight: '600', lineHeight: 18, marginTop: 7 },
  cardSub: { fontSize: 11, marginTop: 3 },
  status: { textAlign: 'center', fontSize: 13, paddingVertical: 20 },
  retryWrap: { alignItems: 'center', paddingBottom: 24, gap: 4 },
  moreButton: {
    alignSelf: 'center',
    marginTop: 4,
    height: 36,
    paddingHorizontal: 26,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  endText: { textAlign: 'center', fontSize: 11, paddingVertical: 16 },
});
