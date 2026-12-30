import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { startTransition, useEffect, useRef, useState } from 'react';
import {
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  useWindowDimensions,
  View as RNView,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Spinner, Text, View, XStack, YStack } from 'tamagui';

import { Artwork } from '@/components/ui/artwork';
import { RankCard } from '@/components/ui/rank-card';
import { showToast } from '@/components/ui/toast';
import { MaxContentWidth } from '@/constants/theme';
import { loadHomeData, type HomeData, type HomePlaylist, type HomeSong } from '@/features/home/load-home-data';
import { libraryActions, useLikedMap } from '@/features/library/store';
import { playerActions, usePlayer } from '@/features/player/store';
import type { PlayerTrack } from '@/features/player/types';
import { useDockContentInset } from '@/hooks/use-dock-inset';
import { usePalette } from '@/hooks/use-palette';
import { formatApiError } from '@/lib/api-parse';

type TopTab = 'recommend' | 'library';
type SheetKind = 'rank' | 'playlist' | null;

type ScreenState = {
  homeData: HomeData | null;
  initialLoading: boolean;
  refreshing: boolean;
  errorMessage: string;
};

const TOP_TABS: { key: TopTab; label: string }[] = [
  { key: 'recommend', label: '推荐' },
  { key: 'library', label: '乐库' },
];

function FeatureCard({
  title,
  subtitle,
  coverUrl,
  width,
  onPress,
}: {
  title: string;
  subtitle: string;
  coverUrl: string | null;
  width: number;
  onPress: () => void;
}) {
  const palette = usePalette();
  const height = Math.round(width * 1.55);

  return (
    <Pressable
      onPress={onPress}
      style={({ pressed }) => [
        styles.featureCard,
        { width, height, backgroundColor: palette.card, opacity: pressed ? 0.82 : 1 },
      ]}>
      {coverUrl ? (
        <Image source={{ uri: coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={200} />
      ) : (
        <LinearGradient
          colors={[palette.gradientStart, palette.gradientEnd]}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={StyleSheet.absoluteFill}
        />
      )}
      <LinearGradient
        colors={['rgba(0,0,0,0.02)', 'rgba(0,0,0,0.28)', 'rgba(0,0,0,0.78)']}
        locations={[0, 0.45, 1]}
        style={StyleSheet.absoluteFill}
      />
      <YStack position="absolute" left={10} right={10} bottom={10} gap={3}>
        <Text color="#FFFFFF" fontSize={17} fontWeight="800" numberOfLines={1}>
          {title}
        </Text>
        <XStack alignItems="center" gap={5}>
          <Text flex={1} color="rgba(255,255,255,0.82)" fontSize={11.5} numberOfLines={1}>
            {subtitle}
          </Text>
          <Ionicons name="play" size={14} color="#FFFFFF" />
        </XStack>
      </YStack>
    </Pressable>
  );
}

function HomeSongRow({
  song,
  active,
  liked,
  onPress,
  onLike,
}: {
  song: HomeSong;
  active: boolean;
  liked: boolean;
  onPress: () => void;
  onLike: () => void;
}) {
  const palette = usePalette();
  const tag =
    song.note &&
    !/^[\d.\-]+$/.test(song.note) &&
    !/(VIP|vip|会员|免费|¥|开通|限免)/.test(song.note)
      ? song.note
      : '';

  return (
    <XStack
      alignItems="center"
      gap={12}
      paddingVertical={8}
      transition="quickest"
      pressStyle={{ opacity: 0.68 }}
      onPress={onPress}>
      <Artwork uri={song.coverUrl} size={56} radius={14} />
      <YStack flex={1} gap={4}>
        <XStack alignItems="center" gap={6}>
          <Text
            flexShrink={1}
            color={active ? palette.accent : palette.text}
            fontSize={16.5}
            fontWeight="700"
            numberOfLines={1}>
            {song.title}
          </Text>
          {tag ? (
            <Text
              color={palette.accent}
              backgroundColor={palette.accentSoft}
              fontSize={10}
              fontWeight="600"
              paddingHorizontal={6}
              paddingVertical={2}
              borderRadius={6}
              numberOfLines={1}
              overflow="hidden"
              maxWidth={110}>
              {tag}
            </Text>
          ) : null}
        </XStack>
        <Text color={palette.textSecondary} fontSize={13} numberOfLines={1}>
          {song.artist || '未知歌手'}
        </Text>
      </YStack>
      <Pressable
        hitSlop={10}
        onPress={(event) => {
          event.stopPropagation();
          onLike();
        }}
        style={styles.heartButton}>
        <Ionicons
          name={liked ? 'heart' : 'heart-outline'}
          size={23}
          color={liked ? palette.danger : palette.textSecondary}
        />
      </Pressable>
    </XStack>
  );
}

function PlaylistTile({
  playlist,
  width,
  onPress,
}: {
  playlist: HomePlaylist;
  width: number;
  onPress: () => void;
}) {
  const palette = usePalette();

  return (
    <YStack
      width={width}
      gap={8}
      transition="quickest"
      pressStyle={{ opacity: 0.75, scale: 0.98 }}
      onPress={onPress}>
      <RNView style={[styles.playlistCover, { width, height: width, backgroundColor: palette.card }]}>
        <Artwork uri={playlist.coverUrl} radius={18} />
        <LinearGradient
          colors={['transparent', 'rgba(0,0,0,0.58)']}
          style={StyleSheet.absoluteFill}
          pointerEvents="none"
        />
        <XStack position="absolute" left={9} right={8} bottom={8} alignItems="center" gap={6}>
          <Text flex={1} color="#FFFFFF" fontSize={12.5} fontWeight="700" numberOfLines={1}>
            {playlist.playCountText || '精选歌单'}
          </Text>
          <Ionicons name="play" size={13} color="#FFFFFF" />
        </XStack>
      </RNView>
      <Text color={palette.text} fontSize={13.5} fontWeight="600" lineHeight={18} numberOfLines={2}>
        {playlist.title}
      </Text>
    </YStack>
  );
}

function EditorPickCard({
  playlist,
  width,
  onPress,
}: {
  playlist: HomePlaylist;
  width: number;
  onPress: () => void;
}) {
  const palette = usePalette();

  return (
    <YStack
      width={width}
      borderRadius={18}
      overflow="hidden"
      backgroundColor={palette.card}
      transition="quickest"
      pressStyle={{ opacity: 0.78, scale: 0.98 }}
      onPress={onPress}>
      <Artwork uri={playlist.coverUrl} radius={0} />
      <YStack padding={9} gap={7}>
        <Text color={palette.text} fontSize={12.5} fontWeight="700" lineHeight={17} numberOfLines={2}>
          {playlist.title}
        </Text>
        <XStack alignItems="center" gap={5}>
          <Text
            color={palette.textSecondary}
            backgroundColor={palette.cardAlt}
            fontSize={10}
            fontWeight="600"
            paddingHorizontal={5}
            paddingVertical={2}
            borderRadius={5}
            overflow="hidden">
            {playlist.playCountText || '精选'}
          </Text>
          <Text
            color={palette.textSecondary}
            backgroundColor={palette.cardAlt}
            fontSize={10}
            fontWeight="600"
            paddingHorizontal={5}
            paddingVertical={2}
            borderRadius={5}
            overflow="hidden">
            歌单
          </Text>
        </XStack>
      </YStack>
    </YStack>
  );
}

function HomeSongCard({
  song,
  active,
  width,
  onPress,
}: {
  song: HomeSong;
  active: boolean;
  width: number;
  onPress: () => void;
}) {
  const palette = usePalette();

  return (
    <YStack
      width={width}
      gap={8}
      padding={8}
      borderRadius={18}
      backgroundColor={active ? palette.accentSoft : palette.card}
      borderWidth={StyleSheet.hairlineWidth}
      borderColor={active ? palette.accentBorder : palette.border}
      transition="quickest"
      pressStyle={{ opacity: 0.75, scale: 0.98 }}
      onPress={onPress}>
      <Artwork uri={song.coverUrl} radius={14} />
      <YStack gap={3} paddingHorizontal={2}>
        <Text color={active ? palette.accent : palette.text} fontSize={13.5} fontWeight="700" numberOfLines={1}>
          {song.title}
        </Text>
        <Text color={palette.textSecondary} fontSize={12} numberOfLines={1}>
          {song.artist || '未知歌手'}
        </Text>
      </YStack>
    </YStack>
  );
}

function QuickEntry({
  icon,
  label,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  onPress: () => void;
}) {
  const palette = usePalette();

  return (
    <YStack alignItems="center" gap={7} flex={1} pressStyle={{ opacity: 0.65 }} onPress={onPress}>
      <RNView style={[styles.quickIcon, { backgroundColor: palette.card }]}>
        <Ionicons name={icon} size={23} color={palette.textSecondary} />
      </RNView>
      <Text color={palette.textSecondary} fontSize={12.5} fontWeight="600">
        {label}
      </Text>
    </YStack>
  );
}

export default function HomeScreen() {
  const palette = usePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const dockInset = useDockContentInset();
  const { width } = useWindowDimensions();
  const { track } = usePlayer();
  const likedMap = useLikedMap();
  const requestIdRef = useRef(0);
  const scrollRef = useRef<ScrollView>(null);
  const [topTab, setTopTab] = useState<TopTab>('recommend');
  const [sheet, setSheet] = useState<SheetKind>(null);
  const [state, setState] = useState<ScreenState>({
    homeData: null,
    initialLoading: true,
    refreshing: false,
    errorMessage: '',
  });

  const contentWidth = Math.min(width, MaxContentWidth) - 32;
  const featureWidth = Math.max(92, Math.floor((contentWidth - 20) / 3));
  const playlistTileWidth = Math.max(98, Math.floor((contentWidth - 24) / 3));
  const songCardWidth = Math.min(156, Math.max(136, Math.floor(contentWidth * 0.42)));
  const editorWidth = Math.max(98, Math.floor((contentWidth - 24) / 3));

  async function refreshHome(mode: 'initial' | 'refresh' = 'initial') {
    const requestId = ++requestIdRef.current;

    startTransition(() => {
      setState((current) => ({
        ...current,
        initialLoading: !current.homeData,
        refreshing: Boolean(current.homeData),
        errorMessage: '',
      }));
    });

    try {
      const homeData = await loadHomeData();
      if (requestId !== requestIdRef.current) {
        return;
      }

      startTransition(() => {
        setState({
          homeData,
          initialLoading: false,
          refreshing: false,
          errorMessage: '',
        });
      });
    } catch (error) {
      if (requestId !== requestIdRef.current) {
        return;
      }

      const message = formatApiError(error);
      startTransition(() => {
        setState((current) => ({
          homeData: current.homeData,
          initialLoading: false,
          refreshing: false,
          errorMessage: message,
        }));
      });
    }
  }

  useEffect(() => {
    void refreshHome('initial');
  }, []);

  function switchTab(next: TopTab) {
    setTopTab(next);
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }

  async function toggleLike(song: PlayerTrack) {
    try {
      const result = await libraryActions.toggleLike(song);
      showToast(result === 'liked' ? `已加入「我喜欢」：${song.title}` : `已移出「我喜欢」：${song.title}`);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '操作失败');
    }
  }

  if (!state.homeData && state.initialLoading) {
    return (
      <YStack flex={1} alignItems="center" justifyContent="center" gap={14} backgroundColor={palette.background}>
        <Spinner size="large" color={palette.accent} />
        <Text color={palette.textTertiary} fontSize={13.5}>
          正在为你准备今日推荐
        </Text>
      </YStack>
    );
  }

  if (!state.homeData) {
    return (
      <YStack
        flex={1}
        alignItems="center"
        justifyContent="center"
        gap={18}
        paddingHorizontal={32}
        backgroundColor={palette.background}>
        <Ionicons name="cloud-offline-outline" size={44} color={palette.textTertiary} />
        <YStack alignItems="center" gap={6}>
          <Text color={palette.text} fontSize={17} fontWeight="700">
            内容加载失败
          </Text>
          <Text color={palette.textTertiary} fontSize={13} textAlign="center">
            {state.errorMessage || '网络似乎不太顺畅，请稍后重试'}
          </Text>
        </YStack>
        <XStack
          paddingHorizontal={26}
          height={44}
          alignItems="center"
          borderRadius={999}
          backgroundColor={palette.accent}
          transition="quickest"
          pressStyle={{ opacity: 0.8, scale: 0.97 }}
          onPress={() => void refreshHome('initial')}>
          <Text color={palette.onAccent} fontSize={14.5} fontWeight="700">
            重新加载
          </Text>
        </XStack>
      </YStack>
    );
  }

  const { homeData } = state;
  const activeHash = track?.hash;
  const hotKeyword = homeData.hotKeywords[0];
  const hotReason =
    hotKeyword?.reason && !/(VIP|vip|会员|免费|¥|开通|限免)/.test(hotKeyword.reason)
      ? hotKeyword.reason
      : '';
  const dailySongs = homeData.dailySongs;
  const guessSongs = homeData.newSongs.length ? homeData.newSongs : dailySongs;
  const topRank = homeData.rankCards[0];
  const showcaseSongs = (dailySongs.length ? dailySongs : guessSongs).slice(0, 3);

  const openRank = (card: HomeData['rankCards'][number]) => {
    setSheet(null);
    router.push({
      pathname: '/rank/[id]',
      params: { id: card.id, name: card.title, cover: card.coverUrl ?? '' },
    });
  };

  const openPlaylist = (playlist: HomePlaylist) => {
    setSheet(null);
    router.push({
      pathname: '/playlist/[id]',
      params: { id: playlist.gid, name: playlist.title, cover: playlist.coverUrl ?? '' },
    });
  };

  return (
    <View flex={1} backgroundColor={palette.background}>
      <YStack paddingTop={insets.top + 6} paddingHorizontal={16} zIndex={5}>
        <XStack alignItems="center" height={46} maxWidth={MaxContentWidth} width="100%" alignSelf="center">
          <XStack flex={1} alignItems="center" gap={24}>
            {TOP_TABS.map((tab) => {
              const active = topTab === tab.key;
              return (
                <YStack
                  key={tab.key}
                  alignItems="center"
                  gap={5}
                  pressStyle={{ opacity: 0.65 }}
                  onPress={() => switchTab(tab.key)}>
                  <Text
                    color={active ? palette.text : palette.textTertiary}
                    fontSize={22}
                    fontWeight={active ? '800' : '600'}>
                    {tab.label}
                  </Text>
                  <RNView
                    style={[
                      styles.tabUnderline,
                      { backgroundColor: active ? palette.accent : 'transparent' },
                    ]}
                  />
                </YStack>
              );
            })}
          </XStack>
          <Pressable
            hitSlop={12}
            onPress={() => router.push('/settings')}
            style={({ pressed }) => [styles.menuButton, { opacity: pressed ? 0.55 : 1 }]}>
            <Ionicons name="menu" size={27} color={palette.text} />
          </Pressable>
        </XStack>
      </YStack>

      <ScrollView
        ref={scrollRef}
        showsVerticalScrollIndicator={false}
        refreshControl={
          <RefreshControl
            refreshing={state.refreshing}
            onRefresh={() => void refreshHome('refresh')}
            tintColor={palette.accent}
            colors={[palette.accent]}
            progressViewOffset={insets.top + 40}
          />
        }
        contentContainerStyle={[
          styles.content,
          { paddingTop: 8, paddingBottom: dockInset },
        ]}>
        {state.errorMessage ? (
          <XStack
            alignItems="center"
            gap={8}
            paddingHorizontal={14}
            paddingVertical={10}
            borderRadius={14}
            backgroundColor={palette.dangerSoft}>
            <Ionicons name="alert-circle" size={15} color={palette.danger} />
            <Text flex={1} color={palette.danger} fontSize={12.5}>
              部分内容刷新失败，正在展示上次内容
            </Text>
          </XStack>
        ) : null}

        {topTab === 'recommend' ? (
          <>
            <XStack
              alignItems="center"
              gap={10}
              height={48}
              paddingLeft={10}
              paddingRight={6}
              borderRadius={24}
              backgroundColor={palette.card}
              borderWidth={StyleSheet.hairlineWidth}
              borderColor={palette.border}
              transition="quickest"
              pressStyle={{ opacity: 0.75 }}
              onPress={() => router.push('/search')}>
              <LinearGradient
                colors={[palette.gradientStart, palette.gradientEnd]}
                start={{ x: 0, y: 0 }}
                end={{ x: 1, y: 1 }}
                style={styles.searchBadge}>
                <Ionicons name="sparkles" size={15} color="#FFFFFF" />
              </LinearGradient>
              <Text flex={1} color={palette.textSecondary} fontSize={14.5} numberOfLines={1}>
                {hotKeyword?.keyword
                  ? `${hotKeyword.keyword}${hotReason ? `  ${hotReason}` : ''}`
                  : '搜索歌曲、歌手、歌单'}
              </Text>
              <RNView style={[styles.searchDivider, { backgroundColor: palette.border }]} />
              <Pressable
                hitSlop={8}
                onPress={(event) => {
                  event.stopPropagation();
                  router.push('/recognize');
                }}
                style={styles.searchMic}>
                <Ionicons name="mic-outline" size={21} color={palette.textSecondary} />
              </Pressable>
            </XStack>

            <XStack gap={10}>
              <FeatureCard
                title="猜你喜欢"
                subtitle={
                  guessSongs[0]
                    ? `${guessSongs[0].title} - ${guessSongs[0].artist}`
                    : '为你挑选的新歌'
                }
                coverUrl={guessSongs[0]?.coverUrl ?? homeData.playlists[0]?.coverUrl ?? null}
                width={featureWidth}
                onPress={() => {
                  if (guessSongs.length) {
                    void playerActions.playTracks(guessSongs, 0);
                  }
                }}
              />
              <FeatureCard
                title="每日推荐"
                subtitle={
                  dailySongs[0]
                    ? `${dailySongs[0].title} - ${dailySongs[0].artist}`
                    : '根据你的口味每天更新'
                }
                coverUrl={dailySongs[0]?.coverUrl ?? homeData.playlists[1]?.coverUrl ?? null}
                width={featureWidth}
                onPress={() => {
                  if (dailySongs.length) {
                    void playerActions.playTracks(dailySongs, 0);
                  }
                }}
              />
              <FeatureCard
                title="排行榜"
                subtitle={
                  topRank?.songs[0]
                    ? `榜No.1·${topRank.songs[0].title}`
                    : '现在大家都在听什么'
                }
                coverUrl={topRank?.coverUrl ?? homeData.playlists[2]?.coverUrl ?? null}
                width={featureWidth}
                onPress={() => {
                  if (topRank) {
                    openRank(topRank);
                  }
                }}
              />
            </XStack>

            {showcaseSongs.length ? (
              <YStack gap={6}>
                <XStack alignItems="center" gap={6}>
                  <Text color={palette.text} fontSize={20} fontWeight="800">
                    专属好歌
                  </Text>
                  <RNView style={[styles.titleDot, { backgroundColor: palette.accent }]} />
                  <View flex={1} />
                  <Text
                    color={palette.textSecondary}
                    fontSize={13}
                    fontWeight="600"
                    pressStyle={{ opacity: 0.6 }}
                    onPress={() => {
                      if (dailySongs.length) {
                        void playerActions.playTracks(dailySongs, 0);
                      }
                    }}>
                    播放全部
                  </Text>
                </XStack>
                <YStack>
                  {showcaseSongs.map((song) => (
                    <HomeSongRow
                      key={song.hash}
                      song={song}
                      active={song.hash === activeHash}
                      liked={likedMap[song.hash] !== undefined}
                      onPress={() => {
                        const index = dailySongs.findIndex((item) => item.hash === song.hash);
                        void playerActions.playTracks(dailySongs.length ? dailySongs : guessSongs, Math.max(0, index));
                      }}
                      onLike={() => void toggleLike(song)}
                    />
                  ))}
                </YStack>
              </YStack>
            ) : null}

            {homeData.playlists.length ? (
              <YStack gap={12}>
                <XStack alignItems="center" gap={6}>
                  <Text color={palette.text} fontSize={20} fontWeight="800">
                    专属歌单
                  </Text>
                  <Ionicons name="chevron-forward" size={18} color={palette.textSecondary} />
                </XStack>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.horizontalList}>
                  {homeData.playlists.map((playlist) => (
                    <PlaylistTile
                      key={playlist.gid}
                      playlist={playlist}
                      width={playlistTileWidth}
                      onPress={() => openPlaylist(playlist)}
                    />
                  ))}
                </ScrollView>
              </YStack>
            ) : null}
          </>
        ) : (
          <>
            <XStack alignItems="flex-start" paddingTop={4} paddingBottom={6}>
              <QuickEntry
                icon="grid"
                label="分类"
                onPress={() => router.push('/discover')}
              />
              <QuickEntry
                icon="trophy"
                label="排行榜"
                onPress={() => setSheet('rank')}
              />
              <QuickEntry
                icon="person"
                label="歌手"
                onPress={() => router.push('/search')}
              />
              <QuickEntry
                icon="star"
                label="推荐"
                onPress={() => switchTab('recommend')}
              />
              <QuickEntry
                icon="albums"
                label="歌单"
                onPress={() => setSheet('playlist')}
              />
            </XStack>

            {homeData.playlists.length ? (
              <YStack gap={12}>
                <XStack alignItems="center" gap={6}>
                  <Text color={palette.text} fontSize={20} fontWeight="800">
                    编辑精选
                  </Text>
                </XStack>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.horizontalList}>
                  {homeData.playlists.map((playlist) => (
                    <EditorPickCard
                      key={`edit-${playlist.gid}`}
                      playlist={playlist}
                      width={editorWidth}
                      onPress={() => openPlaylist(playlist)}
                    />
                  ))}
                </ScrollView>
              </YStack>
            ) : null}

            {homeData.rankCards.length ? (
              <YStack gap={12}>
                <XStack
                  alignItems="center"
                  gap={6}
                  pressStyle={{ opacity: 0.65 }}
                  onPress={() => setSheet('rank')}>
                  <Text color={palette.text} fontSize={20} fontWeight="800">
                    热歌榜
                  </Text>
                  <Ionicons name="chevron-forward" size={18} color={palette.textSecondary} />
                </XStack>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.horizontalList}>
                  {homeData.rankCards.map((card) => (
                    <RankCard
                      key={card.id}
                      title={card.title}
                      coverUrl={card.coverUrl}
                      songs={card.songs}
                      activeHash={activeHash}
                      onPressSong={(index) => void playerActions.playTracks(card.songs, index)}
                      onPlayAll={() => void playerActions.playTracks(card.songs, 0)}
                    />
                  ))}
                </ScrollView>
              </YStack>
            ) : null}

            {homeData.newSongs.length ? (
              <YStack gap={12}>
                <XStack alignItems="center" gap={6}>
                  <Text color={palette.text} fontSize={20} fontWeight="800">
                    新歌速递
                  </Text>
                  <Ionicons name="chevron-forward" size={18} color={palette.textSecondary} />
                </XStack>
                <ScrollView
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  contentContainerStyle={styles.horizontalList}>
                  {homeData.newSongs.map((song, index) => (
                    <HomeSongCard
                      key={`new-${song.hash}`}
                      song={song}
                      active={song.hash === activeHash}
                      width={songCardWidth}
                      onPress={() => void playerActions.playTracks(homeData.newSongs, index)}
                    />
                  ))}
                </ScrollView>
              </YStack>
            ) : null}
          </>
        )}
      </ScrollView>

      <Modal
        visible={Boolean(sheet)}
        transparent
        animationType="slide"
        onRequestClose={() => setSheet(null)}>
        <RNView style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setSheet(null)} />
          <YStack
            height="62%"
            backgroundColor={palette.background}
            borderTopLeftRadius={26}
            borderTopRightRadius={26}
            overflow="hidden">
            <XStack
              alignItems="center"
              paddingHorizontal={18}
              paddingTop={16}
              paddingBottom={10}>
              <Text flex={1} color={palette.text} fontSize={19} fontWeight="800">
                {sheet === 'rank' ? '排行榜' : '精选歌单'}
              </Text>
              <Pressable
                hitSlop={10}
                onPress={() => setSheet(null)}
                style={[styles.sheetClose, { backgroundColor: palette.cardAlt }]}>
                <Ionicons name="close" size={18} color={palette.text} />
              </Pressable>
            </XStack>
            <ScrollView
              showsVerticalScrollIndicator={false}
              contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: insets.bottom + 24 }}>
              {sheet === 'rank'
                ? homeData.rankCards.map((card) => (
                    <XStack
                      key={card.id}
                      alignItems="center"
                      gap={12}
                      paddingVertical={10}
                      paddingHorizontal={6}
                      borderRadius={16}
                      pressStyle={{ opacity: 0.65 }}
                      onPress={() => openRank(card)}>
                      <Artwork uri={card.coverUrl} size={52} radius={14} />
                      <YStack flex={1} gap={3}>
                        <Text color={palette.text} fontSize={15.5} fontWeight="700" numberOfLines={1}>
                          {card.title}
                        </Text>
                        <Text color={palette.textSecondary} fontSize={12.5} numberOfLines={1}>
                          {card.songs[0]
                            ? `No.1 ${card.songs[0].title} · ${card.songs[0].artist}`
                            : '查看榜单'}
                        </Text>
                      </YStack>
                      <Ionicons name="chevron-forward" size={17} color={palette.textTertiary} />
                    </XStack>
                  ))
                : homeData.playlists.map((playlist) => (
                    <XStack
                      key={playlist.gid}
                      alignItems="center"
                      gap={12}
                      paddingVertical={10}
                      paddingHorizontal={6}
                      borderRadius={16}
                      pressStyle={{ opacity: 0.65 }}
                      onPress={() => openPlaylist(playlist)}>
                      <Artwork uri={playlist.coverUrl} size={52} radius={14} />
                      <YStack flex={1} gap={3}>
                        <Text color={palette.text} fontSize={15.5} fontWeight="700" numberOfLines={1}>
                          {playlist.title}
                        </Text>
                        <Text color={palette.textSecondary} fontSize={12.5} numberOfLines={1}>
                          {playlist.playCountText || '精选歌单'}
                        </Text>
                      </YStack>
                      <Ionicons name="chevron-forward" size={17} color={palette.textTertiary} />
                    </XStack>
                  ))}
            </ScrollView>
          </YStack>
        </RNView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: MaxContentWidth,
    paddingHorizontal: 16,
    gap: 22,
  },
  horizontalList: {
    gap: 12,
    paddingRight: 4,
  },
  featureCard: {
    borderRadius: 22,
    overflow: 'hidden',
  },
  playlistCover: {
    borderRadius: 18,
    overflow: 'hidden',
  },
  tabUnderline: {
    width: 22,
    height: 3,
    borderRadius: 2,
  },
  menuButton: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchBadge: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  searchDivider: {
    width: StyleSheet.hairlineWidth,
    height: 20,
  },
  searchMic: {
    width: 38,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  titleDot: {
    width: 5,
    height: 5,
    borderRadius: 3,
    marginTop: 6,
  },
  heartButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickIcon: {
    width: 50,
    height: 50,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  sheetClose: {
    width: 34,
    height: 34,
    borderRadius: 17,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
