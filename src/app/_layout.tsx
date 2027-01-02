import '@/global.css';

import { DarkTheme, DefaultTheme, Stack, ThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { useEffect, useMemo } from 'react';
import { TamaguiProvider } from 'tamagui';

import { runAutoDailyVip } from '@/features/account/auto-vip';
import { QQVoiceSync } from '@/features/player/qq-voice-sync';
import { syncQQLikesFromQQ } from '@/features/qq/likes';
import { hydrateQQAccount } from '@/features/qq/qq-api';
import { hydrateSettings, useSettingsHydrated } from '@/features/settings/store';
import { ToastHost } from '@/components/ui/toast';
import { useEffectiveScheme, usePalette } from '@/hooks/use-palette';
import { tamaguiConfig } from '../../tamagui.config';

void SplashScreen.preventAutoHideAsync().catch(() => undefined);
void hydrateSettings();

export default function RootLayout() {
  const hydrated = useSettingsHydrated();
  const palette = usePalette();
  const isDark = useEffectiveScheme() === 'dark';

  const navTheme = useMemo(() => {
    const base = isDark ? DarkTheme : DefaultTheme;
    return {
      ...base,
      colors: {
        ...base.colors,
        primary: palette.accent,
        background: palette.background,
        card: palette.card,
        text: palette.text,
        border: 'transparent',
      },
    };
  }, [isDark, palette]);

  useEffect(() => {
    if (hydrated) {
      void SplashScreen.hideAsync().catch(() => undefined);
      // 每次冷启动自动签到领取当日 VIP（已领过则跳过）
      void runAutoDailyVip();
      // 已登录时后台同步 QQ 音乐「我喜欢的音乐」
      void hydrateQQAccount()
        .then((account) => (account ? syncQQLikesFromQQ() : undefined))
        .catch(() => undefined);
    }
  }, [hydrated]);

  if (!hydrated) {
    // 原生 splash 覆盖期间完成偏好读取,首帧即正确主题。
    return null;
  }

  return (
    <TamaguiProvider config={tamaguiConfig} defaultTheme={isDark ? 'dark' : 'light'}>
      <ThemeProvider value={navTheme}>
        <Stack screenOptions={{ headerShown: false }}>
          <Stack.Screen name="(tabs)" />
          <Stack.Screen
            name="player"
            options={{
              presentation: 'modal',
              animation: 'slide_from_bottom',
              gestureEnabled: true,
              gestureDirection: 'vertical',
            }}
          />
          <Stack.Screen
            name="playlist/[id]"
            options={{
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="rank/[id]"
            options={{
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="album/[id]"
            options={{
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="search"
            options={{
              animation: 'fade_from_bottom',
              animationDuration: 220,
            }}
          />
          <Stack.Screen
            name="recognize"
            options={{
              animation: 'fade_from_bottom',
              animationDuration: 220,
            }}
          />
          <Stack.Screen
            name="cloud"
            options={{
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="qq-search"
            options={{
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="qq-discover"
            options={{
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="qq-history"
            options={{
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="qq-artist/[id]"
            options={{
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="qq-album/[id]"
            options={{
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="qq-daily"
            options={{
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="qq-likes"
            options={{
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="qq-playlists"
            options={{
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="qq-playlist/[id]"
            options={{
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="toplist/[id]"
            options={{
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="qq-login"
            options={{
              presentation: 'modal',
              animation: 'slide_from_bottom',
            }}
          />
          <Stack.Screen
            name="login"
            options={{
              presentation: 'modal',
              animation: 'slide_from_bottom',
            }}
          />
          <Stack.Screen
            name="settings"
            options={{
              animation: 'slide_from_right',
            }}
          />
          <Stack.Screen
            name="voice"
            options={{
              animation: 'none',
            }}
          />
          <Stack.Screen
            name="web"
            options={{
              animation: 'slide_from_right',
            }}
          />
        </Stack>
        <QQVoiceSync />
        <ToastHost />
        <StatusBar style={isDark ? 'light' : 'dark'} />
      </ThemeProvider>
    </TamaguiProvider>
  );
}
