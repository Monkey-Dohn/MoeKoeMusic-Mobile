import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MiniPlayer } from '@/components/ui/mini-player';
import { usePlayer } from '@/features/player/store';
import { recordHistory } from '@/features/qq/history';
import { usePalette } from '@/hooks/use-palette';

const TAB_BAR_CONTENT_HEIGHT = 55;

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

  const bottomInset = Math.max(insets.bottom, 6);
  const tabBarHeight = TAB_BAR_CONTENT_HEIGHT + bottomInset;
  const dockWidth = Math.min(width - 16, 720);

  const tabs = [
    { name: 'index', title: '推荐', active: 'home' as const, inactive: 'home-outline' as const },
    { name: 'discover', title: '发现', active: 'planet' as const, inactive: 'planet-outline' as const },
    { name: 'radio', title: '漫游', active: 'radio' as const, inactive: 'radio-outline' as const },
    { name: 'feed', title: '动态', active: 'chatbubbles' as const, inactive: 'chatbubbles-outline' as const },
    { name: 'me', title: '我的', active: 'person' as const, inactive: 'person-outline' as const },
  ];

  return (
    <View style={styles.root}>
      <Tabs
        screenOptions={{
          headerShown: false,
          sceneStyle: { backgroundColor: palette.background },
          tabBarShowLabel: true,
          tabBarActiveTintColor: palette.accent,
          tabBarInactiveTintColor: palette.textTertiary,
          tabBarLabelStyle: { fontSize: 10, lineHeight: 13, fontWeight: '500', marginTop: 1 },
          tabBarIconStyle: { marginTop: 4 },
          tabBarHideOnKeyboard: true,
          tabBarButton: (props) => <TabBarButton {...props} />,
          tabBarStyle: {
            position: 'absolute',
            left: 0,
            right: 0,
            bottom: 0,
            height: tabBarHeight,
            paddingTop: 3,
            paddingBottom: bottomInset,
            borderTopWidth: StyleSheet.hairlineWidth,
            borderTopColor: palette.border,
            backgroundColor: palette.barSurface,
            elevation: 0,
            shadowOpacity: 0,
          },
        }}>
        {tabs.map((tab) => (
          <Tabs.Screen
            key={tab.name}
            name={tab.name}
            options={{
              title: tab.title,
              tabBarIcon: ({ color, focused }) => (
                <Ionicons
                  name={focused ? tab.active : tab.inactive}
                  size={23}
                  color={color}
                />
              ),
            }}
          />
        ))}
      </Tabs>

      {keyboardVisible ? null : (
        <View
          pointerEvents="box-none"
          style={[
            styles.dock,
            {
              bottom: tabBarHeight + 6,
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
});
