import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { useRef, useState } from 'react';
import { ActivityIndicator, FlatList, Keyboard, Pressable, StyleSheet, Text, TextInput, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SongListItem } from '@/components/ui/song-list-item';
import { showToast } from '@/components/ui/toast';
import { playerActions, usePlayer } from '@/features/player/store';
import type { PlayerTrack } from '@/features/player/types';
import { searchQQSongs } from '@/features/qq/qq-api';
import { usePalette } from '@/hooks/use-palette';

const HOT_KEYWORDS = ['周杰伦', '林俊杰', '邓紫棋', '陈奕迅', '薛之谦', '五月天', '热门歌曲', '纯音乐'];
const PAGE_SIZE = 30;

export default function QQSearchScreen() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const player = usePlayer();
  const inputRef = useRef<TextInput>(null);
  const [keyword, setKeyword] = useState('');
  const [submitted, setSubmitted] = useState('');
  const [tracks, setTracks] = useState<PlayerTrack[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');
  const runId = useRef(0);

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
    setError('');
    setTracks([]);
    setPage(1);
    setHasMore(false);
    try {
      const result = await searchQQSongs(query, 1, PAGE_SIZE);
      if (id !== runId.current) return;
      setTracks(result.tracks);
      setTotal(result.total);
      setHasMore(result.hasMore);
    } catch (err) {
      if (id !== runId.current) return;
      setError(err instanceof Error && err.message ? err.message : '搜索失败，请稍后重试');
    } finally {
      if (id === runId.current) setLoading(false);
    }
  };

  const loadMore = async () => {
    if (loadingMore || !hasMore || !submitted) return;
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

  const play = async (index: number) => {
    if (!tracks.length) return;
    await playerActions.playTracks(tracks, index);
    router.push('/player');
  };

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

      {loading ? (
        <View style={styles.center}>
          <ActivityIndicator color={palette.accent} />
          <Text style={[styles.statusText, { color: palette.textTertiary }]}>正在搜索「{submitted}」…</Text>
        </View>
      ) : null}

      {!loading && submitted ? (
        <FlatList
          data={tracks}
          keyExtractor={(item, index) => `${item.hash}-${index}`}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={{ paddingHorizontal: 6, paddingBottom: 172 }}
          ListHeaderComponent={
            <View style={styles.resultHead}>
              <Text style={[styles.resultCount, { color: palette.textTertiary }]}>
                {error ? error : `「${submitted}」共找到 ${total} 首歌曲`}
              </Text>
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
                void play(index).catch(() => showToast('播放失败'));
              }}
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
  center: { alignItems: 'center', paddingTop: 48, gap: 10 },
  statusText: { textAlign: 'center', fontSize: 13 },
  resultHead: { paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 },
  resultCount: { fontSize: 12 },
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
