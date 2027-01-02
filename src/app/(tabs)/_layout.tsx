import { Tabs } from 'expo-router';
import { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, Text, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MiniPlayer } from '@/components/ui/mini-player';
import { usePlayer } from '@/features/player/store';
import { recordHistory } from '@/features/qq/history';
import { usePalette } from '@/hooks/use-palette';

const TAB_BAR_CONTENT_HEIGHT = 52;
const VISIBLE_TABS = [
  { name: 'index', title: '首页' },
  { name: 'search', title: '搜索' },
  { name: 'notes', title: '笔记' },
  { name: 'me', title: '我的' },
] as const;

function NeteaseTabBar({ state, navigation }: any) {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const bottomInset = Math.max(insets.bottom, 4);
  const activeRouteName = state.routes[state.index]?.name;

  return (
    <View
      style={[
        styles.tabBar,
        {
          backgroundColor: palette.barSurface,
          paddingBottom: bottomInset,
        },
      ]}>
      {VISIBLE_TABS.map((tab) => {
        const active = activeRouteName === tab.name;
        return (
          <Pressable
            key={tab.name}
            accessibilityRole="tab"
            accessibilityState={{ selected: active }}
            onPress={() => {
              const route = state.routes.find((item: any) => item.name === tab.name);
              if (!route) return;
              const event = navigation.emit({
                type: 'tabPress',
                target: route.key,
                canPreventDefault: true,
              });
              if (!active && !event.defaultPrevented) {
                navigation.navigate(route.name);
              }
            }}
            style={({ pressed }) => [styles.tabItem, { opacity: pressed ? 0.6 : 1 }]}>
            <Text
              style={[
                styles.tabLabel,
                {
                  color: active ? palette.text : palette.textTertiary,
                  fontWeight: active ? '800' : '500',
                },
              ]}>
              {tab.title}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}

export default function TabsLayout() {
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [keyboardVisible, setKeyboardVisible] = useState(false);
  const { track: currentTrack } = usePlayer();

  useEffect(() => {
    if (currentTrack) recordHistory(currentTrack);
  }, [currentTrack]);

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

  const bottomInset = Math.max(insets.bottom, 4);
  const tabBarHeight = TAB_BAR_CONTENT_HEIGHT + bottomInset;
  const dockWidth = Math.min(width - 24, 720);

  return (
    <View style={styles.root}>
      <Tabs
        tabBar={(props) => <NeteaseTabBar {...props} />}
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: 'transparent' },
        }}>
        {VISIBLE_TABS.map((tab) => (
          <Tabs.Screen key={tab.name} name={tab.name} options={{ title: tab.title }} />
        ))}
        <Tabs.Screen name="feed" options={{ href: null }} />
        <Tabs.Screen name="radio" options={{ href: null }} />
      </Tabs>

      {keyboardVisible ? null : (
        <View
          pointerEvents="box-none"
          style={[
            styles.dock,
            {
              bottom: tabBarHeight + 4,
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
  tabBar: {
    flexDirection: 'row',
    alignItems: 'stretch',
  },
  tabItem: {
    flex: 1,
    height: TAB_BAR_CONTENT_HEIGHT,
    alignItems: 'center',
    justifyContent: 'center',
  },
  tabLabel: {
    fontSize: 16,
    letterSpacing: 0.2,
  },
  dock: {
    position: 'absolute',
    left: 0,
  },
});
