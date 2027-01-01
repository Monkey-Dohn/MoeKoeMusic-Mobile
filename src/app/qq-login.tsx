import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { WebView } from 'react-native-webview';

import { showToast } from '@/components/ui/toast';
import { syncQQLikesFromQQ } from '@/features/qq/likes';
import { claimQQSignIn, saveQQAccountFromCookie } from '@/features/qq/qq-api';
import { usePalette } from '@/hooks/use-palette';

import QQCookie from '../../modules/qq-cookie';

const COOKIE_URLS = [
  'https://y.qq.com',
  'https://c.y.qq.com',
  'https://u.y.qq.com',
  'https://i.y.qq.com',
  'https://c6.y.qq.com',
  'https://qzone.qq.com',
];

export default function QQLoginScreen() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const webRef = useRef<WebView>(null);
  const [reading, setReading] = useState(false);
  const [pageLoading, setPageLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [reloadKey, setReloadKey] = useState(0);

  const readLogin = async () => {
    if (reading) return;
    setReading(true);
    try {
      const parts = await Promise.all(
        COOKIE_URLS.map((url) =>
          QQCookie.getCookie(url).catch(() => '')
        )
      );
      const seen = new Set<string>();
      const cookies: string[] = [];
      for (const part of parts) {
        if (!part) continue;
        for (const pair of part.split(';')) {
          const item = pair.trim();
          if (!item) continue;
          const key = item.split('=')[0]?.trim();
          if (!key || seen.has(key)) continue;
          seen.add(key);
          cookies.push(item);
        }
      }
      const merged = cookies.join('; ');
      if (!/qm_keyst|qqmusic_key|musickey/.test(merged)) {
        showToast('还没检测到登录状态，请先在页面里完成 QQ 登录');
        return;
      }
      const account = await saveQQAccountFromCookie(merged);
      void syncQQLikesFromQQ().catch(() => undefined);
      let signTip = '';
      try {
        const sign = await claimQQSignIn();
        if (sign.success) signTip = '，今日畅听卡已领取';
        else if (sign.alreadyDone) signTip = '，今日畅听卡已领取';
      } catch {
        // 领取失败不阻塞登录，可在「我的」页手动领取
      }
      showToast(`登录成功：${account.nickname || 'QQ 音乐用户'}${signTip}`);
      router.back();
    } catch (error) {
      showToast(error instanceof Error && error.message ? error.message : '读取登录信息失败，请重试');
    } finally {
      setReading(false);
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: palette.background, paddingTop: insets.top }]}>
      <View style={[styles.topBar, { borderBottomColor: palette.border }]}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={styles.topIcon}>
          <Ionicons name="close" size={24} color={palette.text} />
        </Pressable>
        <Text style={[styles.title, { color: palette.text }]}>登录 QQ 音乐</Text>
        <Pressable
          onPress={() => {
            setFailed(false);
            setPageLoading(true);
            setReloadKey((value) => value + 1);
          }}
          hitSlop={10}
          style={styles.topIcon}>
          <Ionicons name="refresh" size={21} color={palette.textSecondary} />
        </Pressable>
      </View>

      <View style={styles.webWrap}>
        <WebView
          key={reloadKey}
          ref={webRef}
          source={{ uri: 'https://y.qq.com/' }}
          sharedCookiesEnabled
          thirdPartyCookiesEnabled
          domStorageEnabled
          javaScriptEnabled
          userAgent="Mozilla/5.0 (Linux; Android 13; Pixel 7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Mobile Safari/537.36"
          onLoadStart={() => {
            setPageLoading(true);
            setFailed(false);
          }}
          onLoadEnd={() => setPageLoading(false)}
          onError={() => {
            setPageLoading(false);
            setFailed(true);
          }}
          style={{ flex: 1, backgroundColor: palette.background }}
        />
        {pageLoading ? (
          <View style={[styles.loadingMask, { backgroundColor: palette.background }]}>
            <ActivityIndicator color={palette.accent} />
            <Text style={[styles.loadingText, { color: palette.textTertiary }]}>正在打开 QQ 音乐…</Text>
          </View>
        ) : null}
        {failed ? (
          <View style={[styles.loadingMask, { backgroundColor: palette.background }]}>
            <Ionicons name="cloud-offline-outline" size={38} color={palette.textTertiary} />
            <Text style={[styles.loadingText, { color: palette.textSecondary }]}>页面加载失败</Text>
            <Pressable
              onPress={() => {
                setFailed(false);
                setPageLoading(true);
                setReloadKey((value) => value + 1);
              }}
              style={[styles.retryButton, { backgroundColor: palette.accent }]}>
              <Text style={styles.retryText}>重新加载</Text>
            </Pressable>
          </View>
        ) : null}
      </View>

      <View
        style={[
          styles.bottomBar,
          { backgroundColor: palette.card, borderTopColor: palette.border, paddingBottom: Math.max(insets.bottom, 12) },
        ]}>
        <Text style={[styles.hint, { color: palette.textTertiary }]}>
          在页面中登录你的 QQ 音乐账号，完成后点击右侧按钮读取登录状态
        </Text>
        <Pressable
          onPress={() => void readLogin()}
          disabled={reading}
          style={({ pressed }) => [
            styles.confirmButton,
            { backgroundColor: palette.accent, opacity: pressed || reading ? 0.75 : 1 },
          ]}>
          {reading ? (
            <ActivityIndicator size="small" color="#FFFFFF" />
          ) : (
            <Text style={styles.confirmText}>已完成登录</Text>
          )}
        </Pressable>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  topIcon: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  title: { fontSize: 16, fontWeight: '700' },
  webWrap: { flex: 1 },
  loadingMask: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
  },
  loadingText: { fontSize: 13 },
  retryButton: { marginTop: 6, paddingHorizontal: 20, height: 36, borderRadius: 18, justifyContent: 'center' },
  retryText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  bottomBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  hint: { flex: 1, fontSize: 11, lineHeight: 16 },
  confirmButton: {
    height: 40,
    paddingHorizontal: 18,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: 102,
  },
  confirmText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
});
