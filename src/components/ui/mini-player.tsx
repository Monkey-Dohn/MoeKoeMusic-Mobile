import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { StyleSheet, View as RNView } from 'react-native';
import Animated, { FadeInDown, FadeOutDown } from 'react-native-reanimated';
import { Text, XStack } from 'tamagui';

import { Artwork } from '@/components/ui/artwork';
import { QueueSheet } from '@/components/ui/queue-sheet';
import { playerActions, usePlayer } from '@/features/player/store';
import { usePalette } from '@/hooks/use-palette';

export const MINI_PLAYER_HEIGHT = 58;

let lastOpenPlayerAt = 0;

export function MiniPlayer() {
  const palette = usePalette();
  const router = useRouter();
  const { track, playing, loading, buffering } = usePlayer();
  const [queueOpen, setQueueOpen] = useState(false);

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

  const line = `${track.title}${track.artist ? ` - ${track.artist}` : ''}`;

  return (
    <>
      <Animated.View
        entering={FadeInDown.duration(220)}
        exiting={FadeOutDown.duration(180)}
        style={[styles.shadow, { shadowColor: palette.dockShadow }]}>
        <XStack
          height={MINI_PLAYER_HEIGHT}
          alignItems="center"
          paddingLeft={8}
          paddingRight={12}
          borderRadius={29}
          backgroundColor={palette.card}
          borderWidth={StyleSheet.hairlineWidth}
          borderColor={palette.border}
          overflow="hidden"
          pressStyle={{ opacity: 0.92 }}
          onPress={openPlayer}>
          <RNView
            style={{
              width: 40,
              height: 40,
              borderRadius: 20,
              overflow: 'hidden',
              backgroundColor: palette.cardAlt,
            }}>
            <Artwork uri={track.coverUrl} size={40} circle />
          </RNView>

          <Text
            flex={1}
            marginLeft={10}
            color={palette.text}
            fontSize={14.5}
            fontWeight="700"
            numberOfLines={1}>
            {line}
          </Text>

          <XStack
            width={32}
            height={32}
            borderRadius={16}
            borderWidth={1.4}
            borderColor={palette.text}
            alignItems="center"
            justifyContent="center"
            pressStyle={{ opacity: 0.55, scale: 0.94 }}
            onPress={(event) => {
              event.stopPropagation();
              playerActions.toggle();
            }}>
            <Ionicons
              name={playing ? 'pause' : 'play'}
              size={17}
              color={palette.text}
              style={[playing ? undefined : { marginLeft: 2 }, busy ? { opacity: 0.55 } : undefined]}
            />
          </XStack>

          <XStack
            width={34}
            height={36}
            marginLeft={6}
            alignItems="center"
            justifyContent="center"
            pressStyle={{ opacity: 0.5 }}
            onPress={(event) => {
              event.stopPropagation();
              setQueueOpen(true);
            }}>
            <Ionicons name="list" size={25} color={palette.text} />
          </XStack>
        </XStack>
      </Animated.View>
      <QueueSheet open={queueOpen} onOpenChange={setQueueOpen} />
    </>
  );
}

const styles = StyleSheet.create({
  shadow: {
    borderRadius: 29,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.08,
    shadowRadius: 8,
    elevation: 4,
  },
});
