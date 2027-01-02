import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Pressable, StyleSheet, View, View as RNView } from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Slider, Text, XStack, YStack } from 'tamagui';

import { Artwork } from '@/components/ui/artwork';
import { showToast } from '@/components/ui/toast';
import { findActiveLyricIndex } from '@/features/player/lyrics';
import {
  playerActions,
  usePlayer,
  usePlayerProgress,
  usePlayerProgressSelector,
} from '@/features/player/store';
import type { PlayMode, PlayerTrack } from '@/features/player/types';
import { fetchQQGuessRecommend, fetchQQTopSongs, hydrateQQAccount } from '@/features/qq/qq-api';
import { confirmQQLikeToggle } from '@/features/qq/like-action';
import { useIsQQLiked } from '@/features/qq/likes';
import { formatClock } from '@/lib/format';
import { showPlaybackError } from '@/features/player/play-error';

const MODE_ICON: Record<PlayMode, 'repeat' | 'repeat-once' | 'shuffle-variant'> = {
  sequence: 'repeat',
  shuffle: 'shuffle-variant',
  single: 'repeat-once',
};

function RotatingCover({ uri, playing, size }: { uri: string | null; playing: boolean; size: number }) {
  const rotation = useSharedValue(0);
  useEffect(() => {
    if (playing) {
      rotation.value = withRepeat(
        withTiming(rotation.value + 360, { duration: 24000, easing: Easing.linear }),
        -1,
        false
      );
    } else {
      cancelAnimation(rotation);
    }
  }, [playing, rotation]);
  const spin = useAnimatedStyle(() => ({ transform: [{ rotate: `${rotation.value % 360}deg` }] }));
  return (
    <Animated.View style={[{ width: size, height: size }, spin]}>
      <RNView
        style={{
          width: size,
          height: size,
          borderRadius: size / 2,
          overflow: 'hidden',
          borderWidth: 8,
          borderColor: 'rgba(255,255,255,0.12)',
          backgroundColor: '#1D1A1A',
        }}>
        <Artwork uri={uri} size={size - 16} circle />
      </RNView>
    </Animated.View>
  );
}

export default function RadioScreen() {
  const insets = useSafeAreaInsets();
  const player = usePlayer();
  const { positionMs, durationMs } = usePlayerProgress();
  const [tracks, setTracks] = useState<PlayerTrack[]>([]);
  const [loading, setLoading] = useState(false);
  const [started, setStarted] = useState(false);
  const runId = useRef(0);

  const track = player.track ?? tracks[0] ?? null;
  const liked = useIsQQLiked(track);
  const activeLineIndex = usePlayerProgressSelector(({ positionMs: ms }) =>
    player.lyrics.length ? Math.max(0, findActiveLyricIndex(player.lyrics, ms + 240)) : -1
  );
  const activeLine = activeLineIndex >= 0 ? player.lyrics[activeLineIndex] ?? null : null;
  const [dragValue, setDragValue] = useState<number | null>(null);
  const dragRef = useRef<number | null>(null);

  const loadRoam = useCallback(async (autoPlay: boolean) => {
    const id = ++runId.current;
    setLoading(true);
    try {
      const account = await hydrateQQAccount();
      let list: PlayerTrack[] = [];
      if (account) {
        list = await fetchQQGuessRecommend(30).catch(() => []);
      }
      if (!list.length) {
        const top = await fetchQQTopSongs([26, 62, 27][Date.now() % 3] ?? 26, 1, 30);
        list = top.tracks;
      }
      if (id !== runId.current) return;
      const shuffled = [...list].sort(() => Math.random() - 0.5);
      setTracks(shuffled);
      if (autoPlay && shuffled.length && account) {
        await playerActions.playTracks(shuffled, 0);
      }
    } catch {
      showToast('漫游加载失败，请稍后重试');
    } finally {
      if (id === runId.current) setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      if (started) return;
      setStarted(true);
      void loadRoam(!player.track);
    }, [loadRoam, player.track, started])
  );

  const ratio = durationMs > 0 ? Math.min(1, positionMs / durationMs) : 0;
  const size = 236;

  return (
    <View style={[styles.root, { paddingTop: insets.top }]}>
      <LinearGradient
        colors={['#4A1F1F', '#2A1618', '#121012']}
        locations={[0, 0.5, 1]}
        style={StyleSheet.absoluteFill}
      />
      <View style={styles.header}>
        <Text style={styles.headerTitle}>私人漫游</Text>
        <Pressable
          onPress={() => {
            if (loading || !tracks.length) return;
            const next = [...tracks].sort(() => Math.random() - 0.5);
            setTracks(next);
            void playerActions.playTracks(next, 0).catch(showPlaybackError);
          }}
          hitSlop={10}
          style={({ pressed }) => [styles.headerIcon, { opacity: pressed ? 0.55 : 1 }]}>
          <Ionicons name="refresh" size={22} color="rgba(255,255,255,0.85)" />
        </Pressable>
      </View>

      <YStack flex={1} alignItems="center" paddingHorizontal={26} paddingTop={30}>
        <View style={styles.coverStage}>
          <View style={styles.coverGlow} />
          <RotatingCover uri={track?.coverUrl ?? null} playing={player.playing} size={size} />
        </View>

        <YStack alignItems="center" gap={7} marginTop={30} width="100%">
          <Text color="#FFFFFF" fontSize={22} fontWeight="800" numberOfLines={1} textAlign="center">
            {track ? track.title : loading ? '正在为你准备漫游…' : '还没有开始漫游'}
          </Text>
          <Text color="rgba(255,255,255,0.6)" fontSize={13.5} numberOfLines={1}>
            {track ? track.artist || '未知歌手' : '点击下方按钮，随机发现好音乐'}
          </Text>
        </YStack>

        <YStack height={54} justifyContent="center" alignItems="center" paddingHorizontal={10} marginTop={10}>
          {activeLine ? (
            <Text color="rgba(255,255,255,0.86)" fontSize={14.5} textAlign="center" numberOfLines={1}>
              {activeLine.text}
            </Text>
          ) : (
            <Text color="rgba(255,255,255,0.35)" fontSize={13} textAlign="center">
              {player.error || (track ? '暂无歌词' : '')}
            </Text>
          )}
        </YStack>

        <View style={{ width: '100%', marginTop: 14 }}>
          <Slider
            size="$2"
            value={[Math.min(dragValue ?? positionMs, Math.max(durationMs, 1))]}
            max={Math.max(durationMs, 1)}
            step={250}
            disabled={!durationMs}
            onValueChange={(values) => {
              const next = values[0] ?? 0;
              dragRef.current = next;
              setDragValue(next);
            }}
            onSlideEnd={() => {
              if (dragRef.current !== null) playerActions.seekToMs(dragRef.current);
              dragRef.current = null;
              setTimeout(() => setDragValue(null), 160);
            }}>
            <Slider.Track backgroundColor="rgba(255,255,255,0.18)" height={3} borderRadius={999}>
              <Slider.TrackActive backgroundColor="#FFFFFF" />
            </Slider.Track>
            <Slider.Thumb index={0} size={10} circular backgroundColor="#FFFFFF" />
          </Slider>
          <XStack justifyContent="space-between" marginTop={7}>
            <Text color="rgba(255,255,255,0.45)" fontSize={11} fontVariant={['tabular-nums']}>
              {formatClock(dragValue ?? positionMs)}
            </Text>
            <Text color="rgba(255,255,255,0.45)" fontSize={11} fontVariant={['tabular-nums']}>
              {formatClock(durationMs)}
            </Text>
          </XStack>
        </View>

        <XStack alignItems="center" justifyContent="space-between" width="100%" marginTop={26}>
          <Pressable
            onPress={() => playerActions.cycleMode()}
            hitSlop={10}
            style={({ pressed }) => [styles.controlSmall, { opacity: pressed ? 0.55 : 1 }]}>
            <MaterialCommunityIcons name={MODE_ICON[player.mode]} size={23} color="rgba(255,255,255,0.72)" />
          </Pressable>

          <Pressable
            onPress={() => playerActions.previous()}
            hitSlop={10}
            style={({ pressed }) => [styles.controlSmall, { opacity: pressed ? 0.55 : 1 }]}>
            <Ionicons name="play-skip-back" size={31} color="#FFFFFF" />
          </Pressable>

          <Pressable
            onPress={() => {
              if (!player.track && tracks.length) {
                void playerActions.playTracks(tracks, 0).catch(showPlaybackError);
              } else if (!track) {
                void loadRoam(true);
              } else {
                playerActions.toggle();
              }
            }}
            style={({ pressed }) => [styles.playButton, { opacity: pressed ? 0.85 : 1 }]}>
            <Ionicons
              name={player.playing && player.track ? 'pause' : 'play'}
              size={34}
              color="#FFFFFF"
              style={player.playing && player.track ? undefined : { marginLeft: 4 }}
            />
          </Pressable>

          <Pressable
            onPress={() => playerActions.next()}
            hitSlop={10}
            style={({ pressed }) => [styles.controlSmall, { opacity: pressed ? 0.55 : 1 }]}>
            <Ionicons name="play-skip-forward" size={31} color="#FFFFFF" />
          </Pressable>

          <Pressable
            onPress={() => {
              if (track) void confirmQQLikeToggle(track);
            }}
            hitSlop={10}
            style={({ pressed }) => [styles.controlSmall, { opacity: pressed ? 0.55 : 1 }]}>
            <Ionicons
              name={liked ? 'heart' : 'heart-outline'}
              size={26}
              color={liked ? '#FF5C5C' : 'rgba(255,255,255,0.82)'}
            />
          </Pressable>
        </XStack>

        <View style={{ height: 6 }} />
        <Text color="rgba(255,255,255,0.32)" fontSize={11}>
          漫游模式 · 随机播放推荐歌曲
        </Text>
      </YStack>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    height: 52,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
  },
  headerTitle: { color: '#FFFFFF', fontSize: 19, fontWeight: '800' },
  headerIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  coverStage: { width: 260, height: 260, alignItems: 'center', justifyContent: 'center' },
  coverGlow: {
    position: 'absolute',
    width: 250,
    height: 250,
    borderRadius: 125,
    backgroundColor: 'rgba(214,69,63,0.22)',
  },
  controlSmall: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  playButton: {
    width: 70,
    height: 70,
    borderRadius: 35,
    backgroundColor: '#D6453F',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
