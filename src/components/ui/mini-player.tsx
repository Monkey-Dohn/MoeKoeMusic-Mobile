import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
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
import { Text, XStack, YStack } from 'tamagui';

import { Artwork } from '@/components/ui/artwork';
import { QueueSheet } from '@/components/ui/queue-sheet';
import { playerActions, usePlayer, usePlayerProgress } from '@/features/player/store';
import { usePalette } from '@/hooks/use-palette';

export const MINI_PLAYER_HEIGHT = 58;

let lastOpenPlayerAt = 0;

function ProgressHairline() {
  const palette = usePalette();
  const { positionMs, durationMs } = usePlayerProgress();
  const ratio = durationMs > 0 ? Math.min(1, positionMs / durationMs) : 0;

  return (
    <RNView
      style={{
        position: 'absolute',
        left: 12,
        right: 12,
        bottom: 0,
        height: 2,
        borderRadius: 999,
        backgroundColor: palette.border,
        overflow: 'hidden',
      }}>
      <RNView
        style={{
          width: `${ratio * 100}%`,
          height: '100%',
          borderRadius: 999,
          backgroundColor: palette.accent,
        }}
      />
    </RNView>
  );
}

export function MiniPlayer() {
  const palette = usePalette();
  const router = useRouter();
  const { track, playing, loading, buffering } = usePlayer();
  const [queueOpen, setQueueOpen] = useState(false);
  const rotation = useSharedValue(0);

  useEffect(() => {
    if (playing) {
      rotation.value = withRepeat(
        withTiming(rotation.value + 360, { duration: 18000, easing: Easing.linear }),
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

  return (
    <>
      <Animated.View
        entering={FadeInDown.duration(220)}
        exiting={FadeOutDown.duration(180)}
        style={[
          styles.shadow,
          {
            shadowColor: palette.dockShadow,
          },
        ]}>
        <XStack
          height={MINI_PLAYER_HEIGHT}
          alignItems="center"
          paddingLeft={8}
          paddingRight={6}
          borderRadius={14}
          borderWidth={StyleSheet.hairlineWidth}
          borderColor={palette.border}
          backgroundColor={palette.card}
          overflow="hidden"
          pressStyle={{ opacity: 0.92 }}
          onPress={openPlayer}>
          <Animated.View style={[{ width: 42, height: 42 }, spinStyle]}>
            <RNView
              style={{
                width: 42,
                height: 42,
                borderRadius: 21,
                borderWidth: 2,
                borderColor: palette.border,
                overflow: 'hidden',
                backgroundColor: palette.cardAlt,
              }}>
              <Artwork uri={track.coverUrl} size={42} circle />
            </RNView>
          </Animated.View>

          <YStack flex={1} gap={1} marginLeft={10}>
            <Text color={palette.text} fontSize={14} fontWeight="600" numberOfLines={1}>
              {track.title}
            </Text>
            <Text color={palette.textTertiary} fontSize={11.5} numberOfLines={1}>
              {track.artist || '未知歌手'}
            </Text>
          </YStack>

          <XStack
            width={32}
            height={38}
            alignItems="center"
            justifyContent="center"
            pressStyle={{ opacity: 0.5 }}
            onPress={(event) => {
              event.stopPropagation();
              playerActions.previous();
            }}>
            <Ionicons name="play-skip-back" size={19} color={palette.textSecondary} />
          </XStack>

          <XStack
            width={36}
            height={36}
            borderRadius={18}
            alignItems="center"
            justifyContent="center"
            backgroundColor={palette.accent}
            pressStyle={{ opacity: 0.75, scale: 0.94 }}
            onPress={(event) => {
              event.stopPropagation();
              playerActions.toggle();
            }}>
            <Ionicons
              name={playing ? 'pause' : 'play'}
              size={18}
              color="#FFFFFF"
              style={[playing ? undefined : { marginLeft: 2 }, busy ? { opacity: 0.6 } : undefined]}
            />
          </XStack>

          <XStack
            width={32}
            height={38}
            alignItems="center"
            justifyContent="center"
            pressStyle={{ opacity: 0.5 }}
            onPress={(event) => {
              event.stopPropagation();
              playerActions.next();
            }}>
            <Ionicons name="play-skip-forward" size={19} color={palette.textSecondary} />
          </XStack>

          <XStack
            width={34}
            height={38}
            alignItems="center"
            justifyContent="center"
            pressStyle={{ opacity: 0.5 }}
            onPress={(event) => {
              event.stopPropagation();
              setQueueOpen(true);
            }}>
            <Ionicons name="list" size={22} color={palette.textSecondary} />
          </XStack>

          <ProgressHairline />
        </XStack>
      </Animated.View>
      <QueueSheet open={queueOpen} onOpenChange={setQueueOpen} />
    </>
  );
}

const styles = StyleSheet.create({
  shadow: {
    borderRadius: 14,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 4,
  },
});
