import { Ionicons } from '@expo/vector-icons';
import { Tabs } from 'expo-router';
import { useEffect, useState } from 'react';
import { Keyboard, Platform, Pressable, StyleSheet, View, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { MiniPlayer } from '@/components/ui/mini-player';
import { TabBarHeight, TabBarSideMargin } from '@/constants/layout';
import { usePalette } from '@/hooks/use-palette';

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
          tabBarIconStyle: { marginTop: 4 },
          tabBarHideOnKeyboard: true,
          tabBarButton: (props) => <TabBarButton {...props} />,
          tabBarStyle: {
            position: 'absolute',
            left: TabBarSideMargin,
            right: TabBarSideMargin,
            bottom: tabBarBottom,
            height: TabBarHeight,
            borderRadius: 28,
            overflow: 'hidden',
            borderTopWidth: 0,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: palette.border,
            backgroundColor: palette.card,
            shadowOpacity: 0,
            elevation: 0,
            paddingTop: 0,
            paddingBottom: 0,
          },
        }}>
        <Tabs.Screen
          name="index"
          options={{
            title: '首页',
            tabBarIcon: ({ color }) => <Ionicons name="home-outline" size={22} color={color} />,
          }}
        />
        <Tabs.Screen
          name="discover"
          options={{
            title: '发现',
            tabBarIcon: ({ color }) => <Ionicons name="compass-outline" size={22} color={color} />,
          }}
        />
        <Tabs.Screen
          name="me"
          options={{
            title: '我的',
            tabBarIcon: ({ color }) => <Ionicons name="person-outline" size={22} color={color} />,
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
});
