import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import * as SecureStore from 'expo-secure-store';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  BackHandler,
  Image,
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
import { Sheet, Slider, Text, View, XStack, YStack } from 'tamagui';

import { Artwork } from '@/components/ui/artwork';
import { LyricsView } from '@/components/ui/lyrics-view';
import { QueueSheet } from '@/components/ui/queue-sheet';
import { SoundEffectSheet } from '@/components/ui/sound-effect-sheet';
import { showToast, ToastHost } from '@/components/ui/toast';
import { findActiveLyricIndex } from '@/features/player/lyrics';
import { playerActions, usePlayer, usePlayerProgress, usePlayerProgressSelector } from '@/features/player/store';
import type { PlayMode, PlayerTrack } from '@/features/player/types';
import { confirmQQLikeToggle } from '@/features/qq/like-action';
import { useIsQQLiked } from '@/features/qq/likes';
import {
  addQQSongToPlaylist,
  fetchQQUserPlaylists,
  hydrateQQAccount,
  type QQUserPlaylist,
} from '@/features/qq/qq-api';
import { formatClock } from '@/lib/format';
import { shareTrack } from '@/lib/share';

const ACCENT = '#D6453F';
const MODE_ICON: Record<PlayMode, 'repeat' | 'repeat-once' | 'shuffle-variant'> = {
  sequence: 'repeat',
  shuffle: 'shuffle-variant',
  single: 'repeat-once',
};

const PLAYER_COLORS = {
  text: '#FFFFFF',
  textSecondary: 'rgba(255, 255, 255, 0.72)',
  textTertiary: 'rgba(255, 255, 255, 0.42)',
  icon: 'rgba(255, 255, 255, 0.92)',
  iconMuted: 'rgba(255, 255, 255, 0.66)',
  track: 'rgba(255, 255, 255, 0.22)',
  tagSurface: 'rgba(255, 255, 255, 0.10)',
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

  const labelSize = Math.round(size * 0.67);

  return (
    <Animated.View
      style={[
        styles.vinyl,
        { width: size, height: size, borderRadius: size / 2 },
        spinStyle,
      ]}>
      <LinearGradient
        colors={['#434347', '#1B1B1E', '#0C0C0E', '#2D2D31', '#161619']}
        locations={[0, 0.34, 0.56, 0.78, 1]}
        start={{ x: 0.1, y: 0 }}
        end={{ x: 0.9, y: 1 }}
        style={[StyleSheet.absoluteFill, { borderRadius: size / 2 }]}
      />
      {[0.9, 0.8, 0.71, 0.62].map((ratio) => (
        <RNView
          key={ratio}
          style={{
            position: 'absolute',
            width: size * ratio,
            height: size * ratio,
            borderRadius: (size * ratio) / 2,
            borderWidth: StyleSheet.hairlineWidth,
            borderColor: 'rgba(255, 255, 255, 0.08)',
          }}
        />
      ))}
      <RNView
        style={{
          width: labelSize,
          height: labelSize,
          borderRadius: labelSize / 2,
          overflow: 'hidden',
          borderWidth: 2,
          borderColor: 'rgba(255, 255, 255, 0.14)',
          backgroundColor: '#1C1C1F',
        }}>
        <Artwork uri={coverUrl} size={labelSize} circle />
      </RNView>
      <LinearGradient
        colors={['rgba(255, 255, 255, 0.16)', 'transparent', 'transparent', 'rgba(0, 0, 0, 0.3)']}
        locations={[0, 0.28, 0.7, 1]}
        start={{ x: 0, y: 0 }}
        end={{ x: 1, y: 1 }}
        pointerEvents="none"
        style={[StyleSheet.absoluteFill, { borderRadius: size / 2 }]}
      />
    </Animated.View>
  );
}

function Tonearm({ size }: { size: number }) {
  const armLength = Math.round(size * 0.44);
  return (
    <RNView pointerEvents="none" style={[styles.tonearmWrap, { width: size + 70, height: size + 20 }]}>
      <RNView style={[styles.tonearmPivot, { right: 6, top: 2 }]} />
      <RNView
        style={[
          styles.tonearmBar,
          {
            height: armLength,
            right: 20,
            top: 10,
            transform: [{ rotate: '26deg' }],
          },
        ]}
      />
      <RNView style={[styles.tonearmHead, { right: 2, top: armLength - 2 }]} />
    </RNView>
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
          <Slider.TrackActive backgroundColor={ACCENT} />
        </Slider.Track>
        <Slider.Thumb
          index={0}
          size={11}
          circular
          backgroundColor={ACCENT}
          pressStyle={{ scale: 1.25, backgroundColor: '#E85B55' }}
          hoverStyle={{ backgroundColor: '#E85B55' }}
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

function PlayerMoreSheet({
  open,
  onOpenChange,
  track,
  liked,
  onToggleLike,
  onOpenQueue,
  onOpenArtist,
  onOpenAlbum,
  onAddToPlaylist,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  track: PlayerTrack;
  liked: boolean;
  onToggleLike: () => void;
  onOpenQueue: () => void;
  onOpenArtist?: () => void;
  onOpenAlbum?: () => void;
  onAddToPlaylist: () => void;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();

  function row(icon: React.ReactNode, label: string, onPress: () => void) {
    return (
      <XStack
        alignItems="center"
        gap={14}
        paddingVertical={14}
        paddingHorizontal={16}
        borderRadius={14}
        pressStyle={{ opacity: 0.6, backgroundColor: 'rgba(255,255,255,0.08)' }}
        onPress={() => {
          onOpenChange(false);
          onPress();
        }}>
        <RNView style={{ width: 26, alignItems: 'center' }}>{icon}</RNView>
        <Text flex={1} color="#FFFFFF" fontSize={15} fontWeight="600">
          {label}
        </Text>
      </XStack>
    );
  }

  return (
    <Sheet modal open={open} onOpenChange={onOpenChange} snapPointsMode="fit" dismissOnSnapToBottom zIndex={120000}>
      <Sheet.Overlay transition="quick" backgroundColor="rgba(0,0,0,0.5)" enterStyle={{ opacity: 0 }} exitStyle={{ opacity: 0 }} />
      <Sheet.Handle backgroundColor="rgba(255,255,255,0.25)" width={40} alignSelf="center" />
      <Sheet.Frame backgroundColor="#1C1B1E" borderTopLeftRadius={26} borderTopRightRadius={26} paddingTop="$3" paddingHorizontal="$4" paddingBottom={Math.max(insets.bottom, 16) + 8}>
        <YStack gap={10}>
          <XStack alignItems="center" gap={12} paddingHorizontal={8} paddingBottom={8}>
            <Artwork uri={track.coverUrl} size={46} radius={10} />
            <YStack flex={1}>
              <Text color="#FFFFFF" fontSize={15} fontWeight="700" numberOfLines={1}>
                {track.title}
              </Text>
              <Text color="rgba(255,255,255,0.55)" fontSize={12} numberOfLines={1} marginTop={2}>
                {track.artist || '未知歌手'}
              </Text>
            </YStack>
          </XStack>
          {row(
            <Ionicons name={liked ? 'heart' : 'heart-outline'} size={23} color={liked ? '#FF5C5C' : '#FFFFFF'} />,
            liked ? '取消喜欢' : '喜欢这首歌',
            onToggleLike,
          )}
          {row(
            <Ionicons name="add-circle-outline" size={23} color="#FFFFFF" />,
            '添加到歌单',
            onAddToPlaylist,
          )}
          {onOpenArtist
            ? row(
                <Ionicons name="person-outline" size={22} color="#FFFFFF" />,
                '查看歌手',
                onOpenArtist,
              )
            : null}
          {onOpenAlbum
            ? row(
                <Ionicons name="disc-outline" size={22} color="#FFFFFF" />,
                '查看专辑',
                onOpenAlbum,
              )
            : null}
          {row(
            <Ionicons name="share-social-outline" size={22} color="#FFFFFF" />,
            '分享歌曲',
            () => {
              void shareTrack(track);
            },
          )}
          {row(
            <MaterialCommunityIcons name="playlist-music" size={24} color="#FFFFFF" />,
            '查看播放队列',
            onOpenQueue,
          )}
          {row(
            <Ionicons name="heart" size={22} color="#FF5C5C" />,
            '打开我喜欢的音乐',
            () => router.push('/qq-likes'),
          )}
        </YStack>
      </Sheet.Frame>
    </Sheet>
  );
}

function PlaylistPickerSheet({
  open,
  onOpenChange,
  track,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  track: PlayerTrack;
}) {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [loading, setLoading] = useState(false);
  const [items, setItems] = useState<QQUserPlaylist[]>([]);
  const [error, setError] = useState('');
  const [needLogin, setNeedLogin] = useState(false);
  const [adding, setAdding] = useState(false);

  useEffect(() => {
    if (!open) return;
    let active = true;
    setLoading(true);
    setError('');
    setNeedLogin(false);
    setItems([]);
    setAdding(false);
    void hydrateQQAccount()
      .then((account) => {
        if (!active) return;
        if (!account) {
          setNeedLogin(true);
          setError('请先登录 QQ 音乐');
          setLoading(false);
          return;
        }
        return fetchQQUserPlaylists()
          .then((list) => {
            if (active) setItems(list);
          })
          .catch((err: unknown) => {
            if (active) setError(err instanceof Error && err.message ? err.message : '歌单加载失败');
          })
          .finally(() => {
            if (active) setLoading(false);
          });
      })
      .catch(() => {
        if (active) {
          setError('登录状态读取失败');
          setLoading(false);
        }
      });
    return () => {
      active = false;
    };
  }, [open]);

  const handlePick = (playlist: QQUserPlaylist) => {
    if (adding) return;
    Alert.alert(
      '添加到歌单',
      `确定将《${track.title}》添加到「${playlist.title}」？`,
      [
        { text: '取消', style: 'cancel' },
        {
          text: '添加',
          onPress: () => {
            setAdding(true);
            void addQQSongToPlaylist(playlist.id, playlist.dirid ?? 0, track)
              .then(() => {
                showToast(`已添加到「${playlist.title}」`);
                onOpenChange(false);
              })
              .catch((err: unknown) => {
                Alert.alert('添加失败', err instanceof Error && err.message ? err.message : '请稍后重试');
              })
              .finally(() => setAdding(false));
          },
        },
      ]
    );
  };

  return (
    <Sheet modal open={open} onOpenChange={onOpenChange} snapPointsMode="fit" dismissOnSnapToBottom zIndex={130000}>
      <Sheet.Overlay transition="quick" backgroundColor="rgba(0,0,0,0.5)" enterStyle={{ opacity: 0 }} exitStyle={{ opacity: 0 }} />
      <Sheet.Handle backgroundColor="rgba(255,255,255,0.25)" width={40} alignSelf="center" />
      <Sheet.Frame backgroundColor="#1C1B1E" borderTopLeftRadius={26} borderTopRightRadius={26} paddingTop="$3" paddingHorizontal="$4" paddingBottom={Math.max(insets.bottom, 16) + 8}>
        <Text color="#FFFFFF" fontSize={16} fontWeight="700" paddingHorizontal={8} paddingBottom={10}>
          添加到歌单
        </Text>
        {loading ? (
          <XStack alignItems="center" justifyContent="center" gap={10} paddingVertical={30}>
            <ActivityIndicator color="#FFFFFF" size="small" />
            <Text color="rgba(255,255,255,0.6)" fontSize={13}>
              正在加载你的歌单…
            </Text>
          </XStack>
        ) : error && needLogin ? (
          <YStack alignItems="center" gap={12} paddingVertical={22}>
            <Text color="rgba(255,255,255,0.65)" fontSize={13}>
              {error}
            </Text>
            <XStack
              height={36}
              paddingHorizontal={20}
              borderRadius={18}
              alignItems="center"
              backgroundColor={ACCENT}
              pressStyle={{ opacity: 0.8 }}
              onPress={() => {
                onOpenChange(false);
                router.push('/qq-login');
              }}>
              <Text color="#FFFFFF" fontSize={13} fontWeight="700">
                去登录
              </Text>
            </XStack>
          </YStack>
        ) : error ? (
          <Text color="rgba(255,255,255,0.6)" fontSize={13} textAlign="center" paddingVertical={30}>
            {error}
          </Text>
        ) : !items.length ? (
          <YStack alignItems="center" gap={10} paddingVertical={24}>
            <Text color="rgba(255,255,255,0.6)" fontSize={13}>
              还没有歌单，先去「我的歌单」新建一个吧
            </Text>
            <XStack
              height={34}
              paddingHorizontal={18}
              borderRadius={17}
              alignItems="center"
              backgroundColor={ACCENT}
              pressStyle={{ opacity: 0.8 }}
              onPress={() => {
                onOpenChange(false);
                router.push('/qq-playlists');
              }}>
              <Text color="#FFFFFF" fontSize={13} fontWeight="700">
                去新建歌单
              </Text>
            </XStack>
          </YStack>
        ) : (
          <RNView style={{ maxHeight: 340 }}>
            <ScrollView showsVerticalScrollIndicator={false}>
              {items.map((item) => (
                <XStack
                  key={item.id}
                  alignItems="center"
                  gap={12}
                  paddingVertical={9}
                  paddingHorizontal={6}
                  borderRadius={12}
                  pressStyle={{ opacity: 0.6, backgroundColor: 'rgba(255,255,255,0.08)' }}
                  onPress={() => handlePick(item)}>
                  <Artwork uri={item.coverUrl} size={44} radius={8} />
                  <YStack flex={1}>
                    <Text color="#FFFFFF" fontSize={14.5} fontWeight="600" numberOfLines={1}>
                      {item.title}
                    </Text>
                    <Text color="rgba(255,255,255,0.5)" fontSize={11.5} marginTop={3}>
                      {item.songCount} 首歌曲
                    </Text>
                  </YStack>
                  {adding ? <ActivityIndicator size="small" color="#FFFFFF" /> : null}
                </XStack>
              ))}
            </ScrollView>
          </RNView>
        )}
      </Sheet.Frame>
    </Sheet>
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
  const [lyricsMounted, setLyricsMounted] = useState(false);
  const [showTranslation, setShowTranslation] = useState(true);
  const [playlistPickerOpen, setPlaylistPickerOpen] = useState(false);
  const pagerRef = useRef<ScrollView>(null);

  const { track, playing, loading, buffering, mode, error, lyrics, lyricsStatus } = player;
  const liked = useIsQQLiked(track);
  const lyricIndex = usePlayerProgressSelector(({ positionMs }) =>
    findActiveLyricIndex(lyrics, positionMs + 240),
  );

  useEffect(() => {
    SecureStore.getItemAsync('player_show_translation')
      .then((value) => {
        if (value === '0') setShowTranslation(false);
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
    if (track?.hash) void playerActions.loadLyrics();
  }, [track?.hash]);

  useEffect(() => {
    if (pageIndex === 1) void playerActions.loadLyrics();
  }, [pageIndex, track?.hash]);

  useEffect(() => {
    const subscription = BackHandler.addEventListener('hardwareBackPress', () => {
      router.dismiss();
      return true;
    });
    return () => subscription.remove();
  }, [router]);

  function handleToggleLike() {
    if (!track) return;
    void confirmQQLikeToggle(track);
  }

  function openArtistPage() {
    if (!track?.artistMid) return;
    const name = track.artist.split('/')[0] || track.artist || '歌手';
    router.push(
      `/qq-artist/${encodeURIComponent(track.artistMid)}?name=${encodeURIComponent(name)}`
    );
  }

  function openAlbumPage() {
    if (!track?.albumMid) return;
    const cover = track.coverUrl ? `&cover=${encodeURIComponent(track.coverUrl)}` : '';
    router.push(
      `/qq-album/${encodeURIComponent(track.albumMid)}?name=${encodeURIComponent(track.album || '专辑')}&artist=${encodeURIComponent(track.artist || '')}${cover}`
    );
  }

  const compact = height < 740;
  const vinylSize = Math.round(Math.min(width * 0.68, compact ? 232 : 286));
  const busy = loading || buffering;

  function handlePagerScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const nextIndex = Math.round(event.nativeEvent.contentOffset.x / width);
    if (nextIndex !== pageIndex) setPageIndex(nextIndex);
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
      <View flex={1} alignItems="center" justifyContent="center" gap={16} backgroundColor="#111012" paddingTop={insets.top}>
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
      </View>
    );
  }

  const activeLineIndex = Math.max(0, lyricIndex);
  const activeLine = lyrics[activeLineIndex];
  const nextLine = lyrics[activeLineIndex + 1];

  return (
    <View flex={1} backgroundColor="#0E0D0F">
      <StatusBar style="light" />
      {track.coverUrl ? (
        <Image
          source={{ uri: track.coverUrl }}
          blurRadius={42}
          resizeMode="cover"
          style={StyleSheet.absoluteFill}
        />
      ) : null}
      <LinearGradient
        colors={['rgba(22,10,12,0.58)', 'rgba(16,10,12,0.82)', 'rgba(9,9,11,0.96)']}
        locations={[0, 0.5, 1]}
        style={StyleSheet.absoluteFill}
      />

      <YStack flex={1} paddingTop={insets.top + 2} paddingBottom={Math.max(insets.bottom, 12) + 6}>
        {/* 顶栏：收起 + 歌名歌手 + 译/音效/更多 */}
        <XStack height={52} alignItems="center" paddingHorizontal={8}>
          <XStack
            width={42}
            height={42}
            borderRadius={21}
            alignItems="center"
            justifyContent="center"
            pressStyle={{ opacity: 0.6, scale: 0.92 }}
            onPress={() => router.dismiss()}>
            <Ionicons name="chevron-down" size={28} color={PLAYER_COLORS.icon} />
          </XStack>

          <YStack flex={1} alignItems="center" paddingHorizontal={4}>
            <Text color="#FFFFFF" fontSize={16} fontWeight="700" numberOfLines={1} textAlign="center">
              {track.title}
            </Text>
            <Text color="rgba(255,255,255,0.62)" fontSize={11.5} numberOfLines={1} marginTop={2}>
              {track.artist || '未知歌手'}
            </Text>
          </YStack>

          <XStack alignItems="center">
            <Pressable
              onPress={toggleTranslation}
              style={[
                styles.headerIcon,
                showTranslation ? { backgroundColor: 'rgba(255,255,255,0.16)', borderRadius: 18 } : null,
              ]}>
              <Text
                color={showTranslation ? '#FFFFFF' : PLAYER_COLORS.textTertiary}
                fontSize={13.5}
                fontWeight="700">
                译
              </Text>
            </Pressable>
            <Pressable onPress={() => setSoundEffectOpen(true)} style={styles.headerIcon}>
              <MaterialCommunityIcons name="tune-variant" size={22} color={PLAYER_COLORS.icon} />
            </Pressable>
            <Pressable onPress={() => setActionsOpen(true)} style={styles.headerIcon}>
              <Ionicons name="ellipsis-horizontal" size={23} color={PLAYER_COLORS.icon} />
            </Pressable>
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
          <YStack width={width} flex={1} paddingTop={compact ? 6 : 16}>
            {/* 黑胶唱片 + 唱针 */}
            <YStack alignItems="center" justifyContent="center" height={vinylSize + (compact ? 22 : 34)}>
              <View style={{ width: vinylSize + 70, height: vinylSize + 20, alignItems: 'center', justifyContent: 'center' }}>
                <Pressable onPress={openLyricsPage}>
                  <SpinningVinyl coverUrl={track.coverUrl} playing={playing} size={vinylSize} />
                </Pressable>
                <Tonearm size={vinylSize} />
              </View>
            </YStack>

            {/* 歌词预览 */}
            <YStack
              flex={1}
              alignItems="center"
              justifyContent="center"
              paddingHorizontal={32}
              gap={5}
              minHeight={compact ? 64 : 78}
              pressStyle={{ opacity: 0.75 }}
              onPress={openLyricsPage}>
              {lyrics.length && activeLine ? (
                <>
                  <Text color="#FFFFFF" fontSize={compact ? 16.5 : 18} fontWeight="700" textAlign="center" numberOfLines={1}>
                    {activeLine.text}
                  </Text>
                  {showTranslation && (activeLine.translation || activeLine.transliteration) ? (
                    <Text
                      color="rgba(255,255,255,0.6)"
                      fontSize={compact ? 11.5 : 12.5}
                      textAlign="center"
                      numberOfLines={1}>
                      {activeLine.translation || activeLine.transliteration}
                    </Text>
                  ) : null}
                  {nextLine ? (
                    <Text
                      color="rgba(255,255,255,0.34)"
                      fontSize={compact ? 14 : 15.5}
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
              {error ? (
                <XStack
                  alignItems="center"
                  gap={5}
                  marginTop={2}
                  paddingHorizontal={10}
                  paddingVertical={5}
                  borderRadius={999}
                  backgroundColor={PLAYER_COLORS.dangerSoft}>
                  <Ionicons name="alert-circle" size={12} color={PLAYER_COLORS.danger} />
                  <Text color={PLAYER_COLORS.danger} fontSize={11} numberOfLines={1}>
                    {error}
                  </Text>
                </XStack>
              ) : null}
            </YStack>

            {/* 功能按钮行 */}
            <XStack
              alignItems="center"
              justifyContent="space-around"
              paddingHorizontal={compact ? 28 : 38}
              marginBottom={compact ? 4 : 10}>
              <Pressable onPress={() => setSoundEffectOpen(true)} style={styles.actionButton}>
                <MaterialCommunityIcons name="tune-variant" size={25} color={PLAYER_COLORS.icon} />
              </Pressable>
              <Pressable onPress={handleToggleLike} style={styles.actionButton}>
                <Ionicons
                  name={liked ? 'heart' : 'heart-outline'}
                  size={28}
                  color={liked ? '#FF5C5C' : PLAYER_COLORS.icon}
                />
              </Pressable>
              <Pressable
                onPress={() => {
                  void shareTrack(track);
                }}
                style={styles.actionButton}>
                <Ionicons name="share-social-outline" size={24} color={PLAYER_COLORS.icon} />
              </Pressable>
              <Pressable onPress={() => setActionsOpen(true)} style={styles.actionButton}>
                <Ionicons name="ellipsis-horizontal" size={24} color={PLAYER_COLORS.icon} />
              </Pressable>
            </XStack>

            {/* 进度条 */}
            <YStack paddingHorizontal={26} marginBottom={compact ? 4 : 8}>
              <PlaybackProgress />
            </YStack>

            {/* 播放控制 */}
            <XStack
              alignItems="center"
              justifyContent="space-between"
              paddingHorizontal={compact ? 28 : 36}
              paddingBottom={compact ? 2 : 6}>
              <Pressable onPress={() => playerActions.cycleMode()} style={styles.controlButton}>
                <MaterialCommunityIcons name={MODE_ICON[mode]} size={24} color={PLAYER_COLORS.iconMuted} />
              </Pressable>

              <Pressable onPress={() => playerActions.previous()} style={styles.controlButton}>
                <Ionicons name="play-skip-back" size={32} color={PLAYER_COLORS.text} />
              </Pressable>

              <Pressable
                onPress={() => playerActions.toggle()}
                style={[
                  styles.playButton,
                  {
                    width: compact ? 66 : 74,
                    height: compact ? 66 : 74,
                    borderRadius: (compact ? 66 : 74) / 2,
                  },
                  busy ? { opacity: 0.75 } : null,
                ]}>
                <Ionicons
                  name={playing ? 'pause' : 'play'}
                  size={compact ? 30 : 34}
                  color="#FFFFFF"
                  style={playing ? undefined : { marginLeft: 4 }}
                />
              </Pressable>

              <Pressable onPress={() => playerActions.next()} style={styles.controlButton}>
                <Ionicons name="play-skip-forward" size={32} color={PLAYER_COLORS.text} />
              </Pressable>

              <Pressable onPress={() => setQueueOpen(true)} style={styles.controlButton}>
                <MaterialCommunityIcons name="playlist-music" size={26} color={PLAYER_COLORS.iconMuted} />
              </Pressable>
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
                inactiveColor="rgba(255, 255, 255, 0.42)"
                topFadeColor="#161013"
                showTranslation={showTranslation}
              />
            ) : null}
          </YStack>
        </ScrollView>
      </YStack>

      <QueueSheet open={queueOpen} onOpenChange={setQueueOpen} />
      <SoundEffectSheet open={soundEffectOpen} onOpenChange={setSoundEffectOpen} />
      <PlayerMoreSheet
        open={actionsOpen}
        onOpenChange={setActionsOpen}
        track={track}
        liked={liked}
        onToggleLike={handleToggleLike}
        onOpenQueue={() => setQueueOpen(true)}
        onOpenArtist={track.artistMid ? openArtistPage : undefined}
        onOpenAlbum={track.albumMid ? openAlbumPage : undefined}
        onAddToPlaylist={() => setPlaylistPickerOpen(true)}
      />
      <PlaylistPickerSheet
        open={playlistPickerOpen}
        onOpenChange={setPlaylistPickerOpen}
        track={track}
      />
      <ToastHost />
    </View>
  );
}

const styles = StyleSheet.create({
  headerIcon: { width: 38, height: 38, alignItems: 'center', justifyContent: 'center' },
  vinyl: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 14 },
    shadowOpacity: 0.55,
    shadowRadius: 26,
    elevation: 18,
    backgroundColor: '#121214',
  },
  tonearmWrap: { position: 'absolute', right: -26, top: -2 },
  tonearmPivot: {
    position: 'absolute',
    width: 26,
    height: 26,
    borderRadius: 13,
    backgroundColor: 'rgba(255,255,255,0.14)',
    borderWidth: 4,
    borderColor: '#E8E1E1',
  },
  tonearmBar: {
    position: 'absolute',
    width: 5,
    borderRadius: 3,
    backgroundColor: '#E8E1E1',
  },
  tonearmHead: {
    position: 'absolute',
    width: 16,
    height: 12,
    borderRadius: 3,
    backgroundColor: '#E8E1E1',
    transform: [{ rotate: '26deg' }],
  },
  actionButton: {
    width: 46,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  controlButton: {
    width: 46,
    height: 46,
    alignItems: 'center',
    justifyContent: 'center',
  },
  playButton: {
    alignItems: 'center',
    justifyContent: 'center',
    backgroundColor: ACCENT,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.35,
    shadowRadius: 12,
    elevation: 8,
  },
});
