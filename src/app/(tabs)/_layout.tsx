import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Tabs } from 'expo-router';
import { useEffect, useState } from 'react';
import { Keyboard, Platform, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Text, YStack } from 'tamagui';

import { MiniPlayer } from '@/components/ui/mini-player';
import { TabBarHeight, TabBarSideMargin } from '@/constants/layout';
import { useIsDark, usePalette } from '@/hooks/use-palette';

type TabGlyph = 'home' | 'compass' | 'person';

function hexWithAlpha(hex: string, alpha: number): string {
  const normalized = hex.replace('#', '');
  if (normalized.length !== 6) {
    return hex;
  }
  const r = parseInt(normalized.slice(0, 2), 16);
  const g = parseInt(normalized.slice(2, 4), 16);
  const b = parseInt(normalized.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

function GlassTabBarBackground() {
  const palette = usePalette();
  const isDark = useIsDark();
  const tint = isDark ? 'rgba(20, 24, 38, 0.60)' : 'rgba(255, 255, 255, 0.52)';
  const gradient = isDark
    ? (['rgba(116, 136, 178, 0.34)', 'rgba(24, 28, 44, 0.66)', 'rgba(40, 56, 90, 0.48)'] as const)
    : (['rgba(255, 255, 255, 0.88)', 'rgba(224, 242, 255, 0.50)', 'rgba(255, 255, 255, 0.74)'] as const);
  const glossTop = isDark ? 'rgba(255, 255, 255, 0.18)' : 'rgba(255, 255, 255, 0.70)';
  const glossMid = isDark ? 'rgba(255, 255, 255, 0.03)' : 'rgba(255, 255, 255, 0.14)';

  return (
    <View style={[StyleSheet.absoluteFill, styles.glassBackdrop, { backgroundColor: tint }]}>
      <LinearGradient
        colors={gradient}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        style={StyleSheet.absoluteFill}
      />
      <LinearGradient
        pointerEvents="none"
        colors={[hexWithAlpha(palette.accent, isDark ? 0.30 : 0.20), hexWithAlpha(palette.accent, 0)]}
        start={{ x: 0.5, y: 0 }}
        end={{ x: 0.5, y: 1 }}
        style={[styles.accentGlow, { right: -30 }]}
      />
      <LinearGradient
        pointerEvents="none"
        colors={[hexWithAlpha(palette.gradientStart, isDark ? 0.16 : 0.12), hexWithAlpha(palette.gradientStart, 0)]}
        start={{ x: 0.5, y: 1 }}
        end={{ x: 0.5, y: 0 }}
        style={[styles.accentGlow, { left: -36, width: 120 }]}
      />
      <LinearGradient
        pointerEvents="none"
        colors={[glossTop, glossMid, 'rgba(255, 255, 255, 0)']}
        locations={[0, 0.5, 1]}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, height: TabBarHeight * 0.55 }}
      />
      <View
        pointerEvents="none"
        style={{
          position: 'absolute',
          left: 22,
          right: 22,
          top: 1,
          height: 1,
          backgroundColor: isDark ? 'rgba(255, 255, 255, 0.26)' : 'rgba(255, 255, 255, 0.92)',
        }}
      />
    </View>
  );
}

function TabItem({
  focused,
  glyph,
  label,
}: {
  focused: boolean;
  glyph: TabGlyph;
  label: string;
}) {
  const palette = usePalette();
  const tint = focused ? palette.accent : palette.textTertiary;

  return (
    <YStack alignItems="center" justifyContent="center" gap={3} minWidth={58} paddingTop={4}>
      <Ionicons
        name={focused ? glyph : (`${glyph}-outline` as const)}
        size={focused ? 24 : 22}
        color={tint}
      />
      <Text color={tint} fontSize={10.5} fontWeight={focused ? '700' : '600'}>
        {label}
      </Text>
    </YStack>
  );
}

export default function TabsLayout() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [keyboardVisible, setKeyboardVisible] = useState(false);

  useEffect(() => {
    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';
    const showSubscription = Keyboard.addListener(showEvent, () => setKeyboardVisible(true));
    const hideSubscription = Keyboard.addListener(hideEvent, () => setKeyboardVisible(false));

    return () => {
      showSubscription.remove();
      hideSubscription.remove();
    };
  }, []);

  const tabBarBottom = Math.max(insets.bottom, 8) + 4;
  const dockWidth = Math.min(width - TabBarSideMargin * 2, 680);

  return (
    <View style={styles.root}>
      <Tabs
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: palette.background },
          tabBarShowLabel: false,
          tabBarHideOnKeyboard: true,
          tabBarBackground: () => <GlassTabBarBackground />,
          tabBarStyle: {
            position: 'absolute',
            left: TabBarSideMargin,
            right: TabBarSideMargin,
            bottom: tabBarBottom,
            height: TabBarHeight,
            borderRadius: 26,
            overflow: 'hidden',
            borderTopWidth: 0,
            borderWidth: 1,
            borderColor: palette.border,
            backgroundColor: 'transparent',
            shadowColor: palette.dockShadow,
            shadowOffset: { width: 0, height: 10 },
            shadowOpacity: 0,
            shadowRadius: 0,
            elevation: 0,
            paddingTop: 4,
            paddingBottom: 4,
          },
        }}>
        <Tabs.Screen
          name="index"
          options={{
            title: '首页',
            tabBarIcon: ({ focused }) => <TabItem focused={focused} glyph="home" label="首页" />,
          }}
        />
        <Tabs.Screen
          name="discover"
          options={{
            title: '发现',
            tabBarIcon: ({ focused }) => <TabItem focused={focused} glyph="compass" label="发现" />,
          }}
        />
        <Tabs.Screen
          name="me"
          options={{
            title: '我的',
            tabBarIcon: ({ focused }) => <TabItem focused={focused} glyph="person" label="我的" />,
          }}
        />
      </Tabs>

      {keyboardVisible ? null : (
        <View
          pointerEvents="box-none"
          style={[
            styles.dock,
            {
              bottom: tabBarBottom + TabBarHeight + 14,
              width: dockWidth,
              marginLeft: (width - dockWidth) / 2,
            },
          ]}>
          <MiniPlayer />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  dock: {
    position: 'absolute',
    left: 0,
  },
  glassBackdrop: {
    borderRadius: 26,
    overflow: 'hidden',
  },
  accentGlow: {
    position: 'absolute',
    width: 150,
    height: 110,
    borderRadius: 60,
    top: -60,
  },
});
