import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useRef, useState } from 'react';
import { Pressable, RefreshControl, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Artwork } from '@/components/ui/artwork';
import { showToast } from '@/components/ui/toast';
import { SongListItem } from '@/components/ui/song-list-item';
import { playerActions, usePlayer } from '@/features/player/store';
import type { PlayerTrack } from '@/features/player/types';
import {
  fetchQQGuessRecommend,
  fetchQQTopSongs,
  fetchQQToplists,
  getQQAccount,
  hydrateQQAccount,
  type QQAccount,
  type QQToplist,
} from '@/features/qq/qq-api';
import { usePullRefreshGate } from '@/hooks/use-pull-refresh-gate';
import { usePalette } from '@/hooks/use-palette';

const PREFERRED_TOPS = [26, 62, 27, 28];

export default function HomeScreen() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const player = usePlayer();
  const refreshGate = usePullRefreshGate();
  const [account, setAccount] = useState<QQAccount | null>(getQQAccount());
  const [daily, setDaily] = useState<PlayerTrack[]>([]);
  const [tops, setTops] = useState<QQToplist[]>([]);
  const [selectedTop, setSelectedTop] = useState<number>(26);
  const selectedTopRef = useRef(26);
  const [topTracks, setTopTracks] = useState<PlayerTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const requestId = useRef(0);

  const loadTop = useCallback(async (topId: number) => {
    try {
      const result = await fetchQQTopSongs(topId, 1, 30);
      setTopTracks(result.tracks);
    } catch {
      setTopTracks([]);
    }
  }, []);

  const loadAll = useCallback(
    async (silent = false) => {
      const id = ++requestId.current;
      if (!silent) setLoading(true);
      setError('');
      const acct = await hydrateQQAccount();
      if (id !== requestId.current) return;
      setAccount(acct);

      let dailyTracks: PlayerTrack[] = [];
      if (acct) {
        try {
          dailyTracks = await fetchQQGuessRecommend(30);
        } catch {
          dailyTracks = [];
        }
      }
      if (id !== requestId.current) return;
      setDaily(dailyTracks);

      let topList: QQToplist[] = [];
      try {
        topList = await fetchQQToplists();
      } catch {
        topList = [];
      }
      if (id !== requestId.current) return;
      const preferred = PREFERRED_TOPS.map((topId) => topList.find((item) => item.topId === topId)).filter(
        (item): item is QQToplist => Boolean(item)
      );
      const picked = (preferred.length ? preferred : topList).slice(0, 6);
      setTops(picked);
      const targetId = picked.some((item) => item.topId === selectedTopRef.current)
        ? selectedTopRef.current
        : picked[0]?.topId ?? 26;
      selectedTopRef.current = targetId;
      setSelectedTop(targetId);
      await loadTop(targetId);
      if (id !== requestId.current) return;
      if (!dailyTracks.length && !picked.length) {
        setError('加载失败，请检查网络后下拉重试');
      }
      setLoading(false);
      setRefreshing(false);
    },
    [loadTop]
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

  const onSelectTop = (topId: number) => {
    selectedTopRef.current = topId;
    setSelectedTop(topId);
    setTopTracks([]);
    void loadTop(topId);
  };

  const play = async (list: PlayerTrack[], index: number) => {
    if (!list.length) return;
    await playerActions.playTracks(list, index);
    router.push('/player');
  };

  const openAccount = () => {
    if (account) router.push('/(tabs)/me');
    else router.push('/qq-login');
  };

  const showDaily = Boolean(account && daily.length);
  const list = showDaily ? daily : topTracks;
  const sectionTitle = showDaily ? '每日推荐' : '热门榜单';

  return (
    <View style={[styles.root, { backgroundColor: palette.background, paddingTop: insets.top }]}>
      <ScrollView
        {...refreshGate.scrollProps}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 172 }}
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
        <View style={styles.header}>
          <View>
            <Text style={[styles.brand, { color: palette.accent }]}>QQ音乐</Text>
            <Text style={[styles.brandSub, { color: palette.text }]}>简洁版</Text>
          </View>
          <Pressable
            onPress={openAccount}
            style={({ pressed }) => [
              styles.accountChip,
              { backgroundColor: palette.card, borderColor: palette.border, opacity: pressed ? 0.7 : 1 },
            ]}>
            {account?.avatar ? (
              <Artwork uri={account.avatar} size={28} radius={14} />
            ) : (
              <View style={[styles.avatarFallback, { backgroundColor: palette.accentSoft }]}>
                <Ionicons name="person" size={15} color={palette.accent} />
              </View>
            )}
            <Text style={[styles.accountText, { color: palette.text }]} numberOfLines={1}>
              {account ? account.nickname || '已登录' : '登录领畅听卡'}
            </Text>
          </Pressable>
        </View>

        {!account ? (
          <Pressable
            onPress={() => router.push('/qq-login')}
            style={({ pressed }) => [
              styles.loginBanner,
              { backgroundColor: palette.accentSoft, opacity: pressed ? 0.8 : 1 },
            ]}>
            <View style={{ flex: 1 }}>
              <Text style={[styles.bannerTitle, { color: palette.text }]}>登录 QQ 音乐</Text>
              <Text style={[styles.bannerSub, { color: palette.textSecondary }]}>
                每天签到领 1 天畅听卡，会员曲库免费听
              </Text>
            </View>
            <View style={[styles.bannerButton, { backgroundColor: palette.accent }]}>
              <Text style={styles.bannerButtonText}>去登录</Text>
            </View>
          </Pressable>
        ) : null}

        <View style={styles.sectionHead}>
          <Text style={[styles.sectionTitle, { color: palette.text }]}>{sectionTitle}</Text>
          {showDaily ? (
            <Text style={[styles.sectionBadge, { color: palette.accent }]}>为你生成 · 每日更新</Text>
          ) : (
            <Text style={[styles.sectionBadge, { color: palette.textTertiary }]}>实时热门</Text>
          )}
        </View>

        {!showDaily && tops.length ? (
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={styles.topChips}>
            {tops.map((top) => {
              const active = top.topId === selectedTop;
              return (
                <Pressable
                  key={top.topId}
                  onPress={() => onSelectTop(top.topId)}
                  style={({ pressed }) => [
                    styles.topChip,
                    {
                      backgroundColor: active ? palette.accentSoft : palette.card,
                      borderColor: active ? palette.accent : palette.border,
                      opacity: pressed ? 0.7 : 1,
                    },
                  ]}>
                  <Text
                    style={{
                      color: active ? palette.accent : palette.textSecondary,
                      fontSize: 13,
                      fontWeight: '600',
                    }}>
                    {top.title.replace(/榜$/, '')}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        ) : null}

        {loading && !list.length ? (
          <Text style={[styles.status, { color: palette.textTertiary }]}>加载中…</Text>
        ) : null}
        {!loading && error && !list.length ? (
          <Text style={[styles.status, { color: palette.textTertiary }]}>{error}</Text>
        ) : null}
        {!loading && !error && !list.length ? (
          <Text style={[styles.status, { color: palette.textTertiary }]}>
            {account ? '每日推荐暂时没有内容，下拉试试' : '榜单暂时没有内容，下拉试试'}
          </Text>
        ) : null}

        <View style={{ paddingHorizontal: 6 }}>
          {list.map((track, index) => (
            <SongListItem
              key={`${track.source ?? ''}-${track.hash}-${index}`}
              track={track}
              rank={showDaily ? undefined : index + 1}
              active={player.track?.hash === track.hash && (player.track?.source ?? '') === (track.source ?? '')}
              onPress={() => {
                void play(list, index).catch(() => showToast('播放失败'));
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingTop: 10,
    paddingBottom: 12,
  },
  brand: { fontSize: 13, fontWeight: '800', letterSpacing: 0.5 },
  brandSub: { fontSize: 22, fontWeight: '800', marginTop: 1 },
  accountChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    maxWidth: 180,
    paddingLeft: 6,
    paddingRight: 12,
    height: 38,
    borderRadius: 19,
    borderWidth: StyleSheet.hairlineWidth,
  },
  avatarFallback: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  accountText: { fontSize: 12, fontWeight: '600', flexShrink: 1 },
  loginBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginHorizontal: 16,
    marginBottom: 10,
    padding: 14,
    borderRadius: 16,
  },
  bannerTitle: { fontSize: 15, fontWeight: '700' },
  bannerSub: { fontSize: 12, marginTop: 4, lineHeight: 17 },
  bannerButton: { paddingHorizontal: 14, height: 32, borderRadius: 16, justifyContent: 'center' },
  bannerButtonText: { color: '#FFFFFF', fontSize: 12, fontWeight: '700' },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    marginTop: 8,
    marginBottom: 10,
  },
  sectionTitle: { fontSize: 19, fontWeight: '800' },
  sectionBadge: { fontSize: 11, fontWeight: '600' },
  topChips: { paddingHorizontal: 16, gap: 8, paddingBottom: 6 },
  topChip: {
    height: 31,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  status: { textAlign: 'center', fontSize: 13, paddingVertical: 36 },
});
