import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Artwork } from '@/components/ui/artwork';
import { SideMenu } from '@/components/ui/side-menu';
import { showToast } from '@/components/ui/toast';
import { playerActions, usePlayer } from '@/features/player/store';
import { showPlaybackError } from '@/features/player/play-error';
import type { PlayerTrack } from '@/features/player/types';
import {
  claimQQSignIn,
  fetchQQGuessRecommend,
  fetchQQPlaylistSquare,
  fetchQQSignInInfo,
  fetchQQTopSongs,
  fetchQQToplists,
  hydrateQQAccount,
  type QQAccount,
  type QQPlaylistSquareItem,
  type QQToplist,
} from '@/features/qq/qq-api';
import { usePullRefreshGate } from '@/hooks/use-pull-refresh-gate';
import { usePalette } from '@/hooks/use-palette';

type Channel = 'heart' | 'recommend' | 'music' | 'playlist';

const CHANNELS: { key: Channel; label: string }[] = [
  { key: 'heart', label: '心动' },
  { key: 'recommend', label: '推荐' },
  { key: 'music', label: '音乐' },
  { key: 'playlist', label: '歌单' },
];

function formatCount(value?: number): string {
  if (!value || !Number.isFinite(value) || value <= 0) return '';
  if (value >= 100000000) return `${(value / 100000000).toFixed(1).replace(/\.0$/, '')}亿`;
  if (value >= 10000) return `${Math.round(value / 10000)}万`;
  return String(value);
}

function HeroCard({
  width,
  imageUrl,
  title,
  subtitle,
  onPress,
}: {
  width: number;
  imageUrl?: string | null;
  title: string;
  subtitle: string;
  onPress: () => void;
}) {
  const palette = usePalette();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.heroCard,
        { width, height: width, backgroundColor: palette.cardAlt, opacity: pressed ? 0.82 : 1 },
      ]}>
      {imageUrl ? (
        <Image source={{ uri: imageUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={180} />
      ) : (
        <LinearGradient
          colors={['#2A4D3C', '#14251D']}
          style={StyleSheet.absoluteFill}
        />
      )}
      <LinearGradient
        colors={['transparent', 'rgba(0,0,0,0.78)']}
        locations={[0.35, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.heroTextWrap}>
        <Text style={styles.heroTitle} numberOfLines={1}>
          {title}
        </Text>
        <Text style={styles.heroSub} numberOfLines={1}>
          {subtitle}
        </Text>
      </View>
      <View style={styles.heroPlay}>
        <Ionicons name="play" size={17} color="#FFFFFF" />
      </View>
    </Pressable>
  );
}

function HotSongRow({
  track,
  index,
  onPress,
}: {
  track: PlayerTrack;
  index: number;
  onPress: () => void;
}) {
  const palette = usePalette();
  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [styles.songRow, { opacity: pressed ? 0.62 : 1 }]}>
      <Artwork uri={track.coverUrl} size={48} radius={8} />
      <View style={styles.songInfo}>
        <View style={styles.songTitleRow}>
          <Text style={[styles.songTitle, { color: palette.text }]} numberOfLines={1}>
            {track.title}
          </Text>
          {track.vip ? (
            <Text style={[styles.vipBadge, { color: palette.accent, borderColor: palette.accent }]}>
              VIP
            </Text>
          ) : null}
        </View>
        <Text style={[styles.songArtist, { color: palette.textTertiary }]} numberOfLines={1}>
          {track.artist || '未知歌手'}
        </Text>
      </View>
      <Ionicons name="play" size={19} color={palette.text} />
    </Pressable>
  );
}

export default function HomeScreen() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const player = usePlayer();
  const refreshGate = usePullRefreshGate();
  const [channel, setChannel] = useState<Channel>('recommend');
  const [menuOpen, setMenuOpen] = useState(false);
  const [account, setAccount] = useState<QQAccount | null>(null);
  const [signedToday, setSignedToday] = useState(false);
  const [signing, setSigning] = useState(false);
  const [tops, setTops] = useState<QQToplist[]>([]);
  const [playlistSquare, setPlaylistSquare] = useState<QQPlaylistSquareItem[]>([]);
  const [hotSongs, setHotSongs] = useState<PlayerTrack[]>([]);
  const [forYou, setForYou] = useState<PlayerTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const requestId = useRef(0);

  const loadAll = useCallback(async (silent = false) => {
    const id = ++requestId.current;
    if (!silent) setLoading(true);
    try {
      const acct = await hydrateQQAccount();
      if (id !== requestId.current) return;
      setAccount(acct);
      if (acct) {
        fetchQQSignInInfo()
          .then((info) => {
            if (id === requestId.current) setSignedToday(info.signedToday);
          })
          .catch(() => undefined);
      } else {
        setSignedToday(false);
      }

      const [topList, square] = await Promise.all([
        fetchQQToplists().catch(() => [] as QQToplist[]),
        fetchQQPlaylistSquare(1, 12).catch(() => ({ items: [] as QQPlaylistSquareItem[], hasMore: false })),
      ]);
      if (id !== requestId.current) return;
      setTops(topList);
      setPlaylistSquare(square.items);

      const hotTop = topList.find((item) => /热歌/.test(item.title)) ?? topList[0];
      const hotId = hotTop?.topId ?? 26;
      const [hot, guess] = await Promise.all([
        fetchQQTopSongs(hotId, 1, 12)
          .then((res) => res.tracks)
          .catch(() => [] as PlayerTrack[]),
        acct
          ? fetchQQGuessRecommend(20).catch(() => [] as PlayerTrack[])
          : Promise.resolve([] as PlayerTrack[]),
      ]);
      if (id !== requestId.current) return;
      setHotSongs(hot);
      setForYou(guess.length ? guess : hot);
    } finally {
      if (id === requestId.current) {
        setLoading(false);
        setRefreshing(false);
      }
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void loadAll(true);
    }, [loadAll])
  );

  const onRefresh = useCallback(() => {
    setRefreshing(true);
    void loadAll(true);
  }, [loadAll]);

  const onClaim = useCallback(async () => {
    if (!account) {
      router.push('/qq-login');
      return;
    }
    if (signing) return;
    setSigning(true);
    try {
      const result = await claimQQSignIn();
      if (result.success) {
        setSignedToday(true);
        showToast(result.rewardSeconds === 86400 ? '今日畅听卡已到账' : '领取成功');
      } else if (result.alreadyDone) {
        setSignedToday(true);
        showToast('今天已经领过了，明天再来');
      } else {
        showToast(result.message);
      }
    } catch {
      showToast('领取失败，请稍后重试');
    } finally {
      setSigning(false);
    }
  }, [account, signing]);

  const playList = async (list: PlayerTrack[], index: number) => {
    if (!list.length) return;
    await playerActions.playTracks(list, index);
    router.push('/player');
  };

  const hotTop = useMemo(
    () => tops.find((item) => /热歌/.test(item.title)) ?? tops[0] ?? null,
    [tops]
  );

  const cardWidth = Math.floor(Math.min(138, (width - 28) / 2.45));
  const gridWidth = Math.floor((width - 28 - 10) / 2);
  const dailyCover = forYou[0]?.coverUrl || hotSongs[0]?.coverUrl || playlistSquare[0]?.coverUrl || null;
  const chartCover = hotTop?.coverUrl || hotSongs[0]?.coverUrl || null;
  const heartCover = forYou[0]?.coverUrl || hotSongs[0]?.coverUrl || dailyCover;

  const renderChannelHeader = () => {
    if (channel === 'heart') {
      return (
        <View style={styles.channelHead}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.channelTitle, { color: palette.text }]}>心动模式</Text>
            <Text style={[styles.channelSub, { color: palette.textTertiary }]}>
              根据你的口味推荐 · {forYou.length} 首
            </Text>
          </View>
          <Pressable
            onPress={() => void playList(forYou, 0).catch(showPlaybackError)}
            style={[styles.playAllButton, { backgroundColor: palette.accent }]}>
            <Ionicons name="play" size={13} color="#FFFFFF" />
            <Text style={styles.playAllText}>播放全部</Text>
          </Pressable>
        </View>
      );
    }
    if (channel === 'music') {
      return (
        <View style={styles.channelHead}>
          <View style={{ flex: 1 }}>
            <Text style={[styles.channelTitle, { color: palette.text }]}>
              {hotTop?.title || 'QQ音乐热歌榜'}
            </Text>
            <Text style={[styles.channelSub, { color: palette.textTertiary }]}>
              实时热歌 · {hotSongs.length} 首
            </Text>
          </View>
          <Pressable
            onPress={() => void playList(hotSongs, 0).catch(showPlaybackError)}
            style={[styles.playAllButton, { backgroundColor: palette.accent }]}>
            <Ionicons name="play" size={13} color="#FFFFFF" />
            <Text style={styles.playAllText}>播放全部</Text>
          </Pressable>
        </View>
      );
    }
    return null;
  };

  return (
    <View style={[styles.root, { backgroundColor: palette.background, paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable onPress={() => setMenuOpen(true)} hitSlop={10} style={styles.menuButton}>
          <Ionicons name="menu" size={26} color={palette.text} />
        </Pressable>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.channelRow}
          style={{ flex: 1 }}>
          {CHANNELS.map((item) => {
            const active = channel === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => setChannel(item.key)}
                style={({ pressed }) => [styles.channelItem, { opacity: pressed ? 0.7 : 1 }]}>
                <Text
                  style={[
                    styles.channelLabel,
                    {
                      color: active ? palette.text : palette.textTertiary,
                      fontWeight: active ? '800' : '500',
                    },
                  ]}>
                  {item.label}
                </Text>
                <View
                  style={[
                    styles.channelLine,
                    { backgroundColor: active ? palette.text : 'transparent' },
                  ]}
                />
              </Pressable>
            );
          })}
        </ScrollView>
        <Pressable onPress={() => router.push('/qq-search')} hitSlop={10} style={styles.searchButton}>
          <Ionicons name="search" size={24} color={palette.text} />
        </Pressable>
      </View>

      <ScrollView
        {...refreshGate.scrollProps}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 96 }}
        refreshControl={
          <RefreshControl
            enabled={refreshGate.enabled}
            refreshing={refreshing}
            onRefresh={onRefresh}
            tintColor={palette.accent}
            colors={[palette.accent]}
            progressBackgroundColor={palette.card}
          />
        }>
        {channel === 'recommend' ? (
          <>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.heroRow}>
              <HeroCard
                width={cardWidth}
                imageUrl={dailyCover}
                title="每日推荐"
                subtitle="今日限定好歌推荐"
                onPress={() => router.push('/qq-daily')}
              />
              <HeroCard
                width={cardWidth}
                imageUrl={chartCover}
                title="榜单推荐"
                subtitle="QQ音乐官方排行榜"
                onPress={() => router.push(`/toplist/${hotTop?.topId ?? 26}` as never)}
              />
              <HeroCard
                width={cardWidth}
                imageUrl={heartCover}
                title="心动模式"
                subtitle="红心歌曲和相似推荐"
                onPress={() => void playList(forYou, 0).catch(showPlaybackError)}
              />
              <Pressable
                onPress={() => void onClaim()}
                disabled={signing}
                style={({ pressed }) => [
                  styles.claimHero,
                  { width: cardWidth, height: cardWidth, opacity: pressed ? 0.86 : 1 },
                ]}>
                <LinearGradient
                  colors={['#2A5E45', '#173425']}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <Ionicons name="gift-outline" size={26} color="#D8F7E7" />
                <View style={styles.claimHeroBottom}>
                  <Text style={styles.heroTitle}>每日领会员</Text>
                  <Text style={styles.heroSub} numberOfLines={1}>
                    {!account ? '登录后每天领 1 天' : signedToday ? '今日已领' : signing ? '领取中…' : '立即领取'}
                  </Text>
                </View>
              </Pressable>
            </ScrollView>

            <Pressable
              onPress={() => router.push('/qq-discover' as never)}
              style={({ pressed }) => [styles.sectionHead, { opacity: pressed ? 0.7 : 1 }]}>
              <Text style={[styles.sectionTitle, { color: palette.text }]}>推荐歌单</Text>
              <Ionicons name="chevron-forward" size={18} color={palette.text} />
            </Pressable>

            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.playlistRow}>
              {playlistSquare.map((item, index) => (
                <Pressable
                  key={item.id}
                  onPress={() =>
                    router.push(`/qq-playlist/${item.id}?dirid=${item.dirid}` as never)
                  }
                  style={({ pressed }) => [
                    styles.playlistCard,
                    { opacity: pressed ? 0.75 : 1 },
                  ]}>
                  <View
                    style={{
                      width: 128,
                      height: 128,
                      borderRadius: 8,
                      overflow: 'hidden',
                      backgroundColor: palette.cardAlt,
                    }}>
                    <Artwork uri={item.coverUrl} size={128} radius={8} />
                    {index === 0 ? (
                      <View style={styles.recBadge}>
                        <Text style={styles.recBadgeText}>根据收藏推荐</Text>
                      </View>
                    ) : null}
                  </View>
                  <Text
                    style={[styles.playlistTitle, { color: palette.text }]}
                    numberOfLines={2}>
                    {item.title}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>

            <View style={styles.sectionHeadPlain}>
              <Text style={[styles.sectionTitle, { color: palette.text }]}>近期热播</Text>
            </View>
            <View style={{ paddingHorizontal: 10 }}>
              {hotSongs.slice(0, 6).map((track, index) => (
                <HotSongRow
                  key={`${track.hash}-${index}`}
                  track={track}
                  index={index}
                  onPress={() => void playList(hotSongs, index).catch(showPlaybackError)}
                />
              ))}
            </View>
          </>
        ) : null}

        {channel === 'heart' || channel === 'music' ? (
          <>
            {renderChannelHeader()}
            <View style={{ paddingHorizontal: 10 }}>
              {(channel === 'heart' ? forYou : hotSongs).map((track, index) => (
                <HotSongRow
                  key={`${track.hash}-${index}`}
                  track={track}
                  index={index}
                  onPress={() =>
                    void playList(channel === 'heart' ? forYou : hotSongs, index).catch(
                      showPlaybackError
                    )
                  }
                />
              ))}
            </View>
          </>
        ) : null}

        {channel === 'playlist' ? (
          <>
            <View style={styles.sectionHeadPlain}>
              <Text style={[styles.sectionTitle, { color: palette.text }]}>歌单广场</Text>
            </View>
            <View style={styles.playlistGrid}>
              {playlistSquare.map((item) => (
                <Pressable
                  key={item.id}
                  onPress={() =>
                    router.push(`/qq-playlist/${item.id}?dirid=${item.dirid}` as never)
                  }
                  style={({ pressed }) => [
                    { width: gridWidth, opacity: pressed ? 0.75 : 1 },
                  ]}>
                  <View
                    style={{
                      width: gridWidth,
                      height: gridWidth,
                      borderRadius: 10,
                      overflow: 'hidden',
                      backgroundColor: palette.cardAlt,
                    }}>
                    <Artwork uri={item.coverUrl} size={gridWidth} radius={10} />
                    {formatCount(item.playCount) ? (
                      <Text style={styles.gridPlayCount}>{formatCount(item.playCount)} 播放</Text>
                    ) : null}
                  </View>
                  <Text
                    style={[styles.gridTitle, { color: palette.text }]}
                    numberOfLines={2}>
                    {item.title}
                  </Text>
                </Pressable>
              ))}
            </View>
          </>
        ) : null}

        {loading && !hotSongs.length && !playlistSquare.length ? (
          <Text style={[styles.status, { color: palette.textTertiary }]}>加载中…</Text>
        ) : null}
      </ScrollView>

      <SideMenu visible={menuOpen} onClose={() => setMenuOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  menuButton: {
    width: 38,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  channelRow: {
    alignItems: 'center',
    gap: 20,
    paddingHorizontal: 6,
  },
  channelItem: {
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
  },
  channelLabel: { fontSize: 17 },
  channelLine: { width: 18, height: 2.5, borderRadius: 2 },
  searchButton: {
    width: 38,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroRow: {
    paddingHorizontal: 14,
    paddingTop: 10,
    gap: 10,
  },
  heroCard: {
    borderRadius: 8,
    overflow: 'hidden',
    justifyContent: 'flex-end',
  },
  heroTextWrap: {
    paddingLeft: 13,
    paddingRight: 46,
    paddingBottom: 13,
  },
  heroTitle: {
    color: '#FFFFFF',
    fontSize: 17,
    fontWeight: '800',
  },
  heroSub: {
    color: 'rgba(255,255,255,0.68)',
    fontSize: 11,
    marginTop: 5,
  },
  heroPlay: {
    position: 'absolute',
    right: 12,
    bottom: 14,
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  claimHero: {
    borderRadius: 8,
    overflow: 'hidden',
    padding: 14,
    justifyContent: 'space-between',
  },
  claimHeroBottom: { gap: 2 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 14,
    paddingTop: 22,
    paddingBottom: 10,
  },
  sectionHeadPlain: {
    paddingHorizontal: 14,
    paddingTop: 22,
    paddingBottom: 8,
  },
  sectionTitle: { fontSize: 18, fontWeight: '800' },
  playlistRow: {
    paddingHorizontal: 14,
    gap: 10,
  },
  playlistCard: { width: 128 },
  recBadge: {
    position: 'absolute',
    left: 5,
    bottom: 5,
    backgroundColor: 'rgba(0,0,0,0.55)',
    borderRadius: 3,
    paddingHorizontal: 4,
    paddingVertical: 2,
  },
  recBadgeText: { color: '#FFFFFF', fontSize: 9 },
  playlistTitle: {
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 18,
    marginTop: 7,
  },
  songRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 11,
    paddingHorizontal: 4,
    paddingVertical: 7,
  },
  songInfo: { flex: 1, gap: 4 },
  songTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  songTitle: {
    flexShrink: 1,
    fontSize: 15.5,
    fontWeight: '700',
  },
  vipBadge: {
    fontSize: 8,
    fontWeight: '800',
    borderWidth: 1,
    borderRadius: 3,
    paddingHorizontal: 3,
    paddingVertical: 1,
    overflow: 'hidden',
  },
  songArtist: { fontSize: 12 },
  channelHead: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingTop: 18,
    paddingBottom: 10,
    gap: 10,
  },
  channelTitle: { fontSize: 20, fontWeight: '800' },
  channelSub: { fontSize: 12, marginTop: 4 },
  playAllButton: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  playAllText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  playlistGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 10,
    paddingHorizontal: 14,
  },
  gridPlayCount: {
    position: 'absolute',
    left: 8,
    bottom: 8,
    color: '#FFFFFF',
    fontSize: 10.5,
    backgroundColor: 'rgba(0,0,0,0.5)',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 8,
    overflow: 'hidden',
  },
  gridTitle: {
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 18,
    marginTop: 7,
    marginBottom: 6,
  },
  status: { textAlign: 'center', fontSize: 13, paddingVertical: 32 },
});
