import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Artwork } from '@/components/ui/artwork';
import { SideMenu } from '@/components/ui/side-menu';
import { playerActions } from '@/features/player/store';
import { showPlaybackError } from '@/features/player/play-error';
import type { PlayerTrack } from '@/features/player/types';
import {
  fetchQQGuessRecommend,
  fetchQQPlaylistSquare,
  fetchQQTopSongs,
  fetchQQToplists,
  hydrateQQAccount,
  type QQPlaylistSquareItem,
  type QQToplist,
} from '@/features/qq/qq-api';
import { usePalette } from '@/hooks/use-palette';

type BrowseCard = {
  title: string;
  subtitle: string;
  imageUrl?: string | null;
  onPress: () => void;
};

export default function SearchTabScreen() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [menuOpen, setMenuOpen] = useState(false);
  const [tops, setTops] = useState<QQToplist[]>([]);
  const [square, setSquare] = useState<QQPlaylistSquareItem[]>([]);
  const [guess, setGuess] = useState<PlayerTrack[]>([]);
  const [hot, setHot] = useState<PlayerTrack[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const [bannerIndex, setBannerIndex] = useState(0);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const acct = await hydrateQQAccount();
      const [topList, squareRes] = await Promise.all([
        fetchQQToplists().catch(() => [] as QQToplist[]),
        fetchQQPlaylistSquare(1, 10).catch(() => ({ items: [] as QQPlaylistSquareItem[], hasMore: false })),
      ]);
      if (id !== requestId.current) return;
      setTops(topList);
      setSquare(squareRes.items);
      const hotTop = topList.find((item) => /热歌/.test(item.title)) ?? topList[0];
      const [hotRes, guessRes] = await Promise.all([
        fetchQQTopSongs(hotTop?.topId ?? 26, 1, 10)
          .then((res) => res.tracks)
          .catch(() => [] as PlayerTrack[]),
        acct ? fetchQQGuessRecommend(12).catch(() => [] as PlayerTrack[]) : Promise.resolve([]),
      ]);
      if (id !== requestId.current) return;
      setHot(hotRes);
      setGuess(guessRes.length ? guessRes : hotRes);
    } finally {
      if (id === requestId.current) setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const bannerWidth = width - 28;
  const bannerGap = 10;
  const bannerItems = square.slice(0, 4);
  const gridGap = 10;
  const cardWidth = Math.floor((width - 28 - gridGap) / 2);
  const coverOf = (index: number) =>
    square[index]?.coverUrl || hot[index % Math.max(hot.length, 1)]?.coverUrl || null;

  const onBannerScroll = (event: NativeSyntheticEvent<NativeScrollEvent>) => {
    const offset = event.nativeEvent.contentOffset.x;
    setBannerIndex(Math.round(offset / (bannerWidth + bannerGap)));
  };

  const playGuess = () => {
    const list = guess.length ? guess : hot;
    if (!list.length) return;
    void playerActions
      .playTracks(list, 0)
      .then(() => router.push('/player'))
      .catch(showPlaybackError);
  };

  const newTop = tops.find((item) => /新歌/.test(item.title)) ?? tops.find((item) => /飙升/.test(item.title)) ?? null;

  const featureCards: BrowseCard[] = [
    {
      title: '排行榜',
      subtitle: '官方榜单',
      imageUrl: tops[0]?.coverUrl || coverOf(0),
      onPress: () => router.push('/qq-discover?tab=toplist' as never),
    },
    {
      title: '歌单',
      subtitle: '精选歌单广场',
      imageUrl: square[1]?.coverUrl || coverOf(0),
      onPress: () => router.push('/qq-discover?tab=square' as never),
    },
    {
      title: '每日推荐',
      subtitle: '每天为你更新',
      imageUrl: guess[0]?.coverUrl || hot[0]?.coverUrl,
      onPress: () => router.push('/qq-daily'),
    },
    {
      title: '听歌识曲',
      subtitle: '听一听就识别',
      imageUrl: null,
      onPress: () => router.push('/recognize'),
    },
  ];

  const browseCards: BrowseCard[] = [
    {
      title: '心动模式',
      subtitle: '多样频道无限畅听',
      imageUrl: guess[0]?.coverUrl || hot[0]?.coverUrl || coverOf(0),
      onPress: playGuess,
    },
    {
      title: '专注助眠轻音乐',
      subtitle: '从轻音乐开始放松',
      imageUrl: coverOf(2),
      onPress: () => router.push('/qq-search?q=轻音乐' as never),
    },
    {
      title: '新歌新碟',
      subtitle: '本周新歌速递',
      imageUrl: newTop?.coverUrl || tops[0]?.coverUrl || coverOf(3),
      onPress: () =>
        router.push(
          (newTop ? `/toplist/${newTop.topId}` : '/qq-search?q=新歌') as never
        ),
    },
    {
      title: '林俊杰',
      subtitle: '行走的CD，开口即青春',
      imageUrl: coverOf(4),
      onPress: () => router.push('/qq-search?q=林俊杰&tab=artist' as never),
    },
  ];

  return (
    <View style={[styles.root, { backgroundColor: palette.background, paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable onPress={() => setMenuOpen(true)} hitSlop={10} style={styles.iconButton}>
          <Ionicons name="menu" size={26} color={palette.text} />
        </Pressable>
        <Pressable
          onPress={() => router.push('/qq-search')}
          style={({ pressed }) => [
            styles.searchPill,
            { backgroundColor: palette.card, opacity: pressed ? 0.78 : 1 },
          ]}>
          <Text style={[styles.searchPlaceholder, { color: palette.textTertiary }]} numberOfLines={1}>
            搜索歌曲、歌手、专辑
          </Text>
          <Pressable
            onPress={(event) => {
              event.stopPropagation();
              router.push('/recognize');
            }}
            hitSlop={8}>
            <Ionicons name="scan-outline" size={19} color={palette.textSecondary} />
          </Pressable>
        </Pressable>
        <Pressable onPress={() => router.push('/recognize')} hitSlop={10} style={styles.iconButton}>
          <Ionicons name="mic-outline" size={25} color={palette.text} />
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 96 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load();
            }}
            tintColor={palette.accent}
            colors={[palette.accent]}
            progressBackgroundColor={palette.card}
          />
        }>
        <View style={{ height: 152, marginTop: 6 }}>
          {bannerItems.length ? (
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              snapToInterval={bannerWidth + bannerGap}
              decelerationRate="fast"
              scrollEventThrottle={16}
              onMomentumScrollEnd={onBannerScroll}
              contentContainerStyle={{ paddingHorizontal: 14, gap: bannerGap }}>
              {bannerItems.map((item, index) => (
                <Pressable
                  key={item.id}
                  onPress={() => router.push(`/qq-playlist/${item.id}?dirid=${item.dirid}` as never)}
                  style={({ pressed }) => [
                    styles.banner,
                    { width: bannerWidth, backgroundColor: palette.cardAlt, opacity: pressed ? 0.88 : 1 },
                  ]}>
                  <Image
                    source={item.coverUrl ? { uri: item.coverUrl } : undefined}
                    style={StyleSheet.absoluteFill}
                    contentFit="cover"
                    transition={180}
                  />
                  <LinearGradient
                    colors={['rgba(0,0,0,0.08)', 'rgba(0,0,0,0.72)']}
                    style={StyleSheet.absoluteFill}
                  />
                  <View style={styles.bannerText}>
                    <Text style={styles.bannerKicker}>独家策划</Text>
                    <Text style={styles.bannerTitle} numberOfLines={2}>
                      {item.title}
                    </Text>
                    <Text style={styles.bannerSub} numberOfLines={1}>
                      {item.tags?.length ? item.tags.join(' · ') : '点击畅听精选歌单'}
                    </Text>
                  </View>
                </Pressable>
              ))}
            </ScrollView>
          ) : (
            <Pressable
              onPress={() => router.push('/qq-daily')}
              style={[styles.banner, { width: bannerWidth, marginLeft: 14 }]}>
              <LinearGradient
                colors={['#2A5E45', '#15291F']}
                style={StyleSheet.absoluteFill}
              />
              <View style={styles.bannerText}>
                <Text style={styles.bannerKicker}>每日推荐</Text>
                <Text style={styles.bannerTitle}>今天想听点什么</Text>
                <Text style={styles.bannerSub}>登录 QQ 音乐，每天为你推荐好歌</Text>
              </View>
            </Pressable>
          )}
          <View style={styles.dots} pointerEvents="none">
            {Array.from({ length: Math.max(bannerItems.length, 1) }).map((_, index) => (
              <View
                key={index}
                style={[
                  styles.dot,
                  { backgroundColor: index === bannerIndex ? '#FFFFFF' : 'rgba(255,255,255,0.42)' },
                ]}
              />
            ))}
          </View>
        </View>

        <View style={styles.grid}>
          {featureCards.map((item) => (
            <Pressable
              key={item.title}
              onPress={item.onPress}
              style={({ pressed }) => [
                styles.featureCard,
                { width: cardWidth, backgroundColor: palette.card, opacity: pressed ? 0.75 : 1 },
              ]}>
              <Text style={[styles.featureTitle, { color: palette.text }]}>{item.title}</Text>
              <Text style={[styles.featureSub, { color: palette.textTertiary }]}>{item.subtitle}</Text>
              {item.imageUrl ? (
                <View style={styles.featureImageWrap}>
                  <Artwork uri={item.imageUrl} size={68} radius={10} />
                </View>
              ) : (
                <View style={[styles.featureIconWrap, { backgroundColor: palette.accentSoft }]}>
                  <Ionicons name="mic" size={26} color={palette.accent} />
                </View>
              )}
            </Pressable>
          ))}
        </View>

        <View style={styles.browseHead}>
          <Text style={[styles.browseTitle, { color: palette.text }]}>浏览全部</Text>
        </View>
        <View style={styles.grid}>
          {browseCards.map((item, index) => (
            <Pressable
              key={item.title}
              onPress={item.onPress}
              style={({ pressed }) => [
                styles.browseCard,
                { width: cardWidth, backgroundColor: palette.cardAlt, opacity: pressed ? 0.82 : 1 },
              ]}>
              {item.imageUrl ? (
                <Image
                  source={{ uri: item.imageUrl }}
                  style={StyleSheet.absoluteFill}
                  contentFit="cover"
                  transition={160}
                />
              ) : null}
              <LinearGradient
                colors={
                  index % 2 === 0
                    ? ['rgba(43,60,83,0.9)', 'rgba(25,35,52,0.94)']
                    : ['rgba(52,46,64,0.9)', 'rgba(28,24,40,0.94)']
                }
                style={StyleSheet.absoluteFill}
              />
              <View style={styles.browseCardText}>
                <Text style={styles.browseCardTitle} numberOfLines={1}>
                  {item.title}
                </Text>
                <Text style={styles.browseCardSub} numberOfLines={1}>
                  {item.subtitle}
                </Text>
              </View>
            </Pressable>
          ))}
        </View>
      </ScrollView>

      <SideMenu visible={menuOpen} onClose={() => setMenuOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    height: 54,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
    gap: 6,
  },
  iconButton: {
    width: 38,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchPill: {
    flex: 1,
    height: 40,
    borderRadius: 20,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    gap: 8,
  },
  searchPlaceholder: { flex: 1, fontSize: 14 },
  banner: {
    height: 146,
    borderRadius: 10,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  bannerText: { padding: 14 },
  bannerKicker: {
    color: '#D8F7E7',
    fontSize: 10.5,
    fontWeight: '700',
    marginBottom: 4,
  },
  bannerTitle: {
    color: '#FFFFFF',
    fontSize: 19,
    fontWeight: '800',
  },
  bannerSub: {
    color: 'rgba(255,255,255,0.72)',
    fontSize: 11.5,
    marginTop: 5,
  },
  dots: {
    position: 'absolute',
    left: 26,
    bottom: 12,
    flexDirection: 'row',
    gap: 4,
  },
  dot: { width: 8, height: 3, borderRadius: 2 },
  grid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: 14,
    marginTop: 16,
  },
  featureCard: {
    height: 76,
    borderRadius: 10,
    paddingLeft: 15,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  featureTitle: { fontSize: 17, fontWeight: '700' },
  featureSub: { fontSize: 10.5, marginTop: 4 },
  featureImageWrap: {
    position: 'absolute',
    right: -4,
    top: 8,
    transform: [{ rotate: '12deg' }],
    borderRadius: 10,
    overflow: 'hidden',
  },
  featureIconWrap: {
    position: 'absolute',
    right: 14,
    top: 14,
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  browseHead: {
    paddingHorizontal: 14,
    paddingTop: 24,
    paddingBottom: 10,
  },
  browseTitle: { fontSize: 18, fontWeight: '800' },
  browseCard: {
    height: 92,
    borderRadius: 10,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  browseCardText: { padding: 12 },
  browseCardTitle: { color: '#FFFFFF', fontSize: 16, fontWeight: '800' },
  browseCardSub: { color: 'rgba(255,255,255,0.7)', fontSize: 11, marginTop: 4 },
});
