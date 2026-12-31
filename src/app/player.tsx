import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as SecureStore from 'expo-secure-store';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  BackHandler,
  InteractionManager,
  Pressable,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View as RNView,
  type NativeScrollEvent,
  type NativeSyntheticEvent,
} from 'react-native';
import Animated, {
  Easing,
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
} from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Slider, Spinner, Text, View, XStack, YStack } from 'tamagui';

import { Artwork } from '@/components/ui/artwork';
import { LyricsView } from '@/components/ui/lyrics-view';
import { QueueSheet } from '@/components/ui/queue-sheet';
import { SoundEffectSheet } from '@/components/ui/sound-effect-sheet';
import { showToast, ToastHost } from '@/components/ui/toast';
import { TrackActionsSheet } from '@/components/ui/track-actions-sheet';
import { libraryActions, useIsLiked } from '@/features/library/store';
import { findActiveLyricIndex } from '@/features/player/lyrics';
import { playerActions, usePlayer, usePlayerProgress, usePlayerProgressSelector } from '@/features/player/store';
import type { PlayMode } from '@/features/player/types';
import { formatClock } from '@/lib/format';
import { shareTrack } from '@/lib/share';

const MODE_ICON: Record<PlayMode, 'repeat' | 'repeat-once' | 'shuffle-variant'> = {
  sequence: 'repeat',
  shuffle: 'shuffle-variant',
  single: 'repeat-once',
};

const PLAYER_COLORS = {
  backgroundTop: '#2E292A',
  backgroundMid: '#1C1B1E',
  backgroundBottom: '#111113',
  text: '#FFFFFF',
  textSecondary: 'rgba(255, 255, 255, 0.72)',
  textTertiary: 'rgba(255, 255, 255, 0.42)',
  icon: 'rgba(255, 255, 255, 0.9)',
  iconMuted: 'rgba(255, 255, 255, 0.62)',
  track: 'rgba(255, 255, 255, 0.22)',
  tagSurface: 'rgba(255, 255, 255, 0.08)',
  tagBorder: 'rgba(255, 255, 255, 0.18)',
  danger: '#FF8A8E',
  dangerSoft: 'rgba(255, 99, 105, 0.16)',
} as const;

function SpinningVinyl({ coverUrl, playing, size }: { coverUrl: string | null; playing: boolean; size: number }) {
  const rotation = useSharedValue(0);

  useEffect(() => {
    if (playing) {
      rotation.value = withRepeat(
        withTiming(rotation.value + 360, { duration: 26000, easing: Easing.linear }),
        -1,
        false,
      );
    } else {
      cancelAnimation(rotation);
    }
  }, [playing, rotation]);

  const spinStyle = useAnimatedStyle(() => ({
    transform: [{ rotate: `${rotation.value % 360}deg` }],
  }));

  const labelSize = Math.round(size * 0.36);
  const holeSize = Math.max(7, Math.round(size * 0.035));

  return (
    <Animated.View
      style={[
        styles.vinyl,
        {
          width: size,
          height: size,
          borderRadius: size / 2,
        },
        spinStyle,
      ]}>
      <LinearGradient
        colors={['#55555A', '#2A2A2E', '#141416', '#3C3C41', '#202023']}
        locations={[0, 0.32, 0.55, 0.78, 1]}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={[StyleSheet.absoluteFill, { borderRadius: size / 2 }]}
      />
      {[0.84, 0.72, 0.6, 0.48].map((ratio) => (
        <RNView
          key={ratio}
          style={{
            position: 'absolute',
            width: size * ratio,
            height: size * ratio,
            borderRadius: (size * ratio) / 2,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: 'rgba(255, 255, 255, 0.11)',
          }}
        />
      ))}
      <RNView
        style={{
          width: labelSize,
          height: labelSize,
          borderRadius: labelSize / 2,
          overflow: 'hidden',
          borderWidth: 1.5,
          borderColor: 'rgba(255, 255, 255, 0.22)',
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: '#1C1C1F',
        }}>
        <Artwork uri={coverUrl} size={labelSize} circle />
        <RNView
          style={{
            position: 'absolute',
            width: holeSize,
            height: holeSize,
            borderRadius: holeSize / 2,
            backgroundColor: '#111113',
            borderWidth: 1,
            borderColor: 'rgba(255, 255, 255, 0.18)',
          }}
        />
      </RNView>
      <LinearGradient
        colors={['rgba(255, 255, 255, 0.18)', 'transparent', 'transparent', 'rgba(0, 0, 0, 0.28)']}
        locations={[0, 0.28, 0.7, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { borderRadius: size / 2 }]}
      />
    </Animated.View>
  );
}

function PlaybackProgress() {
  const { positionMs, durationMs } = usePlayerProgress();
  const [dragValue, setDragValue] = useState<number | null>(null);
  const dragValueRef = useRef<number | null>(null);
  const shownPosition = dragValue ?? positionMs;

  return (
    <YStack gap={5}>
      <Slider
        size="$2"
        value={[Math.min(shownPosition, Math.max(durationMs, 1))]}
        max={Math.max(durationMs, 1)}
        step={250}
        disabled={!durationMs}
        onValueChange={(values) => {
          const next = values[0] ?? 0;
          dragValueRef.current = next;
          setDragValue(next);
        }}
        onSlideEnd={() => {
          if (dragValueRef.current !== null) {
            playerActions.seekToMs(dragValueRef.current);
          }
          dragValueRef.current = null;
          setTimeout(() => setDragValue(null), 180);
        }}>
        <Slider.Track backgroundColor={PLAYER_COLORS.track} height={3} borderRadius={999}>
          <Slider.TrackActive backgroundColor={PLAYER_COLORS.text} />
        </Slider.Track>
        <Slider.Thumb
          index={0}
          size={11}
          circular
          backgroundColor={PLAYER_COLORS.text}
          pressStyle={{ scale: 1.25, backgroundColor: '#FFFFFF' }}
          hoverStyle={{ backgroundColor: '#FFFFFF' }}
        />
      </Slider>
      <XStack justifyContent="space-between" alignItems="center">
        <Text color={PLAYER_COLORS.textTertiary} fontSize={11.5} fontVariant={['tabular-nums']}>
          {formatClock(shownPosition)}
        </Text>
        <Text color={PLAYER_COLORS.textTertiary} fontSize={11.5} fontVariant={['tabular-nums']}>
          {formatClock(durationMs)}
        </Text>
      </XStack>
    </YStack>
  );
}

export default function PlayerScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width, height } = useWindowDimensions();
  const player = usePlayer();

  const [pageIndex, setPageIndex] = useState(0);
  const [queueOpen, setQueueOpen] = useState(false);
  const [actionsOpen, setActionsOpen] = useState(false);
  const [soundEffectOpen, setSoundEffectOpen] = useState(false);
  const [likeBusy, setLikeBusy] = useState(false);
  const [lyricsMounted, setLyricsMounted] = useState(false);
  const [showTranslation, setShowTranslation] = useState(true);
  const pagerRef = useRef<ScrollView>(null);

  const { track, playing, loading, buffering, mode, error, lyrics, lyricsStatus } = player;
  const liked = useIsLiked(track?.hash);
  const lyricIndex = usePlayerProgressSelector(({ positionMs }) =>
    findActiveLyricIndex(lyrics, positionMs + 240),
  );

  useEffect(() => {
    // 提前加载歌单库,让心形按钮反映真实喜欢状态
    void libraryActions.ensure().catch(() => undefined);
  }, []);

  useEffect(() => {
    SecureStore.getItemAsync('player_show_translation')
      .then((value) => {
        if (value === '0') {
          setShowTranslation(false);
        }
      })
      .catch(() => {});
  }, []);

  function toggleTranslation() {
    setShowTranslation((current) => {
      const next = !current;
      void SecureStore.setItemAsync('player_show_translation', next ? '1' : '0').catch(() => {});
      return next;
    });
  }

  useEffect(() => {
    const task = InteractionManager.runAfterInteractions(() => setLyricsMounted(true));
    return () => task.cancel();
  }, []);

  useEffect(() => {
    if (track?.hash) {
      void playerActions.loadLyrics();
    }
  }, [track?.hash]);

  useEffect(() => {
    if (pageIndex === 1) {
      void playerActions.loadLyrics();
    }
  }, [pageIndex, track?.hash]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      router.dismiss();
      return true;
    });
    return () => subscription.remove();
  }, [router]);

  function handleToggleLike() {
    if (!track || likeBusy) {
      return;
    }
    setLikeBusy(true);
    libraryActions
      .toggleLike(track)
      .then((result) => {
        showToast(result === 'liked' ? '已加入「我喜欢」' : '已移出「我喜欢」');
      })
      .catch((cause) => {
        showToast(cause instanceof Error ? cause.message : '操作失败');
      })
      .finally(() => setLikeBusy(false));
  }

  const compact = height < 700;
  const artHeight = compact ? 228 : Math.min(340, height * 0.36);
  const coverSize = Math.min(width * 0.55, artHeight * 0.68);
  const vinylSize = Math.round(coverSize * 1.42);
  const busy = loading || buffering;

  function handlePagerScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const nextIndex = Math.round(event.nativeEvent.contentOffset.x / width);
    if (nextIndex !== pageIndex) {
      setPageIndex(nextIndex);
    }
  }

  function openLyricsPage() {
    pagerRef.current?.scrollTo({ x: width, animated: true });
    setPageIndex(1);
    void playerActions.loadLyrics();
  }

  const handleSeekLine = useCallback((line: { timeMs: number }) => {
    playerActions.seekToMs(line.timeMs);
  }, []);

  if (!track) {
    return (
      <YStack
        flex={1}
        alignItems="center"
        justifyContent="center"
        gap={16}
        backgroundColor={PLAYER_COLORS.backgroundBottom}
        paddingTop={insets.top}>
        <StatusBar style="light" />
        <Ionicons name="musical-notes-outline" size={44} color={PLAYER_COLORS.textTertiary} />
        <Text color={PLAYER_COLORS.textSecondary} fontSize={14}>
          还没有正在播放的歌曲
        </Text>
        <XStack
          paddingHorizontal={24}
          height={42}
          alignItems="center"
          borderRadius={999}
          backgroundColor={PLAYER_COLORS.tagSurface}
          pressStyle={{ opacity: 0.7 }}
          onPress={() => router.back()}>
          <Text color={PLAYER_COLORS.text} fontSize={14} fontWeight="600">
            返回
          </Text>
        </XStack>
      </YStack>
    );
  }

  const activeLineIndex = Math.max(0, lyricIndex);
  const activeLine = lyrics[activeLineIndex];
  const nextLine = lyrics[activeLineIndex + 1];

  return (
    <View flex={1} backgroundColor={PLAYER_COLORS.backgroundBottom}>
      <StatusBar style="light" />
      <LinearGradient
        colors={[PLAYER_COLORS.backgroundTop, PLAYER_COLORS.backgroundMid, PLAYER_COLORS.backgroundBottom]}
        locations={[0, 0.46, 1]}
        style={StyleSheet.absoluteFill}
      />

      <YStack flex={1} paddingTop={insets.top + 4} paddingBottom={Math.max(insets.bottom, 12) + 10}>
        {/* 顶栏 */}
        <XStack zIndex={2} alignItems="center" justifyContent="space-between" paddingHorizontal={14} height={46}>
          <XStack
            width={42}
            height={42}
            borderRadius={21}
            alignItems="center"
            justifyContent="center"
            transition="quickest"
            pressStyle={{ opacity: 0.6, scale: 0.92 }}
            onPress={() => router.dismiss()}>
            <Ionicons name="chevron-down" size={28} color={PLAYER_COLORS.icon} />
          </XStack>

          <XStack
            position="absolute"
            left={0}
            right={0}
            top={0}
            bottom={0}
            gap={6}
            alignItems="center"
            justifyContent="center"
            pointerEvents="none">
            {[0, 1].map((dot) => (
              <View
                key={dot}
                width={dot === pageIndex ? 18 : 5}
                height={5}
                borderRadius={999}
                backgroundColor={dot === pageIndex ? '#FFFFFF' : 'rgba(255, 255, 255, 0.4)'}
                transition="quick"
              />
            ))}
          </XStack>

          <XStack alignItems="center" gap={2}>
            <XStack
              width={42}
              height={42}
              borderRadius={21}
              alignItems="center"
              justifyContent="center"
              backgroundColor={showTranslation ? 'rgba(255, 255, 255, 0.14)' : 'transparent'}
              transition="quickest"
              pressStyle={{ opacity: 0.55, scale: 0.9 }}
              onPress={toggleTranslation}>
              <Text
                color={showTranslation ? PLAYER_COLORS.text : PLAYER_COLORS.textTertiary}
                fontSize={14}
                fontWeight="700">
                译
              </Text>
            </XStack>
            <XStack
              width={42}
              height={42}
              borderRadius={21}
              alignItems="center"
              justifyContent="center"
              transition="quickest"
              pressStyle={{ opacity: 0.55, scale: 0.9 }}
              onPress={() => setSoundEffectOpen(true)}>
              <MaterialCommunityIcons name="tune-variant" size={23} color={PLAYER_COLORS.icon} />
            </XStack>
            <XStack
              width={42}
              height={42}
              borderRadius={21}
              alignItems="center"
              justifyContent="center"
              transition="quickest"
              pressStyle={{ opacity: 0.55, scale: 0.9 }}
              onPress={() => setActionsOpen(true)}>
              <Ionicons name="ellipsis-horizontal" size={24} color={PLAYER_COLORS.icon} />
            </XStack>
          </XStack>
        </XStack>

        {/* 封面 / 歌词 双页 */}
        <ScrollView
          ref={pagerRef}
          horizontal
          pagingEnabled
          showsHorizontalScrollIndicator={false}
          onMomentumScrollEnd={handlePagerScroll}
          style={{ flex: 1 }}>
          <YStack width={width} flex={1} paddingTop={compact ? 4 : 10}>
            {/* 唱片与封面 */}
            <YStack width={width} height={artHeight} marginTop={compact ? 0 : 6}>
              <Pressable
                onPress={openLyricsPage}
                style={[
                  styles.coverCard,
                  {
                    width: coverSize,
                    height: coverSize,
                    left: Math.max(12, width * 0.035),
                    top: Math.max(0, (artHeight - coverSize) / 2 + 8),
                    borderRadius: 10,
                  },
                ]}>
                <Artwork uri={track.coverUrl} size={coverSize} radius={10} />
              </Pressable>
              <Pressable
                onPress={openLyricsPage}
                style={[
                  styles.vinylWrap,
                  { right: -vinylSize * 0.17, top: Math.max(0, (artHeight - vinylSize) / 2) },
                ]}>
                <SpinningVinyl coverUrl={track.coverUrl} playing={playing} size={vinylSize} />
              </Pressable>
            </YStack>

            {/* 歌名 / 歌手与标签 */}
            <YStack alignItems="center" gap={8} paddingHorizontal={24} marginTop={compact ? 4 : 10}>
              <Text
                color={PLAYER_COLORS.text}
                fontSize={compact ? 23 : 27}
                fontWeight="800"
                textAlign="center"
                numberOfLines={1}
                letterSpacing={0.3}>
                {track.title}
              </Text>
              <XStack alignItems="center" justifyContent="center" gap={7} flexWrap="wrap" maxWidth={340}>
                <Text color={PLAYER_COLORS.textSecondary} fontSize={14.5} numberOfLines={1}>
                  {track.artist || '未知歌手'}
                </Text>
                <View
                  paddingHorizontal={7}
                  paddingVertical={2.5}
                  borderRadius={5}
                  backgroundColor={PLAYER_COLORS.tagSurface}
                  borderWidth={StyleSheet.hairlineWidth}
                  borderColor={PLAYER_COLORS.tagBorder}>
                  <Text color={PLAYER_COLORS.textSecondary} fontSize={10.5} fontWeight="600">
                    标准
                  </Text>
                </View>
                <XStack
                  paddingHorizontal={7}
                  paddingVertical={2.5}
                  borderRadius={5}
                  alignItems="center"
                  gap={3}
                  backgroundColor={PLAYER_COLORS.tagSurface}
                  borderWidth={StyleSheet.hairlineWidth}
                  borderColor={PLAYER_COLORS.tagBorder}
                  pressStyle={{ opacity: 0.6 }}
                  onPress={() => setSoundEffectOpen(true)}>
                  <Text color={PLAYER_COLORS.textSecondary} fontSize={10.5} fontWeight="600">
                    音效
                  </Text>
                </XStack>
              </XStack>

              {error ? (
                <XStack
                  alignItems="center"
                  gap={6}
                  marginTop={2}
                  paddingHorizontal={12}
                  paddingVertical={6}
                  borderRadius={999}
                  backgroundColor={PLAYER_COLORS.dangerSoft}>
                  <Ionicons name="alert-circle" size={13} color={PLAYER_COLORS.danger} />
                  <Text color={PLAYER_COLORS.danger} fontSize={11.5} numberOfLines={1}>
                    {error}
                  </Text>
                </XStack>
              ) : null}
            </YStack>

            {/* 歌词预览 */}
            <YStack
              flex={1}
              alignItems="center"
              justifyContent="center"
              paddingHorizontal={34}
              gap={8}
              minHeight={compact ? 64 : 82}
              pressStyle={{ opacity: 0.7 }}
              onPress={openLyricsPage}>
              {lyrics.length && activeLine ? (
                <>
                  <Text
                    color={PLAYER_COLORS.text}
                    fontSize={compact ? 17 : 19}
                    fontWeight="700"
                    textAlign="center"
                    numberOfLines={1}>
                    {activeLine.text}
                  </Text>
                  {showTranslation && (activeLine.translation || activeLine.transliteration) ? (
                    <Text
                      color={PLAYER_COLORS.textSecondary}
                      fontSize={compact ? 12 : 13}
                      fontWeight="500"
                      textAlign="center"
                      numberOfLines={1}>
                      {activeLine.translation || activeLine.transliteration}
                    </Text>
                  ) : null}
                  {nextLine ? (
                    <Text
                      color={PLAYER_COLORS.textTertiary}
                      fontSize={compact ? 15.5 : 17}
                      fontWeight="500"
                      textAlign="center"
                      numberOfLines={1}>
                      {nextLine.text}
                    </Text>
                  ) : null}
                </>
              ) : (
                <Text color={PLAYER_COLORS.textTertiary} fontSize={14}>
                  {lyricsStatus === 'loading' || lyricsStatus === 'idle'
                    ? '歌词加载中…'
                    : '暂无歌词，点击查看详情'}
                </Text>
              )}
            </YStack>

            {/* 功能按钮行 */}
            <XStack
              alignItems="center"
              justifyContent="space-between"
              paddingHorizontal={compact ? 24 : 30}
              marginTop={compact ? 2 : 4}
              marginBottom={compact ? 6 : 12}>
              <XStack
                width={44}
                height={44}
                alignItems="center"
                justifyContent="center"
                transition="quickest"
                pressStyle={{ opacity: 0.55, scale: 0.88 }}
                onPress={() => setSoundEffectOpen(true)}>
                <MaterialCommunityIcons name="tune-variant" size={25} color={PLAYER_COLORS.icon} />
              </XStack>
              <XStack
                width={44}
                height={44}
                alignItems="center"
                justifyContent="center"
                opacity={likeBusy ? 0.5 : 1}
                transition="quickest"
                pressStyle={{ opacity: 0.55, scale: 0.88 }}
                onPress={handleToggleLike}>
                <Ionicons
                  name={liked ? 'heart' : 'heart-outline'}
                  size={27}
                  color={liked ? '#FF6B81' : PLAYER_COLORS.icon}
                />
              </XStack>
              <XStack
                width={44}
                height={44}
                alignItems="center"
                justifyContent="center"
                transition="quickest"
                pressStyle={{ opacity: 0.55, scale: 0.88 }}
                onPress={() => router.push('/comments')}>
                <Ionicons name="chatbubble-outline" size={24} color={PLAYER_COLORS.icon} />
              </XStack>
              <XStack
                width={44}
                height={44}
                alignItems="center"
                justifyContent="center"
                transition="quickest"
                pressStyle={{ opacity: 0.55, scale: 0.88 }}
                onPress={() => setActionsOpen(true)}>
                <MaterialCommunityIcons name="playlist-plus" size={27} color={PLAYER_COLORS.icon} />
              </XStack>
              <XStack
                width={44}
                height={44}
                alignItems="center"
                justifyContent="center"
                transition="quickest"
                pressStyle={{ opacity: 0.55, scale: 0.88 }}
                onPress={() => {
                  void shareTrack(track);
                }}>
                <Ionicons name="share-social-outline" size={25} color={PLAYER_COLORS.icon} />
              </XStack>
            </XStack>

            {/* 进度条 */}
            <YStack paddingHorizontal={26} marginBottom={compact ? 6 : 10}>
              <PlaybackProgress />
            </YStack>

            {/* 播放控制 */}
            <XStack
              alignItems="center"
              justifyContent="space-between"
              paddingHorizontal={compact ? 30 : 38}
              paddingBottom={compact ? 2 : 6}>
              <XStack
                width={44}
                height={44}
                alignItems="center"
                justifyContent="center"
                transition="quickest"
                pressStyle={{ opacity: 0.55, scale: 0.9 }}
                onPress={() => playerActions.cycleMode()}>
                <MaterialCommunityIcons name={MODE_ICON[mode]} size={25} color={PLAYER_COLORS.iconMuted} />
              </XStack>

              <XStack
                width={54}
                height={54}
                alignItems="center"
                justifyContent="center"
                transition="quickest"
                pressStyle={{ opacity: 0.55, scale: 0.88 }}
                onPress={() => playerActions.previous()}>
                <Ionicons name="play-skip-back" size={34} color={PLAYER_COLORS.text} />
              </XStack>

              <RNView
                style={[
                  styles.playButton,
                  { width: compact ? 68 : 78, height: compact ? 68 : 78, borderRadius: (compact ? 68 : 78) / 2 },
                ]}>
                <XStack
                  flex={1}
                  alignItems="center"
                  justifyContent="center"
                  transition="quickest"
                  pressStyle={{ scale: 0.94, opacity: 0.85 }}
                  onPress={() => playerActions.toggle()}>
                  {busy ? (
                    <Spinner size="small" color="#FFFFFF" />
                  ) : (
                    <Ionicons
                      name={playing ? 'pause' : 'play'}
                      size={compact ? 30 : 34}
                      color={PLAYER_COLORS.text}
                      style={playing ? undefined : { marginLeft: 4 }}
                    />
                  )}
                </XStack>
              </RNView>

              <XStack
                width={54}
                height={54}
                alignItems="center"
                justifyContent="center"
                transition="quickest"
                pressStyle={{ opacity: 0.55, scale: 0.88 }}
                onPress={() => playerActions.next()}>
                <Ionicons name="play-skip-forward" size={34} color={PLAYER_COLORS.text} />
              </XStack>

              <XStack
                width={44}
                height={44}
                alignItems="center"
                justifyContent="center"
                transition="quickest"
                pressStyle={{ opacity: 0.55, scale: 0.9 }}
                onPress={() => setQueueOpen(true)}>
                <MaterialCommunityIcons name="playlist-music" size={27} color={PLAYER_COLORS.iconMuted} />
              </XStack>
            </XStack>
          </YStack>

          <YStack width={width} flex={1} paddingTop={8}>
            {lyricsMounted ? (
              <LyricsView
                lines={lyrics}
                status={lyricsStatus}
                onSeekLine={handleSeekLine}
                onRetry={() => void playerActions.loadLyrics()}
                activeColor="#FFFFFF"
                inactiveColor="rgba(255, 255, 255, 0.45)"
                topFadeColor="#17171A"
                showTranslation={showTranslation}
              />
            ) : null}
          </YStack>
        </ScrollView>
      </YStack>

      <QueueSheet open={queueOpen} onOpenChange={setQueueOpen} />
      <SoundEffectSheet open={soundEffectOpen} onOpenChange={setSoundEffectOpen} />
      <TrackActionsSheet
        open={actionsOpen}
        onOpenChange={setActionsOpen}
        track={track}
        initialView="pick"
      />
      <ToastHost />
    </View>
  );
}

const styles = StyleSheet.create({
  coverCard: {
    position: 'absolute',
    overflow: 'hidden',
    transform: [{ rotate: '-6deg' }],
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.42,
    shadowRadius: 22,
    elevation: 14,
    backgroundColor: '#252528',
  },
  vinylWrap: {
    position: 'absolute',
    zIndex: 2,
  },
  vinyl: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 12 },
    shadowOpacity: 0.45,
    shadowRadius: 24,
    elevation: 16,
    backgroundColor: '#1B1B1E',
  },
  playButton: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.10)',
    borderWidth: 1.5,
    borderColor: 'rgba(255, 255, 255, 0.5)',
  },
});
