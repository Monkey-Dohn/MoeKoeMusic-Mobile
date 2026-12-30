import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { Tabs } from 'expo-router';
import { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MiniPlayer } from '@/components/ui/mini-player';
import { TabBarHeight, TabBarSideMargin } from '@/constants/layout';
import { useIsDark, usePalette } from '@/hooks/use-palette';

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

function TabBarButton({
  style,
  onPress,
  onLongPress,
  children,
  accessibilityState,
  testID,
}: any) {
  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={accessibilityState}
      testID={testID}
      onPress={onPress}
      onLongPress={onLongPress}
      android_ripple={{ color: 'transparent' }}
      style={({ pressed }) => [StyleSheet.flatten(style), { opacity: pressed ? 0.55 : 1 }]}>
      {children}
    </Pressable>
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
          tabBarShowLabel: true,
          tabBarActiveTintColor: palette.accent,
          tabBarInactiveTintColor: palette.textTertiary,
          tabBarLabelStyle: { fontSize: 10, lineHeight: 13, fontWeight: '600', marginTop: 1 },
          tabBarIconStyle: { marginTop: 3 },
          tabBarHideOnKeyboard: true,
          tabBarButton: (props) => <TabBarButton {...props} />,
          tabBarBackground: () => <GlassTabBarBackground />,
          tabBarStyle: {
            position: 'absolute',
            left: TabBarSideMargin,
            right: TabBarSideMargin,
            bottom: tabBarBottom,
            height: TabBarHeight,
            borderRadius: 29,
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
            paddingTop: 0,
            paddingBottom: 0,
          },
        }}>
        <Tabs.Screen
          name="index"
          options={{
            title: '首页',
            tabBarIcon: ({ focused, color }) => (
              <Ionicons name={focused ? 'home' : 'home-outline'} size={22} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="discover"
          options={{
            title: '发现',
            tabBarIcon: ({ focused, color }) => (
              <Ionicons name={focused ? 'compass' : 'compass-outline'} size={22} color={color} />
            ),
          }}
        />
        <Tabs.Screen
          name="me"
          options={{
            title: '我的',
            tabBarIcon: ({ focused, color }) => (
              <Ionicons name={focused ? 'person' : 'person-outline'} size={22} color={color} />
            ),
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
    borderRadius: 29,
    overflow: 'hidden',
  },
});
