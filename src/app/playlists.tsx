import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { startTransition, useEffect, useRef, useState } from 'react';
import { FlatList, ScrollView, StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Spinner, Text, View, XStack, YStack } from 'tamagui';

import { PlaylistCard } from '@/components/ui/playlist-card';
import { MaxContentWidth } from '@/constants/theme';
import {
  fetchCategoryPlaylists,
  fetchPlaylistCategories,
  type DiscoverCategory,
  type DiscoverPlaylist,
} from '@/features/discover/discover-api';
import { usePalette } from '@/hooks/use-palette';

export default function PlaylistsScreen() {
  const palette = usePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const requestIdRef = useRef(0);
  const [categories, setCategories] = useState<DiscoverCategory[]>([]);
  const [mainTag, setMainTag] = useState(0);
  const [sonTag, setSonTag] = useState<number | null>(null);
  const [playlists, setPlaylists] = useState<DiscoverPlaylist[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  const contentWidth = Math.min(width, MaxContentWidth) - 32;
  const cardWidth = Math.max(88, Math.floor((contentWidth - 24) / 3));
  const activeMain = categories.find((item) => item.tagId === mainTag);
  const activeTag = activeMain && activeMain.sons.length && sonTag != null ? sonTag : mainTag;

  useEffect(() => {
    void loadCategories();
  }, []);

  async function loadCategories() {
    try {
      const items = await fetchPlaylistCategories();
      startTransition(() => {
        setCategories(items);
        setMainTag(0);
        setSonTag(null);
      });
      void loadPage(0, 1);
    } catch {
      void loadPage(0, 1);
    }
  }

  async function loadPage(tagId: number, nextPage: number) {
    const requestId = ++requestIdRef.current;
    if (nextPage === 1) {
      setLoading(true);
      setError('');
    } else {
      setLoadingMore(true);
    }
    try {
      const result = await fetchCategoryPlaylists(tagId, nextPage);
      if (requestId !== requestIdRef.current) return;
      startTransition(() => {
        setPlaylists((current) => {
          if (nextPage === 1) return result.playlists;
          const seen = new Set(current.map((item) => item.id));
          return [...current, ...result.playlists.filter((item) => !seen.has(item.id))];
        });
        setPage(nextPage);
        setHasMore(result.hasMore);
        setLoading(false);
        setLoadingMore(false);
      });
    } catch (caught) {
      if (requestId !== requestIdRef.current) return;
      startTransition(() => {
        setLoading(false);
        setLoadingMore(false);
        setHasMore(false);
        if (nextPage === 1) {
          setPlaylists([]);
          setError(caught instanceof Error ? caught.message : '歌单加载失败');
        }
      });
    }
  }

  function selectMain(item: DiscoverCategory) {
    setMainTag(item.tagId);
    const firstSon = item.sons.length ? item.sons[0].tagId : null;
    setSonTag(firstSon);
    void loadPage(firstSon ?? item.tagId, 1);
  }

  function selectSon(tagId: number) {
    setSonTag(tagId);
    void loadPage(tagId, 1);
  }

  return (
    <View flex={1} backgroundColor={palette.background}>
      <FlatList
        key={cardWidth}
        data={loading || error ? [] : playlists}
        keyExtractor={(item) => item.id}
        numColumns={3}
        showsVerticalScrollIndicator={false}
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (hasMore && !loading && !loadingMore) {
            void loadPage(activeTag, page + 1);
          }
        }}
        columnWrapperStyle={{ gap: 12, paddingHorizontal: 16 }}
        contentContainerStyle={{
          alignSelf: 'center',
          width: '100%',
          maxWidth: MaxContentWidth,
          gap: 16,
          paddingTop: insets.top + 8,
          paddingBottom: insets.bottom + 110,
        }}
        ListHeaderComponent={
          <YStack gap={12}>
            <XStack alignItems="center" gap={12} paddingHorizontal={16}>
              <XStack
                width={38}
                height={38}
                borderRadius={19}
                alignItems="center"
                justifyContent="center"
                backgroundColor={palette.card}
                borderWidth={StyleSheet.hairlineWidth}
                borderColor={palette.border}
                pressStyle={{ opacity: 0.6, scale: 0.94 }}
                onPress={() => router.back()}>
                <Ionicons name="chevron-back" size={20} color={palette.text} />
              </XStack>
              <Text color={palette.text} fontSize={24} fontWeight="800">
                歌单
              </Text>
            </XStack>
            {categories.length ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
                {categories.map((item) => {
                  const active = item.tagId === mainTag;
                  return (
                    <YStack
                      key={item.tagId}
                      paddingHorizontal={14}
                      paddingVertical={7}
                      borderRadius={999}
                      backgroundColor={active ? palette.accent : palette.card}
                      pressStyle={{ opacity: 0.7 }}
                      onPress={() => selectMain(item)}>
                      <Text color={active ? palette.onAccent : palette.textSecondary} fontSize={13} fontWeight="700">
                        {item.name}
                      </Text>
                    </YStack>
                  );
                })}
              </ScrollView>
            ) : null}
            {activeMain && activeMain.sons.length ? (
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={{ gap: 8, paddingHorizontal: 16 }}>
                {activeMain.sons.map((son) => {
                  const active = son.tagId === sonTag;
                  return (
                    <YStack
                      key={son.tagId}
                      paddingHorizontal={12}
                      paddingVertical={6}
                      borderRadius={999}
                      backgroundColor={active ? palette.accentSoft : palette.card}
                      borderWidth={StyleSheet.hairlineWidth}
                      borderColor={active ? palette.accentBorder : palette.border}
                      pressStyle={{ opacity: 0.7 }}
                      onPress={() => selectSon(son.tagId)}>
                      <Text color={active ? palette.accent : palette.textSecondary} fontSize={12.5} fontWeight="600">
                        {son.name}
                      </Text>
                    </YStack>
                  );
                })}
              </ScrollView>
            ) : null}
          </YStack>
        }
        ListEmptyComponent={
          <YStack alignItems="center" paddingVertical={70} gap={12}>
            {loading ? (
              <Spinner size="large" color={palette.accent} />
            ) : (
              <>
                <Ionicons name="cloud-offline-outline" size={38} color={palette.textTertiary} />
                <Text color={palette.textTertiary} fontSize={13}>
                  {error || '这个分类暂时没有歌单'}
                </Text>
                <Text
                  color={palette.accent}
                  fontSize={14}
                  fontWeight="700"
                  pressStyle={{ opacity: 0.6 }}
                  onPress={() => void loadPage(activeTag, 1)}>
                  重新加载
                </Text>
              </>
            )}
          </YStack>
        }
        ListFooterComponent={
          loadingMore ? (
            <XStack justifyContent="center" paddingVertical={16}>
              <Spinner color={palette.accent} />
            </XStack>
          ) : null
        }
        renderItem={({ item }) => (
          <PlaylistCard
            title={item.title}
            coverUrl={item.coverUrl}
            playCountText={item.playCountText}
            width={cardWidth}
            onPress={() =>
              router.push({
                pathname: '/playlist/[id]',
                params: { id: item.id, name: item.title, cover: item.coverUrl ?? '' },
              })
            }
          />
        )}
      />
    </View>
  );
}
