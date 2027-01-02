import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Artwork } from '@/components/ui/artwork';
import { SideMenu } from '@/components/ui/side-menu';
import { SongListItem } from '@/components/ui/song-list-item';
import { showToast } from '@/components/ui/toast';
import { playerActions, usePlayer } from '@/features/player/store';
import { showPlaybackError } from '@/features/player/play-error';
import type { PlayerTrack } from '@/features/player/types';
import { useQQHistory } from '@/features/qq/history';
import { resetQQLikesLocal, syncQQLikesFromQQ, useQQLiked } from '@/features/qq/likes';
import {
  claimQQSignIn,
  fetchQQPlaylistSongs,
  fetchQQSignInInfo,
  fetchQQUserPlaylists,
  getQQAccount,
  hydrateQQAccount,
  logoutQQ,
  refreshQQProfile,
  type QQAccount,
  type QQUserPlaylist,
} from '@/features/qq/qq-api';
import { usePalette } from '@/hooks/use-palette';

type MainTab = 'music' | 'likes' | 'recent';
type MusicFilter = 'recent' | 'created' | 'fav';

const MAIN_TABS: { key: MainTab; label: string }[] = [
  { key: 'music', label: '音乐' },
  { key: 'likes', label: '喜欢' },
  { key: 'recent', label: '最近' },
];

const MUSIC_FILTERS: { key: MusicFilter; label: string }[] = [
  { key: 'recent', label: '近期' },
  { key: 'created', label: '创建' },
  { key: 'fav', label: '收藏' },
];

export default function MeScreen() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const player = usePlayer();
  const likedTracks = useQQLiked();
  const history = useQQHistory();
  const [account, setAccount] = useState<QQAccount | null>(getQQAccount());
  const [signedToday, setSignedToday] = useState(false);
  const [signing, setSigning] = useState(false);
  const [playlists, setPlaylists] = useState<QQUserPlaylist[]>([]);
  const [playlistLoading, setPlaylistLoading] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [mainTab, setMainTab] = useState<MainTab>('music');
  const [musicFilter, setMusicFilter] = useState<MusicFilter>('recent');

  const refresh = useCallback(async () => {
    const acct = await hydrateQQAccount();
    setAccount(acct);
    if (!acct) {
      setSignedToday(false);
      setPlaylists([]);
      return;
    }
    try {
      const [info, fresh] = await Promise.all([
        fetchQQSignInInfo(),
        refreshQQProfile().catch(() => null),
      ]);
      if (fresh) setAccount(fresh);
      setSignedToday(info.signedToday);
    } catch {
      // 保留上次状态
    }
    void syncQQLikesFromQQ().catch(() => undefined);
    setPlaylistLoading(true);
    try {
      setPlaylists(await fetchQQUserPlaylists());
    } catch {
      setPlaylists([]);
    } finally {
      setPlaylistLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void refresh();
    }, [refresh])
  );

  const onClaim = useCallback(async () => {
    if (!account) {
      router.push('/qq-login');
      return;
    }
    if (signing || signedToday) return;
    setSigning(true);
    try {
      const result = await claimQQSignIn();
      if (result.success) {
        setSignedToday(true);
        showToast(result.rewardSeconds === 86400 ? '今日畅听卡已到账' : '签到成功');
      } else if (result.alreadyDone) {
        setSignedToday(true);
        showToast('今天已经领过了，明天再来');
      } else {
        showToast(result.message);
      }
    } catch (error) {
      const message = error instanceof Error && error.message ? error.message : '';
      if (/登录/.test(message)) showToast('登录已失效，请重新登录');
      else showToast('领取失败，请稍后重试');
    } finally {
      setSigning(false);
    }
  }, [account, signedToday, signing]);

  const onLogout = () => {
    Alert.alert('退出登录', '退出后每日推荐和畅听卡将不可用，确定退出当前 QQ 音乐账号？', [
      { text: '取消', style: 'cancel' },
      {
        text: '退出登录',
        style: 'destructive',
        onPress: () => {
          void logoutQQ().then(() => {
            resetQQLikesLocal();
            setAccount(null);
            setSignedToday(false);
            setPlaylists([]);
            showToast('已退出登录');
          });
        },
      },
    ]);
  };

  const playList = (tracks: PlayerTrack[], index: number) => {
    if (!tracks.length) return;
    void playerActions
      .playTracks(tracks, index)
      .then(() => router.push('/player'))
      .catch(showPlaybackError);
  };

  const playPlaylist = async (item: QQUserPlaylist) => {
    try {
      const res = await fetchQQPlaylistSongs(item.id, 1, 60);
      if (!res.tracks.length) {
        showToast('歌单里还没有歌曲');
        return;
      }
      playList(res.tracks, 0);
    } catch {
      showToast('播放失败，请稍后重试');
    }
  };

  const openPlaylistMenu = (item: QQUserPlaylist) => {
    Alert.alert(item.title, `${item.songCount} 首歌曲`, [
      { text: '播放全部', onPress: () => void playPlaylist(item) },
      {
        text: '打开歌单',
        onPress: () =>
          router.push(`/qq-playlist/${item.id}?dirid=${item.dirid ?? 0}&mine=1` as never),
      },
      { text: '取消', style: 'cancel' },
    ]);
  };

  const createdPlaylists = useMemo(
    () => playlists.filter((item) => item.dirid !== 201 && !/我喜欢的音乐|喜欢/.test(item.title)),
    [playlists]
  );

  const visiblePlaylists = musicFilter === 'created' ? createdPlaylists : playlists;
  const likedCover = likedTracks[0]?.coverUrl ?? null;

  const quickTiles: {
    label: string;
    icon: keyof typeof Ionicons.glyphMap;
    onPress: () => void;
  }[] = [
    { label: '最近', icon: 'time-outline', onPress: () => router.push('/qq-history' as never) },
    { label: '喜欢', icon: 'heart-outline', onPress: () => router.push('/qq-likes' as never) },
    { label: '会员', icon: 'gift-outline', onPress: () => void onClaim() },
    { label: '装扮', icon: 'shirt-outline', onPress: () => router.push('/settings' as never) },
  ];

  const renderPlaylistRow = (item: QQUserPlaylist) => (
    <Pressable
      key={item.id}
      onPress={() =>
        router.push(`/qq-playlist/${item.id}?dirid=${item.dirid ?? 0}&mine=1` as never)
      }
      style={({ pressed }) => [styles.listRow, { opacity: pressed ? 0.68 : 1 }]}>
      <Artwork uri={item.coverUrl} size={58} radius={6} />
      <View style={styles.listInfo}>
        <Text style={[styles.listTitle, { color: palette.text }]} numberOfLines={1}>
          {item.title}
        </Text>
        <Text style={[styles.listSub, { color: palette.textTertiary }]} numberOfLines={1}>
          歌单 · {item.songCount}首{item.creator ? ` · ${item.creator}` : ''}
        </Text>
      </View>
      <Pressable
        onPress={(event) => {
          event.stopPropagation();
          openPlaylistMenu(item);
        }}
        hitSlop={10}
        style={styles.moreButton}>
        <Ionicons name="ellipsis-vertical" size={17} color={palette.textTertiary} />
      </Pressable>
    </Pressable>
  );

  const renderLikedTracks = (list: PlayerTrack[]) => (
    <View>
      {list.map((track, index) => (
        <SongListItem
          key={`${track.hash}-${index}`}
          track={track}
          active={player.track?.hash === track.hash && player.track?.source === track.source}
          onPress={() => playList(list, index)}
        />
      ))}
    </View>
  );

  return (
    <View style={[styles.root, { backgroundColor: palette.background, paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable onPress={() => setMenuOpen(true)} hitSlop={10} style={styles.topIcon}>
          <Ionicons name="menu" size={26} color={palette.text} />
        </Pressable>
        <View style={{ flex: 1 }} />
        <Pressable onPress={() => router.push('/qq-playlists')} hitSlop={10} style={styles.topIcon}>
          <Ionicons name="add" size={27} color={palette.text} />
        </Pressable>
        <Pressable onPress={() => router.push('/qq-search')} hitSlop={10} style={styles.topIcon}>
          <Ionicons name="search-outline" size={24} color={palette.text} />
        </Pressable>
        <Pressable onPress={() => setMenuOpen(true)} hitSlop={10} style={styles.topIcon}>
          <Ionicons name="ellipsis-vertical" size={22} color={palette.text} />
        </Pressable>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingBottom: 100 }}>
        <Pressable
          onPress={() => (account ? setMenuOpen(true) : router.push('/qq-login'))}
          style={styles.profileArea}>
          <View
            style={[
              styles.avatarRing,
              { borderColor: palette.text, backgroundColor: palette.cardAlt },
            ]}>
            {account?.avatar ? (
              <Artwork uri={account.avatar} size={74} circle />
            ) : (
              <Ionicons name="person" size={38} color={palette.textTertiary} />
            )}
          </View>
          <View style={styles.nameRow}>
            <Text style={[styles.nickname, { color: palette.text }]} numberOfLines={1}>
              {account ? account.nickname || 'QQ音乐用户' : '未登录'}
            </Text>
            <Pressable
              onPress={(event) => {
                event.stopPropagation();
                void onClaim();
              }}
              style={[
                styles.vipBadge,
                { backgroundColor: signedToday ? palette.accentSoft : palette.cardAlt },
              ]}>
              <Ionicons
                name={signedToday ? 'checkmark-circle' : 'gift-outline'}
                size={11}
                color={signedToday ? palette.accent : palette.textSecondary}
              />
              <Text
                style={{
                  color: signedToday ? palette.accent : palette.textSecondary,
                  fontSize: 10.5,
                  fontWeight: '700',
                }}>
                {account ? (signedToday ? '畅听卡·已领' : '每日领会员') : '点击登录'}
              </Text>
            </Pressable>
          </View>
          <View style={styles.bioRow}>
            <Ionicons name="musical-notes-outline" size={12} color={palette.textTertiary} />
            <Text style={[styles.bioText, { color: palette.textTertiary }]} numberOfLines={1}>
              {account
                ? `QQ音乐用户 · 音乐ID ${account.musicid}`
                : '登录后同步歌单、每日推荐与畅听卡'}
            </Text>
          </View>
          <View style={styles.statsRow}>
            <View style={styles.statItem}>
              <Text style={[styles.statValue, { color: palette.text }]}>{playlists.length}</Text>
              <Text style={[styles.statLabel, { color: palette.textTertiary }]}>歌单</Text>
            </View>
            <View style={styles.statItem}>
              <Text style={[styles.statValue, { color: palette.text }]}>{likedTracks.length}</Text>
              <Text style={[styles.statLabel, { color: palette.textTertiary }]}>喜欢</Text>
            </View>
            <View style={styles.statItem}>
              <Text style={[styles.statValue, { color: palette.text }]}>{history.length}</Text>
              <Text style={[styles.statLabel, { color: palette.textTertiary }]}>最近</Text>
            </View>
            <View style={styles.statItem}>
              <Text style={[styles.statValue, { color: palette.text }]}>
                {signedToday ? '已领' : '待领'}
              </Text>
              <Text style={[styles.statLabel, { color: palette.textTertiary }]}>畅听卡</Text>
            </View>
          </View>
        </Pressable>

        <View style={styles.quickRow}>
          {quickTiles.map((tile) => (
            <Pressable
              key={tile.label}
              onPress={tile.onPress}
              style={({ pressed }) => [
                styles.quickTile,
                { backgroundColor: palette.card, opacity: pressed ? 0.65 : 1 },
              ]}>
              <Ionicons name={tile.icon} size={17} color={palette.text} />
              <Text style={[styles.quickLabel, { color: palette.text }]}>{tile.label}</Text>
            </Pressable>
          ))}
          <Pressable
            onPress={() => setMenuOpen(true)}
            style={({ pressed }) => [
              styles.quickGrid,
              { backgroundColor: palette.card, opacity: pressed ? 0.65 : 1 },
            ]}>
            <Ionicons name="grid-outline" size={19} color={palette.text} />
          </Pressable>
        </View>

        <Pressable
          onPress={() => void onClaim()}
          style={({ pressed }) => [
            styles.claimBanner,
            { backgroundColor: palette.card, opacity: pressed ? 0.8 : 1 },
          ]}>
          <LinearGradient
            colors={[palette.accentSoft, 'transparent']}
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={StyleSheet.absoluteFill}
          />
          <View style={styles.claimBannerText}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5 }}>
              <Ionicons name="sparkles" size={13} color={palette.accent} />
              <Text style={[styles.claimKicker, { color: palette.accent }]}>每日领会员</Text>
            </View>
            <Text style={[styles.claimTitle, { color: palette.text }]} numberOfLines={1}>
              {!account
                ? '登录 QQ 音乐，每天领 1 天会员'
                : signedToday
                  ? '今日畅听卡已到账，会员曲库免费听'
                  : '点击领取今天的 1 天畅听卡'}
            </Text>
          </View>
          <Ionicons name="chevron-forward" size={17} color={palette.textSecondary} />
        </Pressable>

        <View style={styles.tabRow}>
          {MAIN_TABS.map((item) => {
            const active = mainTab === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => setMainTab(item.key)}
                style={styles.tabItem}>
                <Text
                  style={[
                    styles.tabLabel,
                    {
                      color: active ? palette.text : palette.textTertiary,
                      fontWeight: active ? '800' : '500',
                    },
                  ]}>
                  {item.label}
                </Text>
                <View
                  style={[
                    styles.tabLine,
                    { backgroundColor: active ? palette.text : 'transparent' },
                  ]}
                />
              </Pressable>
            );
          })}
        </View>

        {mainTab === 'music' ? (
          <>
            <View style={styles.subTabRow}>
              {MUSIC_FILTERS.map((item) => {
                const active = musicFilter === item.key;
                return (
                  <Pressable
                    key={item.key}
                    onPress={() => setMusicFilter(item.key)}
                    style={({ pressed }) => [
                      styles.subTab,
                      { opacity: pressed ? 0.65 : 1 },
                    ]}>
                    <Text
                      style={[
                        styles.subTabText,
                        { color: active ? palette.text : palette.textTertiary },
                      ]}>
                      {item.label}
                    </Text>
                    {active ? (
                      <View style={[styles.subTabLine, { backgroundColor: palette.accent }]} />
                    ) : null}
                  </Pressable>
                );
              })}
              <View style={{ flex: 1 }} />
              <Pressable
                onPress={() => setMenuOpen(true)}
                hitSlop={8}
                style={{ paddingHorizontal: 14 }}>
                <Ionicons name="ellipsis-vertical" size={17} color={palette.textTertiary} />
              </Pressable>
            </View>

            {!account ? (
              <Pressable
                onPress={() => router.push('/qq-login')}
                style={[styles.loginPrompt, { backgroundColor: palette.card }]}>
                <Ionicons name="musical-notes-outline" size={24} color={palette.accent} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.loginTitle, { color: palette.text }]}>登录后查看你的歌单</Text>
                  <Text style={[styles.loginSub, { color: palette.textTertiary }]}>
                    同步 QQ 音乐账号收藏与创建的歌单
                  </Text>
                </View>
                <Text style={{ color: palette.accent, fontSize: 13, fontWeight: '700' }}>去登录</Text>
              </Pressable>
            ) : musicFilter === 'fav' ? (
              likedTracks.length ? (
                renderLikedTracks(likedTracks)
              ) : (
                <Text style={[styles.emptyText, { color: palette.textTertiary }]}>
                  还没有收藏歌曲，去点亮红心吧
                </Text>
              )
            ) : (
              <>
                {musicFilter === 'recent' ? (
                  <Pressable
                    onPress={() => router.push('/qq-likes')}
                    style={({ pressed }) => [styles.listRow, { opacity: pressed ? 0.68 : 1 }]}>
                    {likedCover ? (
                      <Artwork uri={likedCover} size={58} radius={6} />
                    ) : (
                      <LinearGradient
                        colors={['#35C987', '#1E7E54']}
                        style={styles.likedCover}>
                        <Ionicons name="heart" size={24} color="#FFFFFF" />
                      </LinearGradient>
                    )}
                    <View style={styles.listInfo}>
                      <Text style={[styles.listTitle, { color: palette.text }]}>我喜欢的音乐</Text>
                      <Text style={[styles.listSub, { color: palette.textTertiary }]}>
                        {likedTracks.length}首 · 来自 QQ 音乐收藏
                      </Text>
                    </View>
                    <Pressable
                      onPress={(event) => {
                        event.stopPropagation();
                        router.push('/qq-likes');
                      }}
                      hitSlop={10}
                      style={styles.moreButton}>
                      <Ionicons name="ellipsis-vertical" size={17} color={palette.textTertiary} />
                    </Pressable>
                  </Pressable>
                ) : null}
                {playlistLoading && !playlists.length ? (
                  <Text style={[styles.emptyText, { color: palette.textTertiary }]}>歌单加载中…</Text>
                ) : null}
                {visiblePlaylists.map(renderPlaylistRow)}
                {!playlistLoading && !visiblePlaylists.length && musicFilter === 'created' ? (
                  <Pressable
                    onPress={() => router.push('/qq-playlists')}
                    style={[styles.loginPrompt, { backgroundColor: palette.card }]}>
                    <Ionicons name="add-circle-outline" size={24} color={palette.accent} />
                    <Text style={[styles.loginTitle, { color: palette.text, flex: 1 }]}>
                      还没有创建歌单
                    </Text>
                    <Text style={{ color: palette.accent, fontSize: 13, fontWeight: '700' }}>去创建</Text>
                  </Pressable>
                ) : null}
              </>
            )}
          </>
        ) : null}

        {mainTab === 'likes' ? (
          !account ? (
            <Pressable
              onPress={() => router.push('/qq-login')}
              style={[styles.loginPrompt, { backgroundColor: palette.card }]}>
              <Text style={[styles.loginTitle, { color: palette.text, flex: 1 }]}>
                登录后同步「我喜欢的音乐」
              </Text>
              <Text style={{ color: palette.accent, fontSize: 13, fontWeight: '700' }}>去登录</Text>
            </Pressable>
          ) : likedTracks.length ? (
            renderLikedTracks(likedTracks)
          ) : (
            <Text style={[styles.emptyText, { color: palette.textTertiary }]}>
              还没有喜欢的歌曲
            </Text>
          )
        ) : null}

        {mainTab === 'recent' ? (
          history.length ? (
            <View>
              {history.slice(0, 30).map((entry, index) => (
                <SongListItem
                  key={`${entry.track.hash}-${entry.playedAt}`}
                  track={entry.track}
                  active={
                    player.track?.hash === entry.track.hash &&
                    player.track?.source === entry.track.source
                  }
                  onPress={() => playList(history.map((item) => item.track), index)}
                />
              ))}
            </View>
          ) : (
            <Text style={[styles.emptyText, { color: palette.textTertiary }]}>
              还没有听歌记录，去首页听一首吧
            </Text>
          )
        ) : null}
      </ScrollView>

      <SideMenu visible={menuOpen} onClose={() => setMenuOpen(false)} />
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    height: 46,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  topIcon: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  profileArea: {
    alignItems: 'center',
    paddingTop: 8,
    paddingHorizontal: 14,
  },
  avatarRing: {
    width: 82,
    height: 82,
    borderRadius: 41,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 3,
  },
  nameRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    marginTop: 10,
    maxWidth: '90%',
  },
  nickname: { fontSize: 22, fontWeight: '800' },
  vipBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    height: 21,
    borderRadius: 10.5,
    paddingHorizontal: 7,
  },
  bioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    marginTop: 7,
    maxWidth: '92%',
  },
  bioText: { fontSize: 11.5 },
  statsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    marginTop: 14,
    gap: 26,
  },
  statItem: { alignItems: 'center', minWidth: 38 },
  statValue: { fontSize: 16, fontWeight: '700' },
  statLabel: { fontSize: 11, marginTop: 3 },
  quickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 14,
    marginTop: 18,
  },
  quickTile: {
    flex: 1,
    height: 44,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  quickLabel: { fontSize: 13, fontWeight: '600' },
  quickGrid: {
    width: 46,
    height: 44,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  claimBanner: {
    marginHorizontal: 14,
    marginTop: 12,
    height: 56,
    borderRadius: 12,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    overflow: 'hidden',
    gap: 8,
  },
  claimBannerText: { flex: 1, gap: 4 },
  claimKicker: { fontSize: 10.5, fontWeight: '700' },
  claimTitle: { fontSize: 13.5, fontWeight: '700' },
  tabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 36,
    marginTop: 16,
    height: 42,
  },
  tabItem: { alignItems: 'center', gap: 6 },
  tabLabel: { fontSize: 17 },
  tabLine: { width: 22, height: 2.5, borderRadius: 2 },
  subTabRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 18,
    height: 42,
    gap: 22,
  },
  subTab: { height: 40, justifyContent: 'center', alignItems: 'center' },
  subTabText: { fontSize: 13.5, fontWeight: '600' },
  subTabLine: { position: 'absolute', bottom: 3, width: 16, height: 2.5, borderRadius: 2 },
  listRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 14,
    paddingVertical: 8,
    gap: 12,
  },
  likedCover: {
    width: 58,
    height: 58,
    borderRadius: 6,
    alignItems: 'center',
    justifyContent: 'center',
  },
  listInfo: { flex: 1, gap: 5 },
  listTitle: { fontSize: 15.5, fontWeight: '700' },
  listSub: { fontSize: 11.5 },
  moreButton: { width: 28, height: 36, alignItems: 'center', justifyContent: 'center' },
  loginPrompt: {
    marginHorizontal: 14,
    marginTop: 8,
    borderRadius: 12,
    padding: 16,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  loginTitle: { fontSize: 14, fontWeight: '700' },
  loginSub: { fontSize: 11.5, marginTop: 4 },
  emptyText: { textAlign: 'center', fontSize: 13, paddingVertical: 36 },
});
