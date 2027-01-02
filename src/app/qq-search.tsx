import { Ionicons } from '@expo/vector-icons';
import { router, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  FlatList,
  Keyboard,
  Pressable,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Artwork } from '@/components/ui/artwork';
import { SongListItem } from '@/components/ui/song-list-item';
import { showToast } from '@/components/ui/toast';
import { playerActions, usePlayer } from '@/features/player/store';
import { showPlaybackError } from '@/features/player/play-error';
import type { PlayerTrack } from '@/features/player/types';
import {
  searchQQSmartSuggestions,
  searchQQSongs,
  type QQAlbum,
  type QQArtist,
} from '@/features/qq/qq-api';
import { usePalette } from '@/hooks/use-palette';

const HOT_KEYWORDS = ['周杰伦', '林俊杰', '邓紫棋', '陈奕迅', '薛之谦', '五月天', '热门歌曲', '纯音乐'];
const PAGE_SIZE = 30;

type SearchTab = 'song' | 'artist' | 'album';

function httpsUrl(url?: string | null): string | null {
  const value = (url ?? '').trim();
  if (!value) return null;
  if (value.startsWith('http://')) return `https://${value.slice(7)}`;
  return value;
}

function qqArtistAvatar(mid: string): string {
  return `https://y.gtimg.cn/music/photo_new/T001R300x300M000${mid}.jpg`;
}

function qqAlbumCover(mid: string): string {
  return `https://y.gtimg.cn/music/photo_new/T002R300x300M000${mid}.jpg`;
}

export default function QQSearchScreen() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const player = usePlayer();
  const inputRef = useRef<TextInput>(null);
  const params = useLocalSearchParams<{ q?: string; tab?: string }>();
  const initialQueryRef = useRef(false);
  const [keyword, setKeyword] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [tab, setTab] = useState<SearchTab>('song');

  const [tracks, setTracks] = useState<PlayerTrack[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [singers, setSingers] = useState<QQArtist[]>([]);
  const [albums, setAlbums] = useState<QQAlbum[]>([]);

  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const runId = useRef(0);

  const resetResult = () => {
    setTracks([]);
    setTotal(0);
    setPage(1);
    setHasMore(false);
    setSingers([]);
    setAlbums([]);
    setError('');
  };

  const runSearch = async (raw: string) => {
    const query = raw.trim();
    if (!query) {
      showToast('输入歌名、歌手或专辑');
      return;
    }
    Keyboard.dismiss();
    const id = ++runId.current;
    setSubmitted(query);
    setLoading(true);
    resetResult();
    try {
      const [songRes, smartRes] = await Promise.allSettled([
        searchQQSongs(query, 1, PAGE_SIZE),
        searchQQSmartSuggestions(query),
      ]);
      if (id !== runId.current) return;

      let songTracks: PlayerTrack[] = [];
      if (songRes.status === 'fulfilled') {
        songTracks = songRes.value.tracks;
        setTracks(songTracks);
        setTotal(songRes.value.total);
        setHasMore(songRes.value.hasMore);
      } else {
        const reason = songRes.reason;
        setError(reason instanceof Error && reason.message ? reason.message : '搜索失败，请稍后重试');
      }

      const nextSingers: QQArtist[] = [];
      const nextAlbums: QQAlbum[] = [];
      if (smartRes.status === 'fulfilled') {
        for (const item of smartRes.value.singers) {
          nextSingers.push({ ...item, avatarUrl: httpsUrl(item.avatarUrl) || qqArtistAvatar(item.mid) });
        }
        for (const item of smartRes.value.albums) {
          nextAlbums.push({ ...item, coverUrl: httpsUrl(item.coverUrl) || qqAlbumCover(item.mid) });
        }
      }
      // 从歌曲结果中提取歌手/专辑，补充 smartbox 没覆盖到的候选
      const singerSeen = new Set(nextSingers.map((item) => item.mid));
      const albumSeen = new Set(nextAlbums.map((item) => item.mid));
      for (const track of songTracks) {
        if (track.artistMid && !singerSeen.has(track.artistMid)) {
          singerSeen.add(track.artistMid);
          nextSingers.push({
            mid: track.artistMid,
            name: track.artist.split('/')[0] || track.artist || '未知歌手',
            avatarUrl: qqArtistAvatar(track.artistMid),
          });
        }
        if (track.albumMid && track.album && !albumSeen.has(track.albumMid)) {
          albumSeen.add(track.albumMid);
          nextAlbums.push({
            mid: track.albumMid,
            name: track.album,
            coverUrl: httpsUrl(track.coverUrl) || qqAlbumCover(track.albumMid),
            artist: track.artist.split('/')[0] || track.artist || '未知歌手',
          });
        }
      }
      setSingers(nextSingers);
      setAlbums(nextAlbums);
    } finally {
      if (id === runId.current) setLoading(false);
    }
  };

  const loadMore = async () => {
    if (loadingMore || !hasMore || !submitted || tab !== 'song') return;
    const id = runId.current;
    const next = page + 1;
    setLoadingMore(true);
    try {
      const result = await searchQQSongs(submitted, next, PAGE_SIZE);
      if (id !== runId.current) return;
      setTracks((prev) => {
        const seen = new Set(prev.map((item) => item.hash));
        return [...prev, ...result.tracks.filter((item) => !seen.has(item.hash))];
      });
      setPage(next);
      setHasMore(result.hasMore);
      setTotal(result.total);
    } catch {
      showToast('加载更多失败');
    } finally {
      setLoadingMore(false);
    }
  };

  useEffect(() => {
    if (initialQueryRef.current) return;
    initialQueryRef.current = true;
    const q = Array.isArray(params.q) ? params.q[0] : params.q;
    const tabParam = Array.isArray(params.tab) ? params.tab[0] : params.tab;
    if (tabParam === 'artist' || tabParam === 'album' || tabParam === 'song') {
      setTab(tabParam);
    }
    if (q) {
      setKeyword(q);
      void runSearch(q);
    }
    // 仅在首次进入页面时读取路由参数
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const play = async (index: number) => {
    if (!tracks.length) return;
    await playerActions.playTracks(tracks, index);
    router.push('/player');
  };

  const openArtist = (item: QQArtist) => {
    const avatar = item.avatarUrl ? `&avatar=${encodeURIComponent(item.avatarUrl)}` : '';
    router.push(`/qq-artist/${encodeURIComponent(item.mid)}?name=${encodeURIComponent(item.name)}${avatar}`);
  };

  const openAlbum = (item: QQAlbum) => {
    const cover = item.coverUrl ? `&cover=${encodeURIComponent(item.coverUrl)}` : '';
    const artist = item.artist ? `&artist=${encodeURIComponent(item.artist)}` : '';
    router.push(`/qq-album/${encodeURIComponent(item.mid)}?name=${encodeURIComponent(item.name)}${cover}${artist}`);
  };

  const openTrackMore = (track: PlayerTrack) => {
    const buttons: { text: string; style?: 'cancel' | 'destructive' | 'default'; onPress?: () => void }[] = [];
    if (track.artistMid) {
      buttons.push({
        text: '查看歌手',
        onPress: () => {
          const name = track.artist.split('/')[0] || track.artist || '歌手';
          router.push(
            `/qq-artist/${encodeURIComponent(track.artistMid!)}?name=${encodeURIComponent(name)}`
          );
        },
      });
    }
    if (track.albumMid) {
      buttons.push({
        text: '查看专辑',
        onPress: () => {
          const cover = track.coverUrl ? `&cover=${encodeURIComponent(track.coverUrl)}` : '';
          router.push(
            `/qq-album/${encodeURIComponent(track.albumMid!)}?name=${encodeURIComponent(track.album || '专辑')}&artist=${encodeURIComponent(track.artist || '')}${cover}`
          );
        },
      });
    }
    buttons.push({ text: '取消', style: 'cancel' });
    Alert.alert(track.title, track.artist || '歌曲', buttons);
  };

  const headerText = error
    ? error
    : tab === 'song'
      ? `「${submitted}」共找到 ${total} 首歌曲`
      : tab === 'artist'
        ? `找到 ${singers.length} 位歌手`
        : `找到 ${albums.length} 张专辑`;

  return (
    <View style={[styles.root, { backgroundColor: palette.background, paddingTop: insets.top }]}>
      <View style={styles.header}>
        <View style={{ flexDirection: 'row', alignItems: 'center', marginBottom: 12 }}>
          <Pressable onPress={() => router.back()} hitSlop={10} style={{ marginRight: 8 }}>
            <Ionicons name="chevron-back" size={25} color={palette.text} />
          </Pressable>
          <Text style={[styles.title, { color: palette.text, marginBottom: 0 }]}>搜索</Text>
        </View>
        <View
          style={[
            styles.searchBox,
            { backgroundColor: palette.card, borderColor: palette.border },
          ]}>
          <Ionicons name="search-outline" size={18} color={palette.textTertiary} />
          <TextInput
            ref={inputRef}
            value={keyword}
            onChangeText={setKeyword}
            onSubmitEditing={() => void runSearch(keyword)}
            placeholder="搜索歌曲、歌手、专辑"
            placeholderTextColor={palette.textTertiary}
            returnKeyType="search"
            autoCorrect={false}
            style={[styles.input, { color: palette.text }]}
          />
          {keyword ? (
            <Pressable
              onPress={() => {
                setKeyword('');
                inputRef.current?.focus();
              }}
              hitSlop={8}>
              <Ionicons name="close-circle" size={17} color={palette.textTertiary} />
            </Pressable>
          ) : null}
          <Pressable
            onPress={() => void runSearch(keyword)}
            style={({ pressed }) => [
              styles.searchButton,
              { backgroundColor: palette.accent, opacity: pressed ? 0.8 : 1 },
            ]}>
            <Text style={styles.searchButtonText}>搜索</Text>
          </Pressable>
        </View>
      </View>

      {!submitted && !loading ? (
        <View style={{ paddingHorizontal: 18, paddingTop: 14 }}>
          <Text style={[styles.blockTitle, { color: palette.text }]}>热门搜索</Text>
          <View style={styles.hotWrap}>
            {HOT_KEYWORDS.map((item) => (
              <Pressable
                key={item}
                onPress={() => {
                  setKeyword(item);
                  void runSearch(item);
                }}
                style={({ pressed }) => [
                  styles.hotChip,
                  {
                    backgroundColor: palette.card,
                    borderColor: palette.border,
                    opacity: pressed ? 0.7 : 1,
                  },
                ]}>
                <Text style={{ color: palette.textSecondary, fontSize: 13 }}>{item}</Text>
              </Pressable>
            ))}
          </View>
          <Text style={[styles.tip, { color: palette.textTertiary }]}>
            也可以直接对小爱同学说「播放 xx 的歌」，会自动在 QQ 音乐曲库搜索播放。
          </Text>
        </View>
      ) : null}

      {submitted ? (
        <View style={[styles.tabs, { borderBottomColor: palette.border }]}>
          {(
            [
              { key: 'song', label: '单曲' },
              { key: 'artist', label: '歌手' },
              { key: 'album', label: '专辑' },
            ] as const
          ).map((item) => {
            const active = tab === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => setTab(item.key)}
                style={({ pressed }) => [styles.tabItem, { opacity: pressed ? 0.7 : 1 }]}>
                <Text
                  style={[
                    styles.tabText,
                    { color: active ? palette.accent : palette.textSecondary, fontWeight: active ? '800' : '500' },
                  ]}>
                  {item.label}
                </Text>
                <View
                  style={[
                    styles.tabIndicator,
                    { backgroundColor: active ? palette.accent : 'transparent' },
                  ]}
                />
              </Pressable>
            );
          })}
        </View>
      ) : null}

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={palette.accent} />
          <Text style={[styles.statusText, { color: palette.textTertiary }]}>正在搜索「{submitted}」…</Text>
        </View>
      ) : null}

      {!loading && submitted && tab === 'song' ? (
        <FlatList
          data={tracks}
          keyExtractor={(item, index) => `${item.hash}-${index}`}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 6, paddingBottom: 172 }}
          ListHeaderComponent={
            <View style={styles.resultHead}>
              <Text style={[styles.resultCount, { color: palette.textTertiary }]}>{headerText}</Text>
            </View>
          }
          ListEmptyComponent={
            error ? null : (
              <Text style={[styles.statusText, { color: palette.textTertiary, paddingTop: 40 }]}>
                没有找到相关歌曲，换个关键词试试
              </Text>
            )
          }
          renderItem={({ item, index }) => (
            <SongListItem
              track={item}
              active={player.track?.hash === item.hash && player.track?.source === 'qq'}
              onPress={() => {
                void play(index).catch(showPlaybackError);
              }}
              onMore={
                item.artistMid || item.albumMid
                  ? () => openTrackMore(item)
                  : undefined
              }
            />
          )}
          ListFooterComponent={
            tracks.length ? (
              hasMore ? (
                <Pressable
                  onPress={() => void loadMore()}
                  disabled={loadingMore}
                  style={({ pressed }) => [
                    styles.moreButton,
                    { borderColor: palette.border, opacity: pressed ? 0.7 : 1 },
                  ]}>
                  {loadingMore ? (
                    <ActivityIndicator size="small" color={palette.accent} />
                  ) : (
                    <Text style={{ color: palette.accent, fontSize: 13, fontWeight: '600' }}>
                      加载更多
                    </Text>
                  )}
                </Pressable>
              ) : (
                <Text style={[styles.endText, { color: palette.textTertiary }]}>— 已经到底了 —</Text>
              )
            ) : null
          }
        />
      ) : null}

      {!loading && submitted && tab === 'artist' ? (
        <FlatList
          data={singers}
          keyExtractor={(item) => item.mid}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 172 }}
          ListHeaderComponent={
            <View style={styles.resultHeadPlain}>
              <Text style={[styles.resultCount, { color: palette.textTertiary }]}>{headerText}</Text>
            </View>
          }
          ListEmptyComponent={
            <Text style={[styles.statusText, { color: palette.textTertiary, paddingTop: 40 }]}>
              {error ? error : `没有找到「${submitted}」相关的歌手`}
            </Text>
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => openArtist(item)}
              style={({ pressed }) => [styles.personRow, { opacity: pressed ? 0.7 : 1 }]}>
              <Artwork uri={item.avatarUrl} size={54} radius={27} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.personName, { color: palette.text }]} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={[styles.personSub, { color: palette.textTertiary }]}>歌手</Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={palette.textTertiary} />
            </Pressable>
          )}
        />
      ) : null}

      {!loading && submitted && tab === 'album' ? (
        <FlatList
          data={albums}
          keyExtractor={(item) => item.mid}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 16, paddingBottom: 172 }}
          ListHeaderComponent={
            <View style={styles.resultHeadPlain}>
              <Text style={[styles.resultCount, { color: palette.textTertiary }]}>{headerText}</Text>
            </View>
          }
          ListEmptyComponent={
            <Text style={[styles.statusText, { color: palette.textTertiary, paddingTop: 40 }]}>
              {error ? error : `没有找到「${submitted}」相关的专辑`}
            </Text>
          }
          renderItem={({ item }) => (
            <Pressable
              onPress={() => openAlbum(item)}
              style={({ pressed }) => [styles.personRow, { opacity: pressed ? 0.7 : 1 }]}>
              <Artwork uri={item.coverUrl} size={54} radius={8} />
              <View style={{ flex: 1 }}>
                <Text style={[styles.personName, { color: palette.text }]} numberOfLines={1}>
                  {item.name}
                </Text>
                <Text style={[styles.personSub, { color: palette.textTertiary }]} numberOfLines={1}>
                  {item.artist || '未知歌手'}
                </Text>
              </View>
              <Ionicons name="chevron-forward" size={18} color={palette.textTertiary} />
            </Pressable>
          )}
        />
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: { paddingHorizontal: 18, paddingTop: 10, paddingBottom: 8 },
  title: { fontSize: 22, fontWeight: '800' },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 7,
    height: 44,
    borderRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    paddingLeft: 14,
    paddingRight: 5,
  },
  input: { flex: 1, fontSize: 14, paddingVertical: 0 },
  searchButton: {
    height: 34,
    paddingHorizontal: 15,
    borderRadius: 17,
    justifyContent: 'center',
  },
  searchButtonText: { color: '#FFFFFF', fontSize: 13, fontWeight: '700' },
  blockTitle: { fontSize: 15, fontWeight: '700', marginBottom: 12 },
  hotWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 9 },
  hotChip: {
    height: 34,
    paddingHorizontal: 14,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  tip: { fontSize: 12, lineHeight: 18, marginTop: 22 },
  tabs: {
    flexDirection: 'row',
    paddingHorizontal: 18,
    gap: 26,
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginHorizontal: 0,
  },
  tabItem: { alignItems: 'center', paddingTop: 6 },
  tabText: { fontSize: 15 },
  tabIndicator: { marginTop: 6, width: 20, height: 3, borderRadius: 2 },
  center: { alignItems: 'center', paddingTop: 48, gap: 10 },
  statusText: { textAlign: 'center', fontSize: 13 },
  resultHead: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 },
  resultHeadPlain: { paddingTop: 12, paddingBottom: 4 },
  resultCount: { fontSize: 12 },
  personRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 9,
  },
  personName: { fontSize: 15, fontWeight: '600', marginBottom: 3 },
  personSub: { fontSize: 12 },
  moreButton: {
    alignSelf: 'center',
    marginTop: 10,
    height: 36,
    paddingHorizontal: 26,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  endText: { textAlign: 'center', fontSize: 11, paddingVertical: 16 },
});
