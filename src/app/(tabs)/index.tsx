import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import {
  Alert,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Artwork } from '@/components/ui/artwork';
import { showToast } from '@/components/ui/toast';
import { SongListItem } from '@/components/ui/song-list-item';
import { playerActions, usePlayer } from '@/features/player/store';
import { showPlaybackError } from '@/features/player/play-error';
import type { PlayerTrack } from '@/features/player/types';
import {
  claimQQSignIn,
  fetchQQGuessRecommend,
  fetchQQSignInInfo,
  fetchQQTopSongs,
  fetchQQToplists,
  getQQAccount,
  hydrateQQAccount,
  type QQAccount,
  type QQToplist,
} from '@/features/qq/qq-api';
import { usePullRefreshGate } from '@/hooks/use-pull-refresh-gate';
import { usePalette } from '@/hooks/use-palette';

function greetingText(): string {
  const hour = new Date().getHours();
  if (hour < 6) return '夜深了';
  if (hour < 11) return '早上好';
  if (hour < 14) return '中午好';
  if (hour < 18) return '下午好';
  return '晚上好';
}


export default function HomeScreen() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const player = usePlayer();
  const refreshGate = usePullRefreshGate();
  const [account, setAccount] = useState<QQAccount | null>(getQQAccount());
  const [signedToday, setSignedToday] = useState(false);
  const [expireTime, setExpireTime] = useState(0);
  const [signing, setSigning] = useState(false);
  const [tops, setTops] = useState<QQToplist[]>([]);
  const [forYou, setForYou] = useState<PlayerTrack[]>([]);
  const [topSongs, setTopSongs] = useState<PlayerTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const requestId = useRef(0);

  const refreshSignInfo = useCallback(async (acct: QQAccount | null) => {
    if (!acct) {
      setSignedToday(false);
      setExpireTime(0);
      return;
    }
    try {
      const info = await fetchQQSignInInfo();
      setSignedToday(info.signedToday);
      setExpireTime(info.expireTime);
    } catch {
      // 网络异常时保留上次状态
    }
  }, []);

  const loadAll = useCallback(
    async (silent = false) => {
      const id = ++requestId.current;
      if (!silent) setLoading(true);
      const acct = await hydrateQQAccount();
      if (id !== requestId.current) return;
      setAccount(acct);

      const [topList, hot] = await Promise.all([
        fetchQQToplists().catch(() => [] as QQToplist[]),
        fetchQQTopSongs(26, 1, 8)
          .then((res) => res.tracks)
          .catch(() => [] as PlayerTrack[]),
        refreshSignInfo(acct),
      ]);
      if (id !== requestId.current) return;
      setTops(topList);
      setTopSongs(hot);

      let rec: PlayerTrack[] = [];
      if (acct) {
        rec = await fetchQQGuessRecommend(8).catch(() => []);
      }
      if (id !== requestId.current) return;
      setForYou(rec);
      setLoading(false);
      setRefreshing(false);
    },
    [refreshSignInfo]
  );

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
        setExpireTime(result.expireTime);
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

  const openMenu = () => {
    Alert.alert(
      '菜单',
      account ? `已登录：${account.nickname || 'QQ 音乐用户'}` : '未登录 QQ 音乐',
      [
        { text: '每日领会员', onPress: () => void onClaim() },
        {
          text: account ? '账号与我的' : '登录 QQ 音乐',
          onPress: () => router.push(account ? '/(tabs)/me' : '/qq-login'),
        },
        { text: '取消', style: 'cancel' },
      ]
    );
  };

  const playList = async (list: PlayerTrack[], index: number) => {
    if (!list.length) return;
    await playerActions.playTracks(list, index);
    router.push('/player');
  };

  const list = forYou.length ? forYou : topSongs;
  const listTitle = forYou.length ? '猜你喜欢' : '今日热歌';
  const claimSub = signedToday
    ? expireTime
      ? '今日权益已到账，会员曲库免费听'
      : '今日已领取，会员曲库免费听'
    : account
      ? '领取后当天免费听会员曲库'
      : '登录后每天可领 1 天会员';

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
            onRefresh={onRefresh}
            tintColor={palette.accent}
            colors={[palette.accent]}
            progressBackgroundColor={palette.card}
          />
        }>
        {/* 顶栏：菜单 + 搜索框 */}
        <View style={styles.topBar}>
          <Pressable onPress={openMenu} hitSlop={8} style={styles.menuButton}>
            <Ionicons name="menu" size={26} color={palette.text} />
          </Pressable>
          <Pressable
            onPress={() => router.push('/qq-search')}
            style={({ pressed }) => [
              styles.searchBar,
              { backgroundColor: palette.card, opacity: pressed ? 0.75 : 1 },
            ]}>
            <Ionicons name="search-outline" size={17} color={palette.textTertiary} />
            <Text style={[styles.searchPlaceholder, { color: palette.textTertiary }]} numberOfLines={1}>
              搜索歌曲、歌手、专辑
            </Text>
          </Pressable>
        </View>

        {/* 问候语 */}
        <View style={styles.greetingRow}>
          <Text style={[styles.greeting, { color: palette.text }]}>{greetingText()}</Text>
          <Text style={[styles.greetingSub, { color: palette.textTertiary }]}>今天想听点什么</Text>
        </View>

        {/* 每日领会员横幅（替代原会员/广告位） */}
        <Pressable
          onPress={() => void onClaim()}
          disabled={signing}
          style={({ pressed }) => [styles.bannerWrap, { opacity: pressed ? 0.9 : 1 }]}>
          <LinearGradient
            colors={['#D6453F', '#B92727']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.banner}>
            <View style={{ flex: 1 }}>
              <View style={styles.bannerTitleRow}>
                <Ionicons name="gift-outline" size={16} color="#FFE3B8" />
                <Text style={styles.bannerTitle}>每日领会员</Text>
              </View>
              <Text style={styles.bannerSub} numberOfLines={1}>
                {claimSub}
              </Text>
            </View>
            <View style={styles.bannerButton}>
              <Text style={styles.bannerButtonText}>
                {signing ? '领取中…' : signedToday ? '今日已领' : account ? '立即领取' : '去登录'}
              </Text>
            </View>
          </LinearGradient>
        </Pressable>

        {/* 快捷入口 */}
        <View style={styles.quickRow}>
          {[
            { label: '每日推荐', icon: 'calendar-outline' as const, onPress: () => router.push('/qq-daily') },
            { label: '私人漫游', icon: 'radio-outline' as const, onPress: () => router.push('/(tabs)/radio') },
            { label: '歌单', icon: 'albums-outline' as const, onPress: () => router.push('/(tabs)/discover') },
            { label: '排行榜', icon: 'bar-chart-outline' as const, onPress: () => router.push('/(tabs)/discover') },
          ].map((item) => (
            <Pressable
              key={item.label}
              onPress={item.onPress}
              style={({ pressed }) => [styles.quickItem, { opacity: pressed ? 0.6 : 1 }]}>
              <View style={[styles.quickIcon, { backgroundColor: palette.accentSoft }]}>
                <Ionicons name={item.icon} size={23} color={palette.accent} />
              </View>
              <Text style={[styles.quickLabel, { color: palette.textSecondary }]}>{item.label}</Text>
            </Pressable>
          ))}
        </View>

        {/* 推荐歌单 */}
        <View style={styles.sectionHead}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>推荐歌单</Text>
          <Pressable
            onPress={() => router.push('/(tabs)/discover')}
            hitSlop={8}
            style={{ flexDirection: 'row', alignItems: 'center' }}>
            <Text style={[styles.sectionMore, { color: palette.textTertiary }]}>更多</Text>
            <Ionicons name="chevron-forward" size={14} color={palette.textTertiary} />
          </Pressable>
        </View>

        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.playlistRow}>
          {(tops.length ? tops : []).slice(0, 10).map((top) => (
            <Pressable
              key={top.topId}
              onPress={() => router.push(`/toplist/${top.topId}`)}
              style={({ pressed }) => [styles.playlistCard, { opacity: pressed ? 0.75 : 1 }]}>
              <View style={[styles.playlistCover, { backgroundColor: palette.cardAlt }]}>
                <Artwork uri={top.coverUrl} size={118} radius={10} />
              </View>
              <Text style={[styles.playlistTitle, { color: palette.text }]} numberOfLines={2}>
                {top.title}
              </Text>
              {top.subtitle ? (
                <Text style={[styles.playlistSub, { color: palette.textTertiary }]} numberOfLines={1}>
                  {top.subtitle}
                </Text>
              ) : null}
            </Pressable>
          ))}
        </ScrollView>

        {/* 猜你喜欢 / 今日热歌 */}
        <View style={styles.sectionHead}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>{listTitle}</Text>
          <Pressable
            onPress={() => {
              if (list.length) void playList(list, 0).catch(showPlaybackError);
            }}
            hitSlop={8}
            style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
            <Ionicons name="play-circle-outline" size={17} color={palette.accent} />
            <Text style={[styles.sectionMore, { color: palette.accent }]}>播放全部</Text>
          </Pressable>
        </View>

        {loading && !list.length ? (
          <Text style={[styles.status, { color: palette.textTertiary }]}>加载中…</Text>
        ) : null}
        {!loading && !list.length ? (
          <Text style={[styles.status, { color: palette.textTertiary }]}>暂时没有推荐内容，下拉刷新试试</Text>
        ) : null}

        <View style={{ paddingHorizontal: 6 }}>
          {list.map((track, index) => (
            <SongListItem
              key={`${track.source ?? ''}-${track.hash}-${index}`}
              track={track}
              active={
                player.track?.hash === track.hash &&
                (player.track?.source ?? '') === (track.source ?? '')
              }
              onPress={() => {
                void playList(list, index).catch(showPlaybackError);
              }}
            />
          ))}
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingTop: 8,
    paddingBottom: 6,
  },
  menuButton: { width: 32, height: 36, alignItems: 'center', justifyContent: 'center' },
  searchBar: {
    flex: 1,
    height: 36,
    borderRadius: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 13,
  },
  searchPlaceholder: { fontSize: 13, flex: 1 },
  greetingRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
  },
  greeting: { fontSize: 21, fontWeight: '800' },
  greetingSub: { fontSize: 12 },
  bannerWrap: { marginHorizontal: 14, marginTop: 6 },
  banner: {
    borderRadius: 14,
    paddingHorizontal: 16,
    paddingVertical: 13,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  bannerTitleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  bannerTitle: { color: '#FFFFFF', fontSize: 15, fontWeight: '800' },
  bannerSub: { color: 'rgba(255,255,255,0.86)', fontSize: 11.5, marginTop: 4 },
  bannerButton: {
    height: 31,
    paddingHorizontal: 13,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  bannerButtonText: { color: '#B92727', fontSize: 12, fontWeight: '800' },
  quickRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    paddingHorizontal: 10,
    paddingTop: 18,
    paddingBottom: 8,
  },
  quickItem: { alignItems: 'center', gap: 7, width: 72 },
  quickIcon: {
    width: 50,
    height: 50,
    borderRadius: 25,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickLabel: { fontSize: 12, fontWeight: '500' },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    marginTop: 14,
    marginBottom: 10,
  },
  sectionTitle: { fontSize: 18, fontWeight: '800' },
  sectionMore: { fontSize: 12 },
  playlistRow: { paddingHorizontal: 14, gap: 12 },
  playlistCard: { width: 118 },
  playlistCover: { width: 118, height: 118, borderRadius: 10, overflow: 'hidden' },
  playlistTitle: { fontSize: 13, fontWeight: '500', lineHeight: 18, marginTop: 7 },
  playlistSub: { fontSize: 11, marginTop: 3 },
  status: { textAlign: 'center', fontSize: 13, paddingVertical: 32 },
});
