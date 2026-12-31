import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Artwork } from '@/components/ui/artwork';
import { showToast } from '@/components/ui/toast';
import {
  claimQQSignIn,
  fetchQQSignInInfo,
  getCachedSignIn,
  getQQAccount,
  hydrateQQAccount,
  logoutQQ,
  refreshQQProfile,
  type QQAccount,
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
  const [account, setAccount] = useState<QQAccount | null>(getQQAccount());
  const [signedToday, setSignedToday] = useState(false);
  const [qualified, setQualified] = useState(true);
  const [expireTime, setExpireTime] = useState(0);
  const [signing, setSigning] = useState(false);
  const [signChecked, setSignChecked] = useState(false);

  const refresh = useCallback(async () => {
    const acct = await hydrateQQAccount();
    setAccount(acct);
    if (!acct) {
      setSignedToday(false);
      setExpireTime(0);
      setSignChecked(true);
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
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const onSignIn = async () => {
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
      if (/登录/.test(message)) {
        showToast('登录已失效，请重新登录');
      } else {
        showToast('领取失败，请稍后重试');
      }
    } finally {
      setSigning(false);
    }
  };

  const onLogout = () => {
    Alert.alert('退出登录', '退出后每日推荐和畅听卡将不可用，确定退出当前 QQ 音乐账号？', [
      { text: '取消', style: 'cancel' },
      {
        text: '退出登录',
        style: 'destructive',
        onPress: () => {
          void logoutQQ().then(() => {
            setAccount(null);
            setSignedToday(false);
            setExpireTime(0);
            showToast('已退出登录');
          });
        },
      },
    ]);
  };

  const onAbout = () => {
    Alert.alert(
      'QQ音乐简洁版',
      '自用精简客户端：无开屏广告，接入 QQ 音乐曲库与每日签到畅听卡。\n\n登录、歌单与会员权益跟随 QQ 音乐账号。',
      [{ text: '知道了' }]
    );
  };

  const expireLabel = signedToday && expireTime ? formatExpire(expireTime) : '';

  return (
    <View style={[styles.root, { backgroundColor: palette.background, paddingTop: insets.top }]}>
      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 172 }}>
        <Text style={[styles.pageTitle, { color: palette.text }]}>我的</Text>

        <View style={styles.profileRow}>
          {account?.avatar ? (
            <Artwork uri={account.avatar} size={68} radius={34} />
          ) : (
            <View style={[styles.avatarFallback, { backgroundColor: palette.accentSoft }]}>
              <Ionicons name="person" size={32} color={palette.accent} />
            </View>
          )}
          <View style={{ flex: 1, marginLeft: 14 }}>
            {account ? (
              <>
                <Text style={[styles.nickname, { color: palette.text }]} numberOfLines={1}>
                  {account.nickname || 'QQ 音乐用户'}
                </Text>
                <Text style={[styles.uid, { color: palette.textTertiary }]}>
                  {account.musicid ? `音乐 ID：${account.musicid}` : '已登录 QQ 音乐'}
                </Text>
              </>
            ) : (
              <>
                <Text style={[styles.nickname, { color: palette.text }]}>未登录</Text>
                <Text style={[styles.uid, { color: palette.textTertiary }]}>登录后同步账号与每日推荐</Text>
              </>
            )}
          </View>
          {account ? (
            <Pressable
              onPress={onLogout}
              style={({ pressed }) => [
                styles.smallButton,
                { borderColor: palette.border, opacity: pressed ? 0.6 : 1 },
              ]}>
              <Text style={{ color: palette.textSecondary, fontSize: 12 }}>退出</Text>
            </Pressable>
          ) : (
            <Pressable
              onPress={() => router.push('/qq-login')}
              style={({ pressed }) => [
                styles.loginButton,
                { backgroundColor: palette.accent, opacity: pressed ? 0.8 : 1 },
              ]}>
              <Text style={styles.loginButtonText}>登录</Text>
            </Pressable>
          )}
        </View>

        <View style={[styles.vipCard, { backgroundColor: palette.accent }]}>
          <View style={styles.vipTop}>
            <View style={{ flex: 1 }}>
              <Text style={styles.vipLabel}>每日畅听卡</Text>
              <Text style={styles.vipTitle}>
                {account ? (signedToday ? '今日权益已领取' : '今天可领 1 天会员') : '登录后每天领 1 天'}
              </Text>
              <Text style={styles.vipSub}>
                {expireLabel ||
                  (account
                    ? '领取后当天免费听会员曲库，次日可再次领取'
                    : '免费听会员歌曲，无广告打扰')}
              </Text>
            </View>
            <Ionicons name="musical-notes" size={34} color="rgba(255,255,255,0.9)" />
          </View>
          <Pressable
            onPress={() => void onSignIn()}
            disabled={signing || (Boolean(account) && signedToday)}
            style={({ pressed }) => [
              styles.signButton,
              {
                backgroundColor: signedToday ? 'rgba(255,255,255,0.22)' : '#FFFFFF',
                opacity: pressed ? 0.75 : 1,
              },
            ]}>
            <Text
              style={[
                styles.signButtonText,
                { color: signedToday ? '#FFFFFF' : palette.accent },
              ]}>
              {!account
                ? '去登录'
                : signing
                  ? '领取中…'
                  : signedToday
                    ? '今日已领取'
                    : signChecked && !qualified
                      ? '今日暂不可领'
                      : '立即领取'}
            </Text>
          </Pressable>
        </View>

        <View style={[styles.menu, { backgroundColor: palette.card, borderColor: palette.border }]}>
          <Pressable
            onPress={() => router.push('/(tabs)')}
            style={({ pressed }) => [styles.menuRow, { opacity: pressed ? 0.6 : 1 }]}>
            <View style={[styles.menuIcon, { backgroundColor: palette.accentSoft }]}>
              <Ionicons name="sparkles-outline" size={18} color={palette.accent} />
            </View>
            <Text style={[styles.menuText, { color: palette.text }]}>每日推荐</Text>
            <Ionicons name="chevron-forward" size={17} color={palette.textTertiary} />
          </Pressable>
          <View style={[styles.divider, { backgroundColor: palette.border }]} />
          <Pressable
            onPress={() => router.push('/(tabs)/discover')}
            style={({ pressed }) => [styles.menuRow, { opacity: pressed ? 0.6 : 1 }]}>
            <View style={[styles.menuIcon, { backgroundColor: palette.accentSoft }]}>
              <Ionicons name="search-outline" size={18} color={palette.accent} />
            </View>
            <Text style={[styles.menuText, { color: palette.text }]}>搜索歌曲</Text>
            <Ionicons name="chevron-forward" size={17} color={palette.textTertiary} />
          </Pressable>
          <View style={[styles.divider, { backgroundColor: palette.border }]} />
          <Pressable
            onPress={onAbout}
            style={({ pressed }) => [styles.menuRow, { opacity: pressed ? 0.6 : 1 }]}>
            <View style={[styles.menuIcon, { backgroundColor: palette.accentSoft }]}>
              <Ionicons name="information-circle-outline" size={18} color={palette.accent} />
            </View>
            <Text style={[styles.menuText, { color: palette.text }]}>关于简洁版</Text>
            <Ionicons name="chevron-forward" size={17} color={palette.textTertiary} />
          </Pressable>
        </View>

        <Text style={[styles.footer, { color: palette.textTertiary }]}>
          QQ音乐简洁版 · 自用
        </Text>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  pageTitle: { fontSize: 22, fontWeight: '800', paddingHorizontal: 18, paddingTop: 10 },
  profileRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 18, paddingTop: 18, paddingBottom: 6 },
  avatarFallback: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center' },
  nickname: { fontSize: 19, fontWeight: '800' },
  uid: { fontSize: 12, marginTop: 5 },
  smallButton: {
    height: 30,
    paddingHorizontal: 14,
    borderRadius: 15,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  loginButton: { height: 34, paddingHorizontal: 22, borderRadius: 17, justifyContent: 'center' },
  loginButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  vipCard: {
    marginHorizontal: 16,
    marginTop: 16,
    borderRadius: 20,
    padding: 18,
  },
  vipTop: { flexDirection: 'row', alignItems: 'center', gap: 12 },
  vipLabel: { color: 'rgba(255,255,255,0.85)', fontSize: 12, fontWeight: '600' },
  vipTitle: { color: '#FFFFFF', fontSize: 20, fontWeight: '800', marginTop: 4 },
  vipSub: { color: 'rgba(255,255,255,0.82)', fontSize: 12, marginTop: 6, lineHeight: 17 },
  signButton: {
    marginTop: 16,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  signButtonText: { fontSize: 14, fontWeight: '800' },
  menu: {
    marginHorizontal: 16,
    marginTop: 18,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  menuRow: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 14, height: 54 },
  menuIcon: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  menuText: { flex: 1, fontSize: 15, fontWeight: '600', marginLeft: 12 },
  divider: { height: StyleSheet.hairlineWidth, marginLeft: 58 },
  footer: { textAlign: 'center', fontSize: 11, marginTop: 22 },
});
