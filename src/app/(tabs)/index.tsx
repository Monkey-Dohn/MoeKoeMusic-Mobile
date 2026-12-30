import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useRouter } from 'expo-router';
import { startTransition, useEffect, useRef, useState, type ReactNode } from 'react';
import {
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
import { SectionHeader } from '@/components/ui/section-header';
import { SongListItem } from '@/components/ui/song-list-item';
import { TrackActionsSheet } from '@/components/ui/track-actions-sheet';
import { MaxContentWidth } from '@/constants/theme';
import { loadHomeData, type HomeData, type HomePlaylist, type HomeSong } from '@/features/home/load-home-data';
import { playerActions, usePlayer } from '@/features/player/store';
import { useDockContentInset } from '@/hooks/use-dock-inset';
import { usePalette } from '@/hooks/use-palette';
import { formatApiError } from '@/lib/api-parse';

type TopTab = 'recommend' | 'library';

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

const DAILY_COLUMN_SIZE = 6;

function chunkSongs<T>(items: T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let index = 0; index < items.length; index += size) {
    chunks.push(items.slice(index, index + size));
  }
  return chunks;
}

function HomeSection({
  title,
  subtitle,
  actionLabel,
  onAction,
  showChevron,
  children,
}: {
  title: string;
  subtitle?: string;
  actionLabel?: string;
  onAction?: () => void;
  showChevron?: boolean;
  children: ReactNode;
}) {
  const palette = usePalette();

  return (
    <YStack
      padding={14}
      gap={12}
      borderRadius={22}
      backgroundColor={palette.card}
      borderWidth={StyleSheet.hairlineWidth}
      borderColor={palette.border}>
      <XStack alignItems="center" gap={8}>
        <RNView style={[styles.sectionBar, { backgroundColor: palette.accent }]} />
        <YStack flex={1} gap={1}>
          <Text color={palette.text} fontSize={19} fontWeight="800" letterSpacing={0.2}>
            {title}
          </Text>
          {subtitle ? (
            <Text color={palette.textTertiary} fontSize={12}>
              {subtitle}
            </Text>
          ) : null}
        </YStack>
        {actionLabel && onAction ? (
          <Text
            color={palette.accent}
            fontSize={13.5}
            fontWeight="600"
            paddingVertical={4}
            pressStyle={{ opacity: 0.6 }}
            onPress={onAction}
            suppressHighlighting>
            {actionLabel}
          </Text>
        ) : null}
        {showChevron && onAction ? (
          <Ionicons
            name="chevron-forward"
            size={18}
            color={palette.textSecondary}
            onPress={onAction}
          />
        ) : null}
      </XStack>
      {children}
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
      <RNView style={[styles.quickIcon, { backgroundColor: palette.cardAlt }]}>
        <Ionicons name={icon} size={23} color={palette.textSecondary} />
      </RNView>
      <Text color={palette.textSecondary} fontSize={12.5} fontWeight="600">
        {label}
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
      borderWidth={StyleSheet.hairlineWidth}
      borderColor={palette.border}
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

export default function HomeScreen() {
  const palette = usePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const dockInset = useDockContentInset();
  const { width } = useWindowDimensions();
  const { track } = usePlayer();
  const requestIdRef = useRef(0);
  const scrollRef = useRef<ScrollView>(null);
  const dailyScrollRef = useRef<ScrollView>(null);
  const [topTab, setTopTab] = useState<TopTab>('recommend');
  const [dailyPage, setDailyPage] = useState(0);
  const [actionTrack, setActionTrack] = useState<HomeSong | null>(null);
  const [state, setState] = useState<ScreenState>({
    homeData: null,
    initialLoading: true,
    refreshing: false,
    errorMessage: '',
  });

  const contentWidth = Math.min(width, MaxContentWidth) - 32;
  const dailyColumnWidth = Math.max(190, contentWidth - 62);
  const songCardWidth = Math.min(156, Math.max(136, Math.floor(contentWidth * 0.42)));
  const editorWidth = Math.max(98, Math.floor((contentWidth - 52) / 3));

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
  const dailyColumns = chunkSongs(dailySongs, DAILY_COLUMN_SIZE);

  const openRank = (card: HomeData['rankCards'][number]) => {
    router.push({
      pathname: '/rank/[id]',
      params: { id: card.id, name: card.title, cover: card.coverUrl ?? '' },
    });
  };

  const openPlaylist = (playlist: HomePlaylist) => {
    router.push({
      pathname: '/playlist/[id]',
      params: { id: playlist.gid, name: playlist.title, cover: playlist.coverUrl ?? '' },
    });
  };

  const scrollDaily = (direction: 1 | -1) => {
    if (!dailyColumns.length) {
      return;
    }
    const next = Math.min(Math.max(dailyPage + direction, 0), dailyColumns.length - 1);
    dailyScrollRef.current?.scrollTo({ x: next * (dailyColumnWidth + 12), animated: true });
    setDailyPage(next);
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
              paddingRight={16}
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
            </XStack>

            {dailySongs.length ? (
              <HomeSection
                title="每日推荐"
                subtitle={`根据你的口味每天更新 · 共 ${dailySongs.length} 首`}
                actionLabel="播放全部"
                onAction={() => void playerActions.playTracks(dailySongs, 0)}>
                <ScrollView
                  ref={dailyScrollRef}
                  horizontal
                  showsHorizontalScrollIndicator={false}
                  snapToInterval={dailyColumnWidth + 12}
                  decelerationRate="fast"
                  scrollEventThrottle={16}
                  onMomentumScrollEnd={(event) => {
                    const next = Math.round(
                      event.nativeEvent.contentOffset.x / (dailyColumnWidth + 12),
                    );
                    setDailyPage(Math.min(Math.max(next, 0), Math.max(dailyColumns.length - 1, 0)));
                  }}
                  contentContainerStyle={styles.dailyColumns}>
                  {dailyColumns.map((column, columnIndex) => (
                    <YStack
                      key={`daily-column-${columnIndex}`}
                      width={dailyColumnWidth}
                      backgroundColor={palette.cardAlt}
                      borderRadius={16}
                      paddingVertical={6}
                      paddingHorizontal={4}>
                      {column.map((song, rowIndex) => {
                        const index = columnIndex * DAILY_COLUMN_SIZE + rowIndex;
                        return (
                          <SongListItem
                            key={`${song.hash}-${index}`}
                            track={song}
                            active={song.hash === activeHash}
                            onPress={() => void playerActions.playTracks(dailySongs, index)}
                            onMore={() => setActionTrack(song)}
                          />
                        );
                      })}
                    </YStack>
                  ))}
                </ScrollView>

                {dailyColumns.length > 1 ? (
                  <XStack alignItems="center" gap={10}>
                    <XStack alignItems="center" gap={5}>
                      {dailyColumns.map((_, index) => (
                        <RNView
                          key={`daily-dot-${index}`}
                          style={[
                            styles.dailyDot,
                            {
                              width: index === dailyPage ? 16 : 5,
                              backgroundColor:
                                index === dailyPage ? palette.accent : palette.textTertiary,
                            },
                          ]}
                        />
                      ))}
                    </XStack>
                    <Text flex={1} color={palette.textSecondary} fontSize={11.5} numberOfLines={1}>
                      {dailyPage + 1}/{dailyColumns.length} 列 · 左右滑动查看更多
                    </Text>
                    <XStack gap={6}>
                      <XStack
                        width={28}
                        height={28}
                        borderRadius={14}
                        alignItems="center"
                        justifyContent="center"
                        backgroundColor={palette.cardAlt}
                        opacity={dailyPage === 0 ? 0.35 : 1}
                        pressStyle={{ opacity: 0.55 }}
                        onPress={() => scrollDaily(-1)}>
                        <Ionicons name="chevron-back" size={15} color={palette.textSecondary} />
                      </XStack>
                      <XStack
                        width={28}
                        height={28}
                        borderRadius={14}
                        alignItems="center"
                        justifyContent="center"
                        backgroundColor={palette.cardAlt}
                        opacity={dailyPage >= dailyColumns.length - 1 ? 0.35 : 1}
                        pressStyle={{ opacity: 0.55 }}
                        onPress={() => scrollDaily(1)}>
                        <Ionicons name="chevron-forward" size={15} color={palette.textSecondary} />
                      </XStack>
                    </XStack>
                  </XStack>
                ) : null}
              </HomeSection>
            ) : null}
          </>
        ) : (
          <>
            <YStack
              paddingVertical={14}
              paddingHorizontal={8}
              borderRadius={22}
              backgroundColor={palette.card}
              borderWidth={StyleSheet.hairlineWidth}
              borderColor={palette.border}>
              <XStack alignItems="flex-start">
                <QuickEntry icon="grid" label="分类" onPress={() => router.navigate('/discover')} />
                <QuickEntry icon="trophy" label="排行榜" onPress={() => router.push('/ranks')} />
                <QuickEntry icon="person" label="歌手" onPress={() => router.push('/artists')} />
                <QuickEntry icon="star" label="推荐" onPress={() => switchTab('recommend')} />
                <QuickEntry icon="albums" label="歌单" onPress={() => router.push('/playlists')} />
              </XStack>
            </YStack>

            {homeData.playlists.length ? (
              <HomeSection
                title="编辑精选"
                showChevron
                onAction={() => router.push('/playlists')}>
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
              </HomeSection>
            ) : null}

            {homeData.rankCards.length ? (
              <HomeSection
                title="热歌榜"
                showChevron
                onAction={() => router.push('/ranks')}>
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
              </HomeSection>
            ) : null}

            {homeData.newSongs.length ? (
              <HomeSection title="新歌速递">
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
              </HomeSection>
            ) : null}
          </>
        )}
      </ScrollView>

      <TrackActionsSheet
        open={Boolean(actionTrack)}
        onOpenChange={(open) => {
          if (!open) {
            setActionTrack(null);
          }
        }}
        track={actionTrack}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  content: {
    alignSelf: 'center',
    width: '100%',
    maxWidth: MaxContentWidth,
    paddingHorizontal: 16,
    gap: 16,
  },
  sectionBar: {
    width: 4,
    height: 20,
    borderRadius: 2,
  },
  horizontalList: {
    gap: 12,
    paddingRight: 4,
  },
  dailyColumns: {
    gap: 12,
    paddingRight: 34,
  },
  dailyDot: {
    height: 5,
    borderRadius: 3,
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
});
