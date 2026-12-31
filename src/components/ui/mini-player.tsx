import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { StyleSheet, View as RNView } from 'react-native';
import Animated, {
  Easing,
  FadeInDown,
  FadeOutDown,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { Spinner, Text, XStack, YStack } from 'tamagui';

import { Artwork } from '@/components/ui/artwork';
import { playerActions, usePlayer, usePlayerProgress } from '@/features/player/store';
import { useIsDark, usePalette } from '@/hooks/use-palette';

export const MINI_PLAYER_HEIGHT = 62;

let lastOpenPlayerAt = 0;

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

function ProgressHairline() {
  const palette = usePalette();
  const { positionMs, durationMs } = usePlayerProgress();
  const ratio = durationMs > 0 ? Math.min(1, positionMs / durationMs) : 0;

  return (
    <RNView
      style={{
        position: 'absolute',
        left: 18,
        right: 18,
        bottom: 1.5,
        height: 2.5,
        borderRadius: 999,
        backgroundColor: 'rgba(255, 255, 255, 0.18)',
        overflow: 'hidden',
      }}>
      <LinearGradient
        colors={[palette.gradientStart, palette.gradientEnd]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 0 }}
        style={{ width: `${ratio * 100}%`, height: '100%', borderRadius: 999 }}
      />
    </RNView>
  );
}

export function MiniPlayer() {
  const palette = usePalette();
  const isDark = useIsDark();
  const router = useRouter();
  const { track, playing, loading, buffering } = usePlayer();
  const rotation = useSharedValue(0);

  useEffect(() => {
    if (playing) {
      rotation.value = withRepeat(
        withTiming(rotation.value + 360, { duration: 16000, easing: Easing.linear }),
        -1,
        false
      );
    } else {
      cancelAnimation(rotation);
    }
  }, [playing, rotation]);

  const spinStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value % 360}deg` }],
  }));

  if (!track) {
    return null;
  }

  const busy = loading || buffering;
  function openPlayer() {
    const now = Date.now();
    if (now - lastOpenPlayerAt < 800) {
      return;
    }

    lastOpenPlayerAt = now;
    router.push('/player');
  }

  // 液态玻璃：多层半透明渐变 + 高光 + 边缘折射 + 蓝调光斑，Android 上不依赖原生模糊。
  const glassTint = isDark ? 'rgba(22, 26, 40, 0.56)' : 'rgba(255, 255, 255, 0.52)';
  const glassGradient = isDark
    ? (['rgba(110, 130, 170, 0.34)', 'rgba(24, 28, 44, 0.62)', 'rgba(40, 54, 86, 0.46)'] as const)
    : (['rgba(255, 255, 255, 0.86)', 'rgba(226, 242, 255, 0.52)', 'rgba(255, 255, 255, 0.72)'] as const);
  const glassBorder = isDark ? 'rgba(255, 255, 255, 0.22)' : 'rgba(255, 255, 255, 0.95)';
  const glossTop = isDark ? 'rgba(255, 255, 255, 0.20)' : 'rgba(255, 255, 255, 0.72)';
  const glossMid = isDark ? 'rgba(255, 255, 255, 0.04)' : 'rgba(255, 255, 255, 0.16)';
  const iconGlass = isDark ? 'rgba(255, 255, 255, 0.10)' : 'rgba(255, 255, 255, 0.55)';
  const rimShadow = isDark ? 'rgba(0, 0, 0, 0.55)' : 'rgba(37, 99, 235, 0.18)';

  return (
    <Animated.View
      entering={FadeInDown.duration(260)}
      exiting={FadeOutDown.duration(200)}
      style={{
        borderRadius: 22,
        shadowColor: rimShadow,
        shadowOffset: { width: 0, height: isDark ? 6 : 10 },
        shadowOpacity: 1,
        shadowRadius: isDark ? 14 : 20,
        elevation: 12,
      }}>
      <XStack
        height={MINI_PLAYER_HEIGHT}
        alignItems="center"
        gap={10}
        paddingHorizontal={12}
        borderRadius={22}
        borderWidth={1}
        borderColor={glassBorder}
        backgroundColor={glassTint}
        overflow="hidden"
        transition="quickest"
        pressStyle={{ scale: 0.985, opacity: 0.96 }}
        onPress={openPlayer}>
        {/* 玻璃底色渐变 */}
        <LinearGradient
          colors={glassGradient}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />

        {/* 蓝色折射光斑 */}
        <LinearGradient
          pointerEvents="none"
          colors={[hexWithAlpha(palette.accent, isDark ? 0.32 : 0.22), hexWithAlpha(palette.accent, 0)]}
          start={{ x: 0.5, y: 0 }}
          end={{ x: 0.5, y: 1 }}
          style={{
            position: 'absolute',
            width: 150,
            height: 110,
            borderRadius: 60,
            right: -38,
            top: -58,
          }}
        />
        <LinearGradient
          pointerEvents="none"
          colors={[hexWithAlpha(palette.gradientStart, isDark ? 0.16 : 0.12), hexWithAlpha(palette.gradientStart, 0)]}
          start={{ x: 0.5, y: 1 }}
          end={{ x: 0.5, y: 0 }}
          style={{
            position: 'absolute',
            width: 120,
            height: 90,
            borderRadius: 60,
            left: -46,
            bottom: -56,
          }}
        />

        {/* 上半部高光 */}
        <LinearGradient
          pointerEvents="none"
          colors={[glossTop, glossMid, 'rgba(255, 255, 255, 0)']}
          locations={[0, 0.45, 1]}
          style={{ position: 'absolute', left: 0, right: 0, top: 0, height: MINI_PLAYER_HEIGHT * 0.62 }}
        />

        {/* 顶部玻璃倒角高光线 */}
        <RNView
          pointerEvents="none"
          style={{
            position: 'absolute',
            left: 20,
            right: 20,
            top: 1,
            height: 1,
            backgroundColor: isDark ? 'rgba(255, 255, 255, 0.28)' : 'rgba(255, 255, 255, 0.95)',
          }}
        />

        <Animated.View style={[{ width: 40, height: 40 }, spinStyle]}>
          <RNView
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              borderWidth: 1,
              borderColor: isDark ? 'rgba(255, 255, 255, 0.24)' : 'rgba(255, 255, 255, 0.85)',
              overflow: 'hidden',
              backgroundColor: palette.cardAlt,
            }}>
            <Artwork uri={track.coverUrl} size={40} circle />
          </RNView>
        </Animated.View>

        <YStack flex={1} gap={1}>
          <Text color={palette.text} fontSize={13.5} fontWeight="600" numberOfLines={1}>
            {track.title}
          </Text>
          <Text color={palette.textTertiary} fontSize={11.5} numberOfLines={1}>
            {track.artist || '未知歌手'}
          </Text>
        </YStack>

        <XStack
          width={32}
          height={38}
          borderRadius={16}
          alignItems="center"
          justifyContent="center"
          transition="quickest"
          pressStyle={{ scale: 0.9, opacity: 0.6 }}
          onPress={(event) => {
            event.stopPropagation();
            playerActions.previous();
          }}>
          <Ionicons name="play-skip-back" size={18} color={palette.textSecondary} />
        </XStack>

        <XStack
          width={38}
          height={38}
          borderRadius={19}
          alignItems="center"
          justifyContent="center"
          backgroundColor={(isDark ? hexWithAlpha(palette.accent, 0.22) : 'rgba(255, 255, 255, 0.62)') as `rgba(${string})`}
          borderWidth={1}
          borderColor={(isDark ? hexWithAlpha(palette.accent, 0.45) : 'rgba(255, 255, 255, 0.95)') as `rgba(${string})`}
          transition="quickest"
          pressStyle={{ scale: 0.9, opacity: 0.7 }}
          onPress={(event) => {
            event.stopPropagation();
            playerActions.toggle();
          }}>
          {busy ? (
            <Spinner size="small" color={palette.accent} />
          ) : (
            <Ionicons
              name={playing ? 'pause' : 'play'}
              size={18}
              color={palette.accent}
              style={playing ? undefined : { marginLeft: 2 }}
            />
          )}
        </XStack>

        <XStack
          width={32}
          height={38}
          borderRadius={16}
          alignItems="center"
          justifyContent="center"
          backgroundColor={iconGlass}
          transition="quickest"
          pressStyle={{ scale: 0.9, opacity: 0.6 }}
          onPress={(event) => {
            event.stopPropagation();
            playerActions.next();
          }}>
          <Ionicons name="play-skip-forward" size={18} color={palette.textSecondary} />
        </XStack>

        <ProgressHairline />
      </XStack>
    </Animated.View>
  );
}