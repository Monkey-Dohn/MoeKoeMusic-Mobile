import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Artwork } from '@/components/ui/artwork';
import { showToast } from '@/components/ui/toast';
import { resetQQLikesLocal } from '@/features/qq/likes';
import {
  claimQQSignIn,
  fetchQQSignInInfo,
  getQQAccount,
  hydrateQQAccount,
  logoutQQ,
  refreshQQProfile,
  type QQAccount,
} from '@/features/qq/qq-api';
import { usePalette } from '@/hooks/use-palette';

type SideMenuProps = {
  visible: boolean;
  onClose: () => void;
};

const MENU_ITEMS: {
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  route: string;
}[] = [
  { label: '我的喜欢', icon: 'heart-outline', route: '/qq-likes' },
  { label: '我的歌单', icon: 'albums-outline', route: '/qq-playlists' },
  { label: '最近播放', icon: 'time-outline', route: '/qq-history' },
  { label: '每日推荐', icon: 'calendar-outline', route: '/qq-daily' },
  { label: '听歌识曲', icon: 'mic-outline', route: '/recognize' },
  { label: '外观设置', icon: 'color-palette-outline', route: '/settings' },
];

export function SideMenu({ visible, onClose }: SideMenuProps) {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const [account, setAccount] = useState<QQAccount | null>(getQQAccount());
  const [signedToday, setSignedToday] = useState(false);
  const [signing, setSigning] = useState(false);

  const refresh = useCallback(async () => {
    const acct = await hydrateQQAccount();
    setAccount(acct);
    if (!acct) {
      setSignedToday(false);
      return;
    }
    try {
      const info = await fetchQQSignInInfo();
      setSignedToday(info.signedToday);
    } catch {
      // 网络异常时保留当前显示
    }
    void refreshQQProfile().catch(() => undefined);
  }, []);

  useEffect(() => {
    if (visible) {
      void refresh();
    }
  }, [visible, refresh]);

  const onClaim = useCallback(async () => {
    if (!account) {
      onClose();
      router.push('/qq-login');
      return;
    }
    if (signing || signedToday) return;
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
  }, [account, onClose, signedToday, signing]);

  const go = (route: string) => {
    onClose();
    router.push(route as never);
  };

  const onLogout = () => {
    onClose();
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
            showToast('已退出登录');
          });
        },
      },
    ]);
  };

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose}>
      <View style={styles.overlay}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <View
          style={[
            styles.panel,
            {
              backgroundColor: palette.card,
              paddingTop: insets.top + 12,
              paddingBottom: insets.bottom + 12,
            },
          ]}>
          <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={styles.content}>
            <Pressable
              onPress={() => {
                if (!account) {
                  onClose();
                  router.push('/qq-login');
                }
              }}
              style={({ pressed }) => [styles.profile, { opacity: pressed ? 0.75 : 1 }]}>
              {account?.avatar ? (
                <Artwork uri={account.avatar} size={44} circle />
              ) : (
                <View style={[styles.avatarFallback, { backgroundColor: palette.cardAlt }]}>
                  <Ionicons name="person" size={22} color={palette.textSecondary} />
                </View>
              )}
              <Text style={[styles.nickname, { color: palette.text }]} numberOfLines={1}>
                {account ? account.nickname || 'QQ 音乐用户' : '点击登录 QQ 音乐'}
              </Text>
              <Ionicons name="chevron-forward" size={17} color={palette.textTertiary} />
            </Pressable>

            <Pressable
              onPress={() => void onClaim()}
              disabled={signing || signedToday}
              style={({ pressed }) => [styles.vipCard, { opacity: pressed ? 0.9 : 1 }]}>
              <LinearGradient
                colors={['#254C3A', '#183327']}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.vipGradient}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.vipTitle}>每日领会员</Text>
                  <Text style={styles.vipSub} numberOfLines={1}>
                    {signedToday ? '今日畅听卡已到账，会员曲库免费听' : '每天可领 1 天会员，免费听会员曲库'}
                  </Text>
                  <Text style={styles.vipHint} numberOfLines={1}>
                    签到即领 · QQ 音乐曲库
                  </Text>
                </View>
                <View style={styles.vipButton}>
                  <Text style={styles.vipButtonText}>
                    {!account ? '去登录' : signing ? '领取中…' : signedToday ? '今日已领' : '立即领取'}
                  </Text>
                </View>
              </LinearGradient>
            </Pressable>

            <View style={styles.menuList}>
              {MENU_ITEMS.map((item) => (
                <Pressable
                  key={item.label}
                  onPress={() => go(item.route)}
                  style={({ pressed }) => [
                    styles.menuRow,
                    { opacity: pressed ? 0.6 : 1 },
                  ]}>
                  <Ionicons name={item.icon} size={22} color={palette.text} />
                  <Text style={[styles.menuText, { color: palette.text }]}>{item.label}</Text>
                </Pressable>
              ))}
              <Pressable
                onPress={account ? onLogout : () => go('/qq-login')}
                style={({ pressed }) => [styles.menuRow, { opacity: pressed ? 0.6 : 1 }]}>
                <Ionicons
                  name={account ? 'log-out-outline' : 'log-in-outline'}
                  size={22}
                  color={account ? palette.danger : palette.text}
                />
                <Text
                  style={[
                    styles.menuText,
                    { color: account ? palette.danger : palette.text },
                  ]}>
                  {account ? '退出登录' : '登录 QQ 音乐'}
                </Text>
              </Pressable>
            </View>
          </ScrollView>

          <View style={styles.bottomRow}>
            <Pressable
              onPress={account ? onLogout : () => go('/qq-login')}
              style={({ pressed }) => [
                styles.bottomButton,
                { backgroundColor: palette.cardAlt, opacity: pressed ? 0.7 : 1 },
              ]}>
              <Ionicons name="swap-horizontal-outline" size={18} color={palette.text} />
              <Text style={[styles.bottomButtonText, { color: palette.text }]}>
                {account ? '切换账号' : '登录'}
              </Text>
            </Pressable>
            <Pressable
              onPress={() => go('/settings')}
              style={({ pressed }) => [
                styles.bottomButton,
                { backgroundColor: palette.cardAlt, opacity: pressed ? 0.7 : 1 },
              ]}>
              <Ionicons name="settings-outline" size={18} color={palette.text} />
              <Text style={[styles.bottomButtonText, { color: palette.text }]}>设置</Text>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    flexDirection: 'row',
    backgroundColor: 'rgba(0,0,0,0.58)',
  },
  panel: {
    width: '84%',
    maxWidth: 380,
    height: '100%',
    borderTopRightRadius: 22,
    borderBottomRightRadius: 22,
    overflow: 'hidden',
  },
  content: {
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  profile: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 6,
    paddingBottom: 16,
  },
  avatarFallback: {
    width: 44,
    height: 44,
    borderRadius: 22,
    alignItems: 'center',
    justifyContent: 'center',
  },
  nickname: {
    flex: 1,
    fontSize: 17,
    fontWeight: '700',
  },
  vipCard: {
    borderRadius: 14,
    overflow: 'hidden',
    marginBottom: 14,
  },
  vipGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingHorizontal: 14,
    paddingVertical: 14,
    borderRadius: 14,
  },
  vipTitle: {
    color: '#FFFFFF',
    fontSize: 16,
    fontWeight: '800',
  },
  vipSub: {
    color: 'rgba(255,255,255,0.78)',
    fontSize: 11.5,
    marginTop: 5,
  },
  vipHint: {
    color: 'rgba(255,255,255,0.5)',
    fontSize: 10.5,
    marginTop: 5,
  },
  vipButton: {
    height: 32,
    paddingHorizontal: 12,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    justifyContent: 'center',
  },
  vipButtonText: {
    color: '#1B3A2A',
    fontSize: 11.5,
    fontWeight: '800',
  },
  menuList: {
    paddingTop: 2,
  },
  menuRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
    paddingVertical: 15,
    paddingHorizontal: 2,
  },
  menuText: {
    fontSize: 15,
    fontWeight: '500',
  },
  bottomRow: {
    flexDirection: 'row',
    gap: 10,
    paddingHorizontal: 16,
    paddingTop: 6,
  },
  bottomButton: {
    flex: 1,
    height: 46,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  bottomButtonText: {
    fontSize: 13,
    fontWeight: '600',
  },
});
