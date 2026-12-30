import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useFocusEffect, useRouter } from 'expo-router';
import { Fragment, startTransition, useCallback, useEffect, useRef, useState } from 'react';
import { Modal, Pressable, RefreshControl, ScrollView, StyleSheet, View as RNView } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Spinner, Text, View, XStack, YStack } from 'tamagui';

import { Artwork } from '@/components/ui/artwork';
import { SongListItem } from '@/components/ui/song-list-item';
import { showToast } from '@/components/ui/toast';
import { CreatePlaylistSheet } from '@/components/ui/track-actions-sheet';
import {
  fetchUserProfile,
  isLoggedIn,
  type UserProfile,
} from '@/features/account/user-api';
import {
  isDailyVipDoneToday,
  markDailyVipDoneToday,
  signInDailyVip,
  upgradeDailyVip,
} from '@/features/account/vip-api';
import { fetchFollowedArtists, fetchFollowUpdates, type FollowedArtist, type FollowUpdate } from '@/features/follow/follow-api';
import { libraryActions, useLibrary, type LibraryPlaylist } from '@/features/library/store';
import { playerActions, usePlayer } from '@/features/player/store';
import { MaxContentWidth } from '@/constants/theme';
import { useDockContentInset } from '@/hooks/use-dock-inset';
import { usePullRefreshGate } from '@/hooks/use-pull-refresh-gate';
import { usePalette } from '@/hooks/use-palette';
import { bootstrapMobileApi } from '@/lib/kugou-api';

type ScreenState = {
  checking: boolean;
  refreshing: boolean;
  loggedIn: boolean;
  profile: UserProfile | null;
  error: string;
};

function formatListenTime(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes || 0));
  const hours = Math.floor(safe / 60);
  const rest = safe % 60;
  if (hours > 0) {
    return rest > 0 ? `${hours} 小时 ${rest} 分钟` : `${hours} 小时`;
  }
  return `${rest} 分钟`;
}

function formatListenHours(minutes: number): string {
  const safe = Math.max(0, Math.round(minutes || 0));
  if (safe >= 60) {
    return `${Math.floor(safe / 60)} 小时`;
  }
  return `${safe} 分钟`;
}

function PlaylistRow({
  item,
  onPress,
}: {
  item: LibraryPlaylist;
  onPress: () => void;
}) {
  const palette = usePalette();

  return (
    <XStack
      alignItems="center"
      gap={12}
      paddingVertical={8}
      paddingHorizontal={10}
      borderRadius={14}
      transition="quickest"
      pressStyle={{ opacity: 0.65, backgroundColor: palette.cardAlt }}
      onPress={onPress}>
      <Artwork uri={item.coverUrl} size={44} radius={11} />
      <YStack flex={1} gap={2}>
        <Text color={palette.text} fontSize={14} fontWeight="600" numberOfLines={1}>
          {item.name}
        </Text>
        <Text color={palette.textTertiary} fontSize={11.5}>
          {item.count} 首
        </Text>
      </YStack>
      <Ionicons name="chevron-forward" size={15} color={palette.textTertiary} />
    </XStack>
  );
}

function QuickEntry({
  icon,
  color,
  label,
  subtitle,
  onPress,
}: {
  icon: keyof typeof Ionicons.glyphMap;
  color: string;
  label: string;
  subtitle: string;
  onPress: () => void;
}) {
  const palette = usePalette();
  return (
    <YStack
      flex={1}
      alignItems="center"
      gap={4}
      paddingVertical={4}
      transition="quickest"
      pressStyle={{ opacity: 0.6, scale: 0.96 }}
      onPress={onPress}>
      <Ionicons name={icon} size={24} color={color} />
      <Text color={palette.text} fontSize={12.5} fontWeight="600" numberOfLines={1}>
        {label}
      </Text>
      <Text color={palette.textTertiary} fontSize={11} numberOfLines={1}>
        {subtitle}
      </Text>
    </YStack>
  );
}

function MenuRow({
  label,
  count,
  subtitle,
  onPress,
  expanded,
}: {
  label: string;
  count?: string | number;
  subtitle?: string;
  onPress: () => void;
  expanded?: boolean;
}) {
  const palette = usePalette();
  return (
    <XStack
      alignItems="center"
      gap={7}
      paddingVertical={14}
      paddingHorizontal={2}
      transition="quickest"
      pressStyle={{ opacity: 0.6 }}
      onPress={onPress}>
      <Ionicons name="play" size={9} color={palette.textTertiary} />
      <Text color={palette.text} fontSize={18} fontWeight="800" letterSpacing={0.2}>
        {label}
      </Text>
      {count !== undefined && count !== '' && Number(count) > 0 ? (
        <Text color={palette.textTertiary} fontSize={14}>
          {count}
        </Text>
      ) : null}
      {subtitle ? (
        <Text flexShrink={1} color={palette.textTertiary} fontSize={13} numberOfLines={1}>
          {subtitle}
        </Text>
      ) : null}
      <View flex={1} />
      <Ionicons
        name={expanded ? 'chevron-down' : 'chevron-forward'}
        size={18}
        color={palette.textTertiary}
      />
    </XStack>
  );
}

function SheetModal({
  visible,
  title,
  subtitle,
  onClose,
  children,
}: {
  visible: boolean;
  title: string;
  subtitle?: string;
  onClose: () => void;
  children: React.ReactNode;
}) {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <RNView style={styles.modalBackdrop}>
        <Pressable style={StyleSheet.absoluteFill} onPress={onClose} />
        <YStack
          maxHeight="76%"
          backgroundColor={palette.background}
          borderTopLeftRadius={26}
          borderTopRightRadius={26}
          overflow="hidden">
          <XStack alignItems="center" gap={10} paddingHorizontal={18} paddingTop={16} paddingBottom={10}>
            <YStack flex={1} gap={2}>
              <Text color={palette.text} fontSize={18} fontWeight="800">
                {title}
              </Text>
              {subtitle ? (
                <Text color={palette.textTertiary} fontSize={12}>
                  {subtitle}
                </Text>
              ) : null}
            </YStack>
            <XStack
              width={34}
              height={34}
              borderRadius={17}
              alignItems="center"
              justifyContent="center"
              backgroundColor={palette.cardAlt}
              pressStyle={{ opacity: 0.65 }}
              onPress={onClose}>
              <Ionicons name="close" size={18} color={palette.text} />
            </XStack>
          </XStack>
          <ScrollView
            showsVerticalScrollIndicator={false}
            contentContainerStyle={{ paddingHorizontal: 14, paddingBottom: insets.bottom + 24 }}>
            {children}
          </ScrollView>
        </YStack>
      </RNView>
    </Modal>
  );
}

export default function MeScreen() {
  const palette = usePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const dockInset = useDockContentInset();
  const requestIdRef = useRef(0);
  const pullRefresh = usePullRefreshGate();
  const [state, setState] = useState<ScreenState>({
    checking: true,
    refreshing: false,
    loggedIn: false,
    profile: null,
    error: '',
  });
  const [createOpen, setCreateOpen] = useState(false);
  const [signingIn, setSigningIn] = useState(false);
  const [signedToday, setSignedToday] = useState(false);
  const [playlistOpen, setPlaylistOpen] = useState(false);
  const [createdOpen, setCreatedOpen] = useState(true);
  const [collectedOpen, setCollectedOpen] = useState(false);
  const [queueOpen, setQueueOpen] = useState(false);
  const [statsOpen, setStatsOpen] = useState(false);
  const [toolsOpen, setToolsOpen] = useState(false);
  const [topTab, setTopTab] = useState<'music' | 'follow'>('music');
  const [followArtists, setFollowArtists] = useState<FollowedArtist[]>([]);
  const [followUpdates, setFollowUpdates] = useState<FollowUpdate[]>([]);
  const [followLoading, setFollowLoading] = useState(false);
  const [followError, setFollowError] = useState('');
  const library = useLibrary();
  const { queue, track } = usePlayer();

  const handleSignIn = useCallback(async () => {
    if (signingIn) {
      return;
    }
    setSigningIn(true);
    try {
      const result = await signInDailyVip();
      let toastMessage = result.message;

      if (!result.alreadyDone || result.canUpgrade) {
        await markDailyVipDoneToday();
        setSignedToday(true);
      }

      // 不再弹“是否升级概念版 VIP”的确认框：签到后直接静默升级，成功与否都只提示一次
      if (result.canUpgrade) {
        try {
          const upgrade = await upgradeDailyVip();
          if (!upgrade.alreadyDone) {
            toastMessage = !result.alreadyDone ? `${result.message}，并升级概念版 VIP` : upgrade.message;
            void load('refresh');
          }
        } catch {
          // 升级失败不影响已经领到的畅听 VIP
        }
      }

      if (!result.alreadyDone) {
        void load('refresh');
      }
      showToast(toastMessage);
    } catch (error) {
      showToast(error instanceof Error ? error.message : '签到失败，请稍后重试');
    } finally {
      setSigningIn(false);
    }
    // load 在下方定义，用 ref 稳定引用即可；此处依赖 signingIn 足够。
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [signingIn]);

  const load = useCallback(async (mode: 'initial' | 'refresh' = 'initial') => {
    const requestId = ++requestIdRef.current;

    startTransition(() => {
      setState((current) => ({
        ...current,
        checking: mode === 'initial' && !current.profile,
        refreshing: mode === 'refresh',
        error: '',
      }));
    });

    try {
      await bootstrapMobileApi();

      if (!isLoggedIn()) {
        libraryActions.reset();
        if (requestId !== requestIdRef.current) return;
        startTransition(() => {
          setState({
            checking: false,
            refreshing: false,
            loggedIn: false,
            profile: null,
            error: '',
          });
        });
        return;
      }

      const [profileResult] = await Promise.allSettled([
        fetchUserProfile(),
        libraryActions.refresh(),
      ]);

      if (requestId !== requestIdRef.current) return;

      if (profileResult.status === 'rejected') {
        throw profileResult.reason;
      }

      startTransition(() => {
        setState({
          checking: false,
          refreshing: false,
          loggedIn: true,
          profile: profileResult.value,
          error: '',
        });
      });
      void isDailyVipDoneToday().then(setSignedToday);
    } catch (error) {
      if (requestId !== requestIdRef.current) return;
      startTransition(() => {
        setState((current) => ({
          ...current,
          checking: false,
          refreshing: false,
          error: error instanceof Error ? error.message : '加载失败',
        }));
      });
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load('initial');
      void isDailyVipDoneToday().then(setSignedToday);
    }, [load])
  );

  // "我喜欢"独立成顶部卡片入口，不再混在创建的歌单列表里
  const likePlaylist = library.playlists.find((item) => item.isLike) ?? null;
  const createdPlaylists = library.playlists.filter((item) => item.isMine && !item.isLike);
  const collectedPlaylists = library.playlists.filter((item) => !item.isMine);
  const totalSongs = library.playlists.reduce((sum, item) => sum + (item.count || 0), 0);

  function openPlaylist(item: LibraryPlaylist) {
    router.push({
      pathname: '/playlist/[id]',
      params: { id: item.gid, name: item.name, cover: item.coverUrl ?? '' },
    });
  }

  const profile = state.loggedIn && state.profile ? state.profile : null;

  const loadFollow = useCallback(async () => {
    setFollowLoading(true);
    setFollowError('');
    try {
      const [artists, updates] = await Promise.all([
        fetchFollowedArtists().catch(() => []),
        fetchFollowUpdates(30),
      ]);
      setFollowArtists(artists);
      setFollowUpdates(updates);
    } catch (error) {
      setFollowError(error instanceof Error ? error.message : '关注动态加载失败');
    } finally {
      setFollowLoading(false);
    }
  }, []);

  useEffect(() => {
    if (topTab === 'follow') {
      void loadFollow();
    }
  }, [topTab, loadFollow]);

  const topBar = (
    <XStack
      alignItems="center"
      gap={12}
      paddingHorizontal={14}
      paddingTop={insets.top + 8}
      paddingBottom={12}
      alignSelf="center"
      width="100%"
      maxWidth={MaxContentWidth}>
      <YStack alignItems="center" gap={4} pressStyle={{ opacity: 0.65 }} onPress={() => setTopTab('music')}>
        <Text
          color={topTab === 'music' ? palette.text : palette.textTertiary}
          fontSize={22}
          fontWeight="800"
          letterSpacing={0.4}>
          音乐
        </Text>
        <RNView
          style={{
            height: 3,
            width: 24,
            borderRadius: 2,
            backgroundColor: topTab === 'music' ? palette.text : 'transparent',
          }}
        />
      </YStack>
      <YStack alignItems="center" gap={4} pressStyle={{ opacity: 0.65 }} onPress={() => setTopTab('follow')}>
        <Text
          color={topTab === 'follow' ? palette.text : palette.textTertiary}
          fontSize={22}
          fontWeight="800"
          letterSpacing={0.4}>
          关注
        </Text>
        <RNView
          style={{
            height: 3,
            width: 24,
            borderRadius: 2,
            backgroundColor: topTab === 'follow' ? palette.text : 'transparent',
          }}
        />
      </YStack>
      <View flex={1} />
      <XStack alignItems="center" gap={12}>
        <XStack pressStyle={{ opacity: 0.55 }} onPress={() => router.push('/search')}>
          <Ionicons name="search-outline" size={22} color={palette.text} />
        </XStack>
        <XStack pressStyle={{ opacity: 0.55 }} onPress={() => router.push('/settings')}>
          <Ionicons name="shirt-outline" size={22} color={palette.text} />
        </XStack>
        <XStack
          pressStyle={{ opacity: 0.55 }}
          onPress={() => {
            if (signedToday) {
              showToast('今日已签到');
              return;
            }
            void handleSignIn();
          }}>
          <Ionicons name="gift-outline" size={22} color={palette.text} />
        </XStack>
        <XStack pressStyle={{ opacity: 0.55 }} onPress={() => router.push('/messages')}>
          <Ionicons name="mail-outline" size={22} color={palette.text} />
        </XStack>
        <XStack pressStyle={{ opacity: 0.55 }} onPress={() => router.push('/settings')}>
          <Ionicons name="menu-outline" size={26} color={palette.text} />
        </XStack>
      </XStack>
    </XStack>
  );

  const followContent = (
    <YStack
      alignSelf="center"
      width="100%"
      maxWidth={MaxContentWidth}
      paddingHorizontal={16}
      marginTop={10}
      gap={14}>
      {followLoading ? (
        <YStack alignItems="center" paddingVertical={60}>
          <Spinner size="large" color={palette.accent} />
        </YStack>
      ) : followError ? (
        <YStack alignItems="center" paddingVertical={56} gap={10}>
          <Ionicons name="cloud-offline-outline" size={36} color={palette.textTertiary} />
          <Text color={palette.textTertiary} fontSize={13} textAlign="center">
            {followError}
          </Text>
          <Text
            color={palette.accent}
            fontSize={14}
            fontWeight="700"
            pressStyle={{ opacity: 0.6 }}
            onPress={() => void loadFollow()}>
            重新加载
          </Text>
        </YStack>
      ) : (
        <>
          {followArtists.length ? (
            <YStack gap={10}>
              <Text color={palette.text} fontSize={17} fontWeight="800">
                关注的歌手
              </Text>
              <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 16, paddingVertical: 2 }}>
                {followArtists.map((artist) => (
                  <YStack
                    key={artist.id}
                    width={64}
                    alignItems="center"
                    gap={6}
                    pressStyle={{ opacity: 0.65 }}
                    onPress={() =>
                      router.push({
                        pathname: '/artist/[id]',
                        params: { id: artist.id, name: artist.name, avatar: artist.avatarUrl ?? '' },
                      })
                    }>
                    <Artwork uri={artist.avatarUrl} size={56} circle />
                    <Text color={palette.textSecondary} fontSize={12} numberOfLines={1} width={64} textAlign="center">
                      {artist.name}
                    </Text>
                  </YStack>
                ))}
              </ScrollView>
            </YStack>
          ) : null}

          <YStack gap={10}>
            <Text color={palette.text} fontSize={17} fontWeight="800">
              关注的新歌 / 新专辑
            </Text>
            {followUpdates.length ? (
              followUpdates.map((item) => (
                <XStack
                  key={item.id}
                  alignItems="center"
                  gap={12}
                  padding={10}
                  borderRadius={18}
                  backgroundColor={palette.card}
                  borderWidth={StyleSheet.hairlineWidth}
                  borderColor={palette.border}
                  pressStyle={{ opacity: 0.7 }}
                  onPress={() => {
                    if (item.albumId) {
                      router.push({
                        pathname: '/album/[id]',
                        params: {
                          id: item.albumId,
                          name: item.title,
                          cover: item.coverUrl ?? '',
                          artist: item.subtitle,
                          date: item.date,
                        },
                      });
                    } else if (item.track) {
                      void playerActions.playTracks([item.track], 0);
                    }
                  }}>
                  <Artwork uri={item.coverUrl} size={58} radius={14} />
                  <YStack flex={1} gap={3}>
                    <Text color={palette.text} fontSize={14.5} fontWeight="700" numberOfLines={1}>
                      {item.title}
                    </Text>
                    <Text color={palette.textSecondary} fontSize={12.5} numberOfLines={1}>
                      {item.subtitle}
                      {item.date ? ` · ${item.date}` : ''}
                    </Text>
                  </YStack>
                  <Ionicons name={item.albumId ? 'albums-outline' : 'play'} size={17} color={palette.textTertiary} />
                </XStack>
              ))
            ) : (
              <YStack
                alignItems="center"
                gap={8}
                paddingVertical={40}
                paddingHorizontal={20}
                borderRadius={22}
                backgroundColor={palette.card}
                borderWidth={StyleSheet.hairlineWidth}
                borderColor={palette.border}>
                <Ionicons name="people-outline" size={34} color={palette.textTertiary} />
                <Text color={palette.text} fontSize={14.5} fontWeight="700">
                  关注的歌手暂时没有新动态
                </Text>
                <Text color={palette.textTertiary} fontSize={12} textAlign="center">
                  关注歌手发新歌、发专辑时会显示在这里
                </Text>
              </YStack>
            )}
          </YStack>
        </>
      )}
    </YStack>
  );

  const statsContent = profile ? (
    <YStack gap={12} paddingTop={4}>
      <YStack
        borderRadius={20}
        backgroundColor={palette.card}
        borderWidth={StyleSheet.hairlineWidth}
        borderColor={palette.border}
        paddingVertical={18}
        paddingHorizontal={8}>
        <XStack alignItems="center">
          {[
            { label: '关注', value: String(profile.follows), accent: false },
            { label: '粉丝', value: String(profile.fans), accent: false },
            { label: '听歌时长', value: formatListenTime(profile.listenMinutes), accent: true },
          ].map((stat, index) => (
            <Fragment key={stat.label}>
              {index > 0 ? (
                <RNView style={[styles.statDivider, { backgroundColor: palette.border }]} />
              ) : null}
              <YStack flex={1} alignItems="center" gap={5} paddingHorizontal={4}>
                <Text
                  color={stat.accent ? palette.accent : palette.text}
                  fontSize={stat.accent ? 16 : 19}
                  fontWeight="800"
                  numberOfLines={1}
                  adjustsFontSizeToFit>
                  {stat.value}
                </Text>
                <Text color={palette.textTertiary} fontSize={11.5}>
                  {stat.label}
                </Text>
              </YStack>
            </Fragment>
          ))}
        </XStack>
        <RNView style={[styles.statRowDivider, { backgroundColor: palette.border }]} />
        <XStack alignItems="center" justifyContent="center" gap={6} paddingHorizontal={12}>
          <Ionicons name="headset-outline" size={14} color={palette.textTertiary} />
          <Text color={palette.textSecondary} fontSize={11.5}>
            音乐陪你走过的每一段时光
          </Text>
        </XStack>
      </YStack>
    </YStack>
  ) : null;

  const toolsContent = (
    <YStack gap={8} paddingTop={4}>
      {[
        { icon: 'settings-outline' as const, label: '设置', desc: '播放、音质与账号设置', onPress: () => router.push('/settings') },
        { icon: 'mic-outline' as const, label: '听歌识曲', desc: '识别周围正在播放的歌曲', onPress: () => router.push('/recognize') },
        { icon: 'cloud-outline' as const, label: '我的云盘', desc: '上传与播放云盘音乐', onPress: () => router.push('/cloud') },
        { icon: 'add-circle-outline' as const, label: '新建歌单', desc: '创建一个新的歌单', onPress: () => setCreateOpen(true) },
        { icon: 'gift-outline' as const, label: '每日签到', desc: signedToday ? '今日已签到' : '领取每日畅听 VIP', onPress: () => void handleSignIn() },
      ].map((tool) => (
        <XStack
          key={tool.label}
          alignItems="center"
          gap={12}
          padding={13}
          borderRadius={16}
          backgroundColor={palette.card}
          borderWidth={StyleSheet.hairlineWidth}
          borderColor={palette.border}
          pressStyle={{ opacity: 0.65 }}
          onPress={() => {
            setToolsOpen(false);
            tool.onPress();
          }}>
          <XStack
            width={36}
            height={36}
            borderRadius={12}
            alignItems="center"
            justifyContent="center"
            backgroundColor={palette.cardAlt}>
            <Ionicons name={tool.icon} size={18} color={palette.accent} />
          </XStack>
          <YStack flex={1} gap={2}>
            <Text color={palette.text} fontSize={14} fontWeight="700">
              {tool.label}
            </Text>
            <Text color={palette.textTertiary} fontSize={11.5}>
              {tool.desc}
            </Text>
          </YStack>
          <Ionicons name="chevron-forward" size={15} color={palette.textTertiary} />
        </XStack>
      ))}
    </YStack>
  );

  return (
    <View flex={1} backgroundColor={palette.background}>
      <ScrollView
        showsVerticalScrollIndicator={false}
        {...pullRefresh.scrollProps}
        refreshControl={
          <RefreshControl
            enabled={pullRefresh.enabled}
            refreshing={state.refreshing}
            onRefresh={() => void load('refresh')}
            tintColor={palette.accent}
            colors={[palette.accent]}
            progressViewOffset={insets.top}
          />
        }
        contentContainerStyle={{ paddingBottom: dockInset }}>
        {topBar}

        {profile ? (
          topTab === 'follow' ? (
            followContent
          ) : (
          <YStack
              alignSelf="center"
              width="100%"
              maxWidth={MaxContentWidth}
              paddingHorizontal={16}>
              {/* 个人资料卡：头像、昵称、等级与累计听歌 */}
              <XStack
                alignItems="center"
                gap={13}
                padding={14}
                borderRadius={22}
                backgroundColor={palette.card}
                borderWidth={StyleSheet.hairlineWidth}
                borderColor={palette.border}>
                <View padding={2} borderRadius={999} borderWidth={1.5} borderColor={palette.border}>
                  {profile.avatarUrl ? (
                    <Image
                      source={{ uri: profile.avatarUrl }}
                      style={styles.avatar}
                      contentFit="cover"
                    />
                  ) : (
                    <Artwork uri={null} size={64} circle />
                  )}
                </View>
                <YStack flex={1} gap={7}>
                  <XStack alignItems="center" gap={7}>
                    <Text
                      flexShrink={1}
                      color={palette.text}
                      fontSize={22}
                      fontWeight="800"
                      numberOfLines={1}>
                      {profile.nickname}
                    </Text>
                    <Ionicons name="swap-horizontal" size={15} color={palette.textTertiary} />
                  </XStack>
                  <XStack alignItems="center" gap={8}>
                    <XStack
                      alignItems="center"
                      gap={3}
                      paddingHorizontal={8}
                      paddingVertical={2.5}
                      borderRadius={999}
                      backgroundColor={palette.accentSoft}>
                      <Ionicons name="musical-note" size={10} color={palette.accent} />
                      <Text color={palette.accent} fontSize={11} fontWeight="800">
                        {profile.isVip ? profile.vipLabel : 'Lv.1'}
                      </Text>
                      <Ionicons name="chevron-forward" size={10} color={palette.accent} />
                    </XStack>
                    <Text flex={1} color={palette.textTertiary} fontSize={12} numberOfLines={1}>
                      {profile.signature || `ID ${profile.userid}`}
                    </Text>
                  </XStack>
                </YStack>
                <YStack
                  alignItems="center"
                  justifyContent="center"
                  gap={3}
                  minWidth={72}
                  paddingHorizontal={10}
                  paddingVertical={9}
                  borderRadius={16}
                  backgroundColor={palette.cardAlt}>
                  <XStack alignItems="center" gap={4}>
                    <Ionicons name="time-outline" size={13} color={palette.accent} />
                    <Text color={palette.text} fontSize={13} fontWeight="800">
                      {formatListenHours(profile.listenMinutes)}
                    </Text>
                  </XStack>
                  <Text color={palette.textTertiary} fontSize={10}>
                    累计听歌
                  </Text>
                </YStack>
              </XStack>

              {/* 我喜欢 / 本地云盘 / 听书 / 最近 / 全部 */}
              <XStack
                alignItems="center"
                marginTop={10}
                paddingVertical={14}
                paddingHorizontal={4}
                borderRadius={22}
                backgroundColor={palette.card}
                borderWidth={StyleSheet.hairlineWidth}
                borderColor={palette.border}>
                <QuickEntry
                  icon="heart"
                  color="#FF4D6D"
                  label="我喜欢"
                  subtitle={likePlaylist ? `${likePlaylist.count}` : '0'}
                  onPress={() => {
                    if (likePlaylist) {
                      openPlaylist(likePlaylist);
                    } else {
                      showToast('还没有"我喜欢"歌单');
                    }
                  }}
                />
                <QuickEntry
                  icon="cloud-download"
                  color="#3B9BFF"
                  label="本地/云盘"
                  subtitle="云盘"
                  onPress={() => router.push('/cloud')}
                />
                <QuickEntry
                  icon="book"
                  color="#3B9BFF"
                  label="听书"
                  subtitle="有声"
                  onPress={() => router.push('/audiobooks')}
                />
                <QuickEntry
                  icon="time"
                  color="#3B9BFF"
                  label="最近"
                  subtitle={`${queue.length}`}
                  onPress={() => setQueueOpen(true)}
                />
                <QuickEntry
                  icon="musical-notes"
                  color="#3B9BFF"
                  label="全部"
                  subtitle={`${totalSongs}`}
                  onPress={() => setPlaylistOpen((open) => !open)}
                />
              </XStack>

              {state.error ? (
                <XStack
                  marginTop={12}
                  alignItems="center"
                  gap={8}
                  paddingHorizontal={14}
                  paddingVertical={10}
                  borderRadius={14}
                  backgroundColor={palette.dangerSoft}>
                  <Ionicons name="alert-circle" size={15} color={palette.danger} />
                  <Text flex={1} color={palette.danger} fontSize={12.5}>
                    {state.error}
                  </Text>
                </XStack>
              ) : null}

              {/* 列表入口 */}
              <YStack paddingHorizontal={4} marginTop={8}>
                <MenuRow
                  label="最近播放"
                  subtitle={queue.length ? `${queue.length} 首` : '暂无播放记录'}
                  onPress={() => setQueueOpen(true)}
                />
                <MenuRow
                  label="歌单"
                  count={library.playlists.length}
                  onPress={() => setPlaylistOpen((open) => !open)}
                  expanded={playlistOpen}
                />

                {playlistOpen ? (
                  <YStack gap={12} paddingBottom={10}>
                    <YStack gap={6}>
                      <XStack alignItems="center" gap={8} paddingHorizontal={6}>
                        <Text
                          flex={1}
                          color={palette.text}
                          fontSize={14}
                          fontWeight="700"
                          pressStyle={{ opacity: 0.6 }}
                          onPress={() => setCreatedOpen((open) => !open)}>
                          我创建的歌单 · {createdPlaylists.length}
                        </Text>
                        <Text
                          color={palette.accent}
                          fontSize={13}
                          fontWeight="700"
                          paddingHorizontal={4}
                          pressStyle={{ opacity: 0.6 }}
                          onPress={() => setCreateOpen(true)}>
                          + 新建
                        </Text>
                        <XStack
                          width={24}
                          height={24}
                          borderRadius={12}
                          alignItems="center"
                          justifyContent="center"
                          backgroundColor={palette.cardAlt}
                          pressStyle={{ opacity: 0.6 }}
                          onPress={() => setCreatedOpen((open) => !open)}>
                          <Ionicons
                            name={createdOpen ? 'chevron-up' : 'chevron-down'}
                            size={14}
                            color={palette.textSecondary}
                          />
                        </XStack>
                      </XStack>
                      {createdOpen ? (
                        createdPlaylists.length ? (
                          <YStack
                            backgroundColor={palette.card}
                            borderRadius={18}
                            borderWidth={StyleSheet.hairlineWidth}
                            borderColor={palette.border}
                            paddingVertical={5}
                            paddingHorizontal={4}>
                            {createdPlaylists.map((item) => (
                              <PlaylistRow key={item.gid} item={item} onPress={() => openPlaylist(item)} />
                            ))}
                          </YStack>
                        ) : (
                          <YStack
                            alignItems="center"
                            paddingVertical={16}
                            borderRadius={18}
                            borderWidth={StyleSheet.hairlineWidth}
                            borderColor={palette.border}
                            backgroundColor={palette.card}>
                            <Text color={palette.textTertiary} fontSize={12}>
                              还没有自己的歌单，点上方&quot;新建&quot;
                            </Text>
                          </YStack>
                        )
                      ) : null}
                    </YStack>

                    {collectedPlaylists.length ? (
                      <YStack gap={6}>
                        <XStack alignItems="center" gap={8} paddingHorizontal={6}>
                          <Text
                            flex={1}
                            color={palette.text}
                            fontSize={14}
                            fontWeight="700"
                            onPress={() => setCollectedOpen((open) => !open)}>
                            收藏的歌单 · {collectedPlaylists.length}
                          </Text>
                          <XStack
                            width={24}
                            height={24}
                            borderRadius={12}
                            alignItems="center"
                            justifyContent="center"
                            backgroundColor={palette.cardAlt}
                            pressStyle={{ opacity: 0.6 }}
                            onPress={() => setCollectedOpen((open) => !open)}>
                            <Ionicons
                              name={collectedOpen ? 'chevron-up' : 'chevron-down'}
                              size={14}
                              color={palette.textSecondary}
                            />
                          </XStack>
                        </XStack>
                        {collectedOpen ? (
                          <YStack
                            backgroundColor={palette.card}
                            borderRadius={18}
                            borderWidth={StyleSheet.hairlineWidth}
                            borderColor={palette.border}
                            paddingVertical={5}
                            paddingHorizontal={4}>
                            {collectedPlaylists.map((item) => (
                              <PlaylistRow key={item.gid} item={item} onPress={() => openPlaylist(item)} />
                            ))}
                          </YStack>
                        ) : null}
                      </YStack>
                    ) : null}
                  </YStack>
                ) : null}

                <MenuRow
                  label="听歌统计"
                  subtitle={`累计听歌 ${formatListenTime(profile.listenMinutes)}`}
                  onPress={() => setStatsOpen(true)}
                />
                <MenuRow
                  label="关注歌手发新歌"
                  count={profile.follows}
                  subtitle={profile.follows ? `${profile.follows} 位歌手` : '暂无关注'}
                  onPress={() => {
                    if (profile.follows > 0) {
                      setTopTab('follow');
                    } else {
                      showToast('还没有关注歌手');
                    }
                  }}
                />
                <MenuRow
                  label="评论"
                  subtitle={track ? track.title : '播放歌曲后查看当前歌曲评论'}
                  onPress={() => {
                    if (!track) {
                      showToast('先播放一首歌再查看评论');
                      return;
                    }
                    router.push('/comments');
                  }}
                />
                <MenuRow label="常用功能" onPress={() => setToolsOpen(true)} />
              </YStack>
          </YStack>
          )
        ) : (
          <YStack
            alignSelf="center"
            width="100%"
            maxWidth={MaxContentWidth}
            paddingHorizontal={16}
            gap={18}>
            {state.checking ? (
              <YStack alignItems="center" paddingVertical={80}>
                <Spinner size="large" color={palette.accent} />
              </YStack>
            ) : (
              <YStack
                borderRadius={26}
                overflow="hidden"
                borderWidth={StyleSheet.hairlineWidth}
                borderColor={palette.border}
                backgroundColor={palette.card}>
                <LinearGradient
                  colors={[palette.accentSoft, 'transparent']}
                  start={{ x: 0.2, y: 0 }}
                  end={{ x: 0.8, y: 1 }}
                  style={StyleSheet.absoluteFill}
                />
                <YStack alignItems="center" paddingVertical={38} paddingHorizontal={26} gap={18}>
                  <Image
                    source={require('@/assets/images/icon.png')}
                    style={styles.heroIcon}
                    contentFit="cover"
                  />
                  <YStack alignItems="center" gap={6}>
                    <Text color={palette.text} fontSize={19} fontWeight="800">
                      登录酷狗账号
                    </Text>
                    <Text color={palette.textTertiary} fontSize={13} textAlign="center" lineHeight={19}>
                      同步你的歌单与收藏，获得完整的听歌体验
                    </Text>
                  </YStack>
                  <XStack
                    height={46}
                    paddingHorizontal={34}
                    borderRadius={23}
                    overflow="hidden"
                    alignItems="center"
                    justifyContent="center"
                    transition="quickest"
                    pressStyle={{ scale: 0.97, opacity: 0.9 }}
                    onPress={() => router.push('/login')}>
                    <LinearGradient
                      colors={[palette.gradientStart, palette.gradientEnd]}
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={StyleSheet.absoluteFill}
                    />
                    <Text color="#FFFFFF" fontSize={14.5} fontWeight="700">
                      立即登录
                    </Text>
                  </XStack>
                  {state.error ? (
                    <Text color={palette.danger} fontSize={12}>
                      {state.error}
                    </Text>
                  ) : null}
                </YStack>
              </YStack>
            )}
          </YStack>
        )}
      </ScrollView>

      <CreatePlaylistSheet open={createOpen} onOpenChange={setCreateOpen} />

      <SheetModal
        visible={queueOpen}
        title="最近播放"
        subtitle={queue.length ? `当前列表 · ${queue.length} 首` : '还没有播放记录'}
        onClose={() => setQueueOpen(false)}>
        {queue.length ? (
          queue.map((song, index) => (
            <SongListItem
              key={`${song.hash}-${index}`}
              track={song}
              active={false}
              onPress={() => {
                setQueueOpen(false);
                void playerActions.playTracks(queue, index);
              }}
            />
          ))
        ) : (
          <YStack alignItems="center" gap={8} paddingVertical={36}>
            <Ionicons name="time-outline" size={32} color={palette.textTertiary} />
            <Text color={palette.textTertiary} fontSize={13}>
              播放过的歌曲会出现在这里
            </Text>
          </YStack>
        )}
      </SheetModal>

      <SheetModal
        visible={statsOpen}
        title="听歌统计"
        subtitle={profile ? `ID ${profile.userid}` : undefined}
        onClose={() => setStatsOpen(false)}>
        {statsContent}
      </SheetModal>

      <SheetModal
        visible={toolsOpen}
        title="常用功能"
        subtitle="快捷入口"
        onClose={() => setToolsOpen(false)}>
        {toolsContent}
      </SheetModal>
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: {
    width: 64,
    height: 64,
    borderRadius: 32,
  },
  heroIcon: {
    width: 66,
    height: 66,
    borderRadius: 20,
  },
  statDivider: {
    width: StyleSheet.hairlineWidth,
    height: 30,
  },
  statRowDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 14,
    marginHorizontal: 10,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
});
