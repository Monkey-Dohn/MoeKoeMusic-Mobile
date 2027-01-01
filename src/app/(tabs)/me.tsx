import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Artwork } from '@/components/ui/artwork';
import { showToast } from '@/components/ui/toast';
import { useQQHistory } from '@/features/qq/history';
import { resetQQLikesLocal, syncQQLikesFromQQ, useQQLiked } from '@/features/qq/likes';
import {
  claimQQSignIn,
  fetchQQSignInInfo,
  fetchQQUserPlaylists,
  getCachedSignIn,
  getQQAccount,
  hydrateQQAccount,
  logoutQQ,
  refreshQQProfile,
  type QQAccount,
  type QQUserPlaylist,
} from '@/features/qq/qq-api';
import { usePalette } from '@/hooks/use-palette';

function formatExpire(seconds: number): string {
  if (!seconds || !Number.isFinite(seconds)) return '';
  const ms = seconds > 1e12 ? seconds : seconds * 1000;
  const date = new Date(ms);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${pad(date.getMonth() + 1)}-${pad(date.getDate())} ${pad(date.getHours())}:${pad(date.getMinutes())} 到期`;
}

export default function MeScreen() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const likedTracks = useQQLiked();
  const history = useQQHistory();
  const [account, setAccount] = useState<QQAccount | null>(getQQAccount());
  const [signedToday, setSignedToday] = useState(false);
  const [qualified, setQualified] = useState(true);
  const [expireTime, setExpireTime] = useState(0);
  const [signing, setSigning] = useState(false);
  const [signChecked, setSignChecked] = useState(false);
  const [playlists, setPlaylists] = useState<QQUserPlaylist[]>([]);
  const [playlistLoading, setPlaylistLoading] = useState(false);

  const refresh = useCallback(async () => {
    const acct = await hydrateQQAccount();
    setAccount(acct);
    if (!acct) {
      setSignedToday(false);
      setExpireTime(0);
      setSignChecked(true);
      setPlaylists([]);
      return;
    }
    try {
      const [info, fresh] = await Promise.all([
        fetchQQSignInInfo(),
        refreshQQProfile().catch(() => null),
      ]);
      if (fresh) setAccount(fresh);
      setSignedToday(info.signedToday);
      setQualified(info.qualified);
      setExpireTime(info.expireTime);
      setSignChecked(true);
    } catch {
      const cached = await getCachedSignIn();
      if (cached && cached.date === new Date().toDateString()) {
        setSignedToday(true);
        setExpireTime(cached.expireTime);
      }
      setSignChecked(true);
    }
    void syncQQLikesFromQQ().catch(() => undefined);
    setPlaylistLoading(true);
    try {
      const list = await fetchQQUserPlaylists();
      setPlaylists(list);
    } catch {
      setPlaylists([]);
    } finally {
      setPlaylistLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const onSignIn = useCallback(async () => {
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
        showToast(result.rewardSeconds === 86400 ? '今日畅听卡已到账' : '签到成功');
      } else if (result.alreadyDone) {
        setSignedToday(true);
        if (result.expireTime) setExpireTime(result.expireTime);
        showToast('今天已经领过了，明天再来');
      } else {
        showToast(result.message);
      }
    } catch (error) {
      const message = error instanceof Error && error.message ? error.message : '';
      if (/登录/.test(message)) showToast('登录已失效，请重新登录');
      else showToast('领取失败，请稍后重试');
    } finally {
      setSigning(false);
    }
  }, [account, signing]);

  const onLogout = () => {
    Alert.alert('退出登录', '退出后每日推荐和畅听卡将不可用，确定退出当前 QQ 音乐账号？', [
      { text: '取消', style: 'cancel' },
      {
        text: '退出登录',
        style: 'destructive',
        onPress: () => {
          void logoutQQ().then(() => {
            resetQQLikesLocal();
            setAccount(null);
            setSignedToday(false);
            setExpireTime(0);
            setPlaylists([]);
            showToast('已退出登录');
          });
        },
      },
    ]);
  };

  const expireLabel = signedToday && expireTime ? formatExpire(expireTime) : '';
  const likedCover = likedTracks[0]?.coverUrl ?? null;
  const recent = history.slice(0, 3);

  return (
    <View style={[styles.root, { backgroundColor: palette.background }]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 178 }}>
        {/* 顶部渐变个人信息区 */}
        <LinearGradient
          colors={['#4E1B1B', '#2A1719', palette.background]}
          locations={[0, 0.72, 1]}
          style={[styles.hero, { paddingTop: insets.top + 6 }]}>
          <View style={styles.heroTop}>
            <Text style={styles.heroTitle}>我的</Text>
            <Pressable
              onPress={() => router.push('/qq-search')}
              hitSlop={10}
              style={({ pressed }) => [{ opacity: pressed ? 0.55 : 1 }]}>
              <Ionicons name="search-outline" size={24} color="#FFFFFF" />
            </Pressable>
          </View>

          <View style={styles.profileRow}>
            {account?.avatar ? (
              <View style={styles.avatarRing}>
                <Artwork uri={account.avatar} size={66} circle />
              </View>
            ) : (
              <View style={[styles.avatarRing, styles.avatarFallback]}>
                <Ionicons name="person" size={32} color="#FFFFFF" />
              </View>
            )}
            <View style={{ flex: 1, marginLeft: 14 }}>
              <Text style={styles.nickname} numberOfLines={1}>
                {account ? account.nickname || 'QQ 音乐用户' : '未登录'}
              </Text>
              {account ? (
                <Pressable
                  onPress={() => void onSignIn()}
                  style={({ pressed }) => [styles.vipChip, { opacity: pressed ? 0.75 : 1 }]}>
                  <Ionicons name="diamond-outline" size={11} color="#FFE1B0" />
                  <Text style={styles.vipChipText}>
                    {signedToday ? '今日畅听卡已领' : '每日领会员'}
                  </Text>
                </Pressable>
              ) : (
                <Text style={styles.heroSub}>登录后同步歌单与每日推荐</Text>
              )}
              {account ? (
                <Text style={styles.heroSub} numberOfLines={1}>
                  音乐 ID：{account.musicid}
                </Text>
              ) : null}
            </View>
            {account ? (
              <Pressable
                onPress={onLogout}
                style={({ pressed }) => [styles.heroButton, { opacity: pressed ? 0.65 : 1 }]}>
                <Text style={styles.heroButtonText}>退出</Text>
              </Pressable>
            ) : (
              <Pressable
                onPress={() => router.push('/qq-login')}
                style={({ pressed }) => [
                  styles.heroLogin,
                  { backgroundColor: '#FFFFFF', opacity: pressed ? 0.8 : 1 },
                ]}>
                <Text style={{ color: palette.accent, fontSize: 13, fontWeight: '800' }}>登录</Text>
              </Pressable>
            )}
          </View>

          <View style={styles.shortcutRow}>
            {[
              { label: '最近播放', icon: 'time-outline' as const, onPress: () => router.push('/(tabs)/feed') },
              { label: '我喜欢的', icon: 'heart-outline' as const, onPress: () => router.push('/qq-likes') },
              { label: '我的歌单', icon: 'albums-outline' as const, onPress: () => router.push('/qq-playlists') },
              { label: '每日推荐', icon: 'calendar-outline' as const, onPress: () => router.push('/qq-daily') },
            ].map((item) => (
              <Pressable
                key={item.label}
                onPress={item.onPress}
                style={({ pressed }) => [styles.shortcut, { opacity: pressed ? 0.55 : 1 }]}>
                <Ionicons name={item.icon} size={23} color="rgba(255,255,255,0.92)" />
                <Text style={styles.shortcutLabel}>{item.label}</Text>
              </Pressable>
            ))}
          </View>
        </LinearGradient>

        {/* 每日畅听卡 */}
        <View
          style={[
            styles.card,
            { backgroundColor: palette.card, borderColor: palette.border, marginTop: 14 },
          ]}>
          <View style={styles.cardHead}>
            <View style={{ flex: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                <Ionicons name="gift-outline" size={16} color={palette.accent} />
                <Text style={[styles.cardTitle, { color: palette.text }]}>每日畅听卡</Text>
              </View>
              <Text style={[styles.cardSub, { color: palette.textTertiary }]}>
                {account
                  ? signedToday
                    ? expireLabel || '今日权益已到账，会员曲库免费听'
                    : '每天可领 1 天，免费听会员曲库'
                  : '登录后每天可领 1 天会员'}
              </Text>
            </View>
            <Pressable
              onPress={() => void onSignIn()}
              disabled={signing || (Boolean(account) && signedToday)}
              style={({ pressed }) => [
                styles.claimButton,
                {
                  backgroundColor: signedToday ? palette.cardAlt : palette.accent,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}>
              <Text
                style={{
                  color: signedToday ? palette.textTertiary : '#FFFFFF',
                  fontSize: 12.5,
                  fontWeight: '700',
                }}>
                {!account
                  ? '去登录'
                  : signing
                    ? '领取中…'
                    : signedToday
                      ? '今日已领'
                      : signChecked && !qualified
                        ? '暂不可领'
                        : '立即领取'}
              </Text>
            </Pressable>
          </View>
        </View>

        {/* 我的音乐卡片 */}
        <Text style={[styles.sectionTitle, { color: palette.text }]}>我的音乐</Text>
        <View style={styles.musicCardRow}>
          <Pressable
            onPress={() => router.push('/qq-likes')}
            style={({ pressed }) => [
              styles.musicCard,
              { backgroundColor: palette.card, borderColor: palette.border, opacity: pressed ? 0.75 : 1 },
            ]}>
            <View style={[styles.musicCardCover, { backgroundColor: palette.cardAlt }]}>
              {likedCover ? (
                <Artwork uri={likedCover} size={112} radius={10} />
              ) : (
                <Ionicons name="heart" size={34} color={palette.accent} />
              )}
            </View>
            <Text style={[styles.musicCardTitle, { color: palette.text }]} numberOfLines={1}>
              我喜欢的音乐
            </Text>
            <Text style={[styles.musicCardSub, { color: palette.textTertiary }]}>
              {likedTracks.length} 首
            </Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/(tabs)/radio')}
            style={({ pressed }) => [
              styles.musicCard,
              { backgroundColor: palette.card, borderColor: palette.border, opacity: pressed ? 0.75 : 1 },
            ]}>
            <LinearGradient
              colors={['#D6453F', '#A61F22']}
              style={[styles.musicCardCover, styles.musicCardGradient]}>
              <Ionicons name="radio" size={36} color="#FFFFFF" />
            </LinearGradient>
            <Text style={[styles.musicCardTitle, { color: palette.text }]} numberOfLines={1}>
              私人漫游
            </Text>
            <Text style={[styles.musicCardSub, { color: palette.textTertiary }]}>
              随机推荐好歌
            </Text>
          </Pressable>

          <Pressable
            onPress={() => router.push('/qq-daily')}
            style={({ pressed }) => [
              styles.musicCard,
              { backgroundColor: palette.card, borderColor: palette.border, opacity: pressed ? 0.75 : 1 },
            ]}>
            <LinearGradient
              colors={['#E9B45A', '#C8563D']}
              style={[styles.musicCardCover, styles.musicCardGradient]}>
              <Ionicons name="calendar" size={35} color="#FFFFFF" />
            </LinearGradient>
            <Text style={[styles.musicCardTitle, { color: palette.text }]} numberOfLines={1}>
              每日推荐
            </Text>
            <Text style={[styles.musicCardSub, { color: palette.textTertiary }]}>
              每天更新 30 首
            </Text>
          </Pressable>
        </View>

        {/* 最近播放 */}
        {recent.length ? (
          <>
            <View style={styles.sectionHead}>
              <Text style={[styles.sectionTitle, { color: palette.text, marginTop: 0 }]}>最近播放</Text>
              <Pressable
                onPress={() => router.push('/(tabs)/feed')}
                hitSlop={8}
                style={{ flexDirection: 'row', alignItems: 'center' }}>
                <Text style={{ color: palette.textTertiary, fontSize: 12 }}>全部</Text>
                <Ionicons name="chevron-forward" size={14} color={palette.textTertiary} />
              </Pressable>
            </View>
            <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
              {recent.map((entry, index) => (
                <Pressable
                  key={`${entry.track.hash}-${entry.playedAt}`}
                  onPress={() => router.push('/(tabs)/feed')}
                  style={({ pressed }) => [
                    styles.playlistRow,
                    index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.border },
                    { opacity: pressed ? 0.65 : 1 },
                  ]}>
                  <Artwork uri={entry.track.coverUrl} size={46} radius={8} />
                  <View style={{ flex: 1, marginLeft: 11 }}>
                    <Text style={{ color: palette.text, fontSize: 14, fontWeight: '600' }} numberOfLines={1}>
                      {entry.track.title}
                    </Text>
                    <Text style={{ color: palette.textTertiary, fontSize: 11.5, marginTop: 4 }} numberOfLines={1}>
                      {entry.track.artist || '未知歌手'}
                    </Text>
                  </View>
                  <Ionicons name="chevron-forward" size={16} color={palette.textTertiary} />
                </Pressable>
              ))}
            </View>
          </>
        ) : null}

        {/* 我的歌单 */}
        <View style={styles.sectionHead}>
          <Text style={[styles.sectionTitle, { color: palette.text, marginTop: 0 }]}>
            创建的歌单{playlists.length ? `（${playlists.length}）` : ''}
          </Text>
          <Pressable onPress={() => router.push('/qq-playlists')} hitSlop={8}>
            <Ionicons name="chevron-forward" size={18} color={palette.textTertiary} />
          </Pressable>
        </View>

        {!account ? (
          <Pressable
            onPress={() => router.push('/qq-login')}
            style={({ pressed }) => [
              styles.card,
              styles.emptyRow,
              { backgroundColor: palette.card, borderColor: palette.border, opacity: pressed ? 0.75 : 1 },
            ]}>
            <Text style={{ color: palette.textSecondary, fontSize: 13 }}>登录后显示你的 QQ 音乐歌单</Text>
            <Text style={{ color: palette.accent, fontSize: 13, fontWeight: '700' }}>去登录</Text>
          </Pressable>
        ) : playlistLoading && !playlists.length ? (
          <View style={[styles.card, styles.emptyRow, { backgroundColor: palette.card, borderColor: palette.border }]}>
            <Text style={{ color: palette.textTertiary, fontSize: 13 }}>歌单加载中…</Text>
          </View>
        ) : playlists.length ? (
          <View style={[styles.card, { backgroundColor: palette.card, borderColor: palette.border }]}>
            {playlists.slice(0, 5).map((item, index) => (
              <Pressable
                key={item.id}
                onPress={() => router.push(`/qq-playlist/${item.id}?dirid=${item.dirid ?? 0}&mine=1`)}
                style={({ pressed }) => [
                  styles.playlistRow,
                  index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.border },
                  { opacity: pressed ? 0.65 : 1 },
                ]}>
                <Artwork uri={item.coverUrl} size={46} radius={8} />
                <View style={{ flex: 1, marginLeft: 11 }}>
                  <Text style={{ color: palette.text, fontSize: 14, fontWeight: '600' }} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={{ color: palette.textTertiary, fontSize: 11.5, marginTop: 4 }}>
                    {item.songCount} 首歌曲
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={16} color={palette.textTertiary} />
              </Pressable>
            ))}
          </View>
        ) : (
          <Pressable
            onPress={() => router.push('/qq-playlists')}
            style={({ pressed }) => [
              styles.card,
              styles.emptyRow,
              { backgroundColor: palette.card, borderColor: palette.border, opacity: pressed ? 0.75 : 1 },
            ]}>
            <Text style={{ color: palette.textTertiary, fontSize: 13 }}>暂无歌单</Text>
            <Text style={{ color: palette.accent, fontSize: 13, fontWeight: '700' }}>新建歌单</Text>
          </Pressable>
        )}

        <Text style={[styles.footer, { color: palette.textTertiary }]}>QQ 音乐曲库 · 网易云风格界面</Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  hero: { paddingHorizontal: 16, paddingBottom: 8 },
  heroTop: { height: 42, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  heroTitle: { color: '#FFFFFF', fontSize: 21, fontWeight: '800' },
  profileRow: { flexDirection: 'row', alignItems: 'center', marginTop: 12 },
  avatarRing: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: 2,
    borderColor: 'rgba(255,255,255,0.7)',
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  avatarFallback: { backgroundColor: 'rgba(255,255,255,0.18)' },
  nickname: { color: '#FFFFFF', fontSize: 20, fontWeight: '800' },
  vipChip: {
    alignSelf: 'flex-start',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(255,255,255,0.18)',
    paddingHorizontal: 8,
    height: 22,
    borderRadius: 11,
    marginTop: 6,
  },
  vipChipText: { color: '#FFE1B0', fontSize: 10.5, fontWeight: '700' },
  heroSub: { color: 'rgba(255,255,255,0.58)', fontSize: 11, marginTop: 6 },
  heroButton: {
    paddingHorizontal: 12,
    height: 30,
    borderRadius: 15,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'rgba(255,255,255,0.45)',
    justifyContent: 'center',
  },
  heroButtonText: { color: 'rgba(255,255,255,0.9)', fontSize: 12 },
  heroLogin: { paddingHorizontal: 16, height: 32, borderRadius: 16, justifyContent: 'center' },
  shortcutRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    marginTop: 20,
    paddingBottom: 8,
  },
  shortcut: { alignItems: 'center', gap: 6, width: 72 },
  shortcutLabel: { color: 'rgba(255,255,255,0.82)', fontSize: 11.5 },
  card: {
    marginHorizontal: 14,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  cardHead: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 14 },
  cardTitle: { fontSize: 15, fontWeight: '800' },
  cardSub: { fontSize: 11.5, marginTop: 5, lineHeight: 16 },
  claimButton: { height: 32, paddingHorizontal: 14, borderRadius: 16, justifyContent: 'center' },
  sectionTitle: { fontSize: 17, fontWeight: '800', marginHorizontal: 16, marginTop: 20, marginBottom: 10 },
  musicCardRow: { flexDirection: 'row', gap: 10, paddingHorizontal: 14 },
  musicCard: {
    flex: 1,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 8,
  },
  musicCardCover: {
    width: '100%',
    aspectRatio: 1,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
  musicCardGradient: { alignItems: 'center', justifyContent: 'center' },
  musicCardTitle: { fontSize: 12.5, fontWeight: '600', marginTop: 8 },
  musicCardSub: { fontSize: 10.5, marginTop: 3 },
  sectionHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingRight: 16,
  },
  playlistRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10 },
  emptyRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 14,
    paddingVertical: 16,
  },
  footer: { textAlign: 'center', fontSize: 11, marginTop: 24 },
});
