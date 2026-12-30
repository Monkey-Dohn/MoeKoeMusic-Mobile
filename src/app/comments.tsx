import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { startTransition, useEffect, useRef, useState } from 'react';
import { FlatList, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Spinner, Text, View, XStack, YStack } from 'tamagui';

import { MaxContentWidth } from '@/constants/theme';
import { fetchSongComments, type SongComment } from '@/features/comment/comment-api';
import { usePlayer } from '@/features/player/store';
import { usePalette } from '@/hooks/use-palette';

export default function CommentsScreen() {
  const palette = usePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { track } = usePlayer();
  const params = useLocalSearchParams<{ mix?: string; title?: string; artist?: string }>();
  const mixParam = typeof params.mix === 'string' ? params.mix : '';
  const titleParam = typeof params.title === 'string' ? params.title : '';
  const artistParam = typeof params.artist === 'string' ? params.artist : '';

  const mixsongId = mixParam || track?.albumAudioId || '';
  const songTitle = titleParam || track?.title || '';
  const songArtist = artistParam || track?.artist || '';
  const requestIdRef = useRef(0);
  const [comments, setComments] = useState<SongComment[]>([]);
  const [total, setTotal] = useState(0);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(Boolean(mixsongId));
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  async function loadPage(nextPage: number) {
    if (!mixsongId) {
      setLoading(false);
      return;
    }
    const requestId = ++requestIdRef.current;
    if (nextPage === 1) {
      setLoading(true);
      setError('');
    } else {
      setLoadingMore(true);
    }
    try {
      const result = await fetchSongComments(mixsongId, nextPage);
      if (requestId !== requestIdRef.current) return;
      startTransition(() => {
        setComments((current) => {
          if (nextPage === 1) return result.comments;
          const seen = new Set(current.map((item) => item.id));
          return [...current, ...result.comments.filter((item) => !seen.has(item.id))];
        });
        setTotal(result.total);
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
          setComments([]);
          setError(caught instanceof Error ? caught.message : '评论加载失败');
        }
      });
    }
  }

  useEffect(() => {
    void loadPage(1);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [mixsongId]);

  return (
    <View flex={1} backgroundColor={palette.background}>
      <FlatList
        data={loading || error ? [] : comments}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        onEndReachedThreshold={0.5}
        onEndReached={() => {
          if (hasMore && !loading && !loadingMore) {
            void loadPage(page + 1);
          }
        }}
        contentContainerStyle={{
          alignSelf: 'center',
          width: '100%',
          maxWidth: MaxContentWidth,
          paddingHorizontal: 16,
          paddingTop: insets.top + 8,
          paddingBottom: insets.bottom + 40,
        }}
        ListHeaderComponent={
          <YStack gap={12} paddingBottom={10}>
            <XStack alignItems="center" gap={12}>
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
              <Text flex={1} color={palette.text} fontSize={22} fontWeight="800">
                歌曲评论
              </Text>
            </XStack>
            {songTitle ? (
              <YStack gap={3}>
                <Text color={palette.text} fontSize={15} fontWeight="700" numberOfLines={1}>
                  {songTitle}
                </Text>
                <Text color={palette.textTertiary} fontSize={12.5} numberOfLines={1}>
                  {songArtist}
                  {total > 0 ? ` · ${total} 条评论` : ''}
                </Text>
              </YStack>
            ) : null}
          </YStack>
        }
        ListEmptyComponent={
          <YStack alignItems="center" paddingVertical={64} gap={12} paddingHorizontal={24}>
            {!mixsongId ? (
              <>
                <Ionicons name="chatbubble-ellipses-outline" size={38} color={palette.textTertiary} />
                <Text color={palette.textTertiary} fontSize={13} textAlign="center">
                  先播放一首歌，或从歌曲菜单里点「查看评论」
                </Text>
                <Text
                  color={palette.accent}
                  fontSize={14}
                  fontWeight="700"
                  pressStyle={{ opacity: 0.6 }}
                  onPress={() => router.push('/search')}>
                  去搜索歌曲
                </Text>
              </>
            ) : loading ? (
              <Spinner size="large" color={palette.accent} />
            ) : (
              <>
                <Ionicons name="chatbubble-ellipses-outline" size={38} color={palette.textTertiary} />
                <Text color={palette.textTertiary} fontSize={13} textAlign="center">
                  {error || '这首歌暂时没有评论'}
                </Text>
                {error ? (
                  <Text
                    color={palette.accent}
                    fontSize={14}
                    fontWeight="700"
                    pressStyle={{ opacity: 0.6 }}
                    onPress={() => void loadPage(1)}>
                    重新加载
                  </Text>
                ) : null}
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
          <YStack gap={8} paddingVertical={12} borderBottomWidth={StyleSheet.hairlineWidth} borderColor={palette.border}>
            <XStack alignItems="center" gap={10}>
              {item.avatarUrl ? (
                <Image source={{ uri: item.avatarUrl }} style={styles.avatar} contentFit="cover" />
              ) : (
                <XStack width={34} height={34} borderRadius={17} backgroundColor={palette.cardAlt} alignItems="center" justifyContent="center">
                  <Ionicons name="person" size={16} color={palette.textTertiary} />
                </XStack>
              )}
              <YStack flex={1} gap={2}>
                <Text color={palette.textSecondary} fontSize={13} fontWeight="700" numberOfLines={1}>
                  {item.userName}
                </Text>
                {item.timeText ? (
                  <Text color={palette.textTertiary} fontSize={11} numberOfLines={1}>
                    {item.timeText}
                  </Text>
                ) : null}
              </YStack>
              <XStack alignItems="center" gap={4}>
                <Ionicons name="heart-outline" size={15} color={palette.textTertiary} />
                <Text color={palette.textTertiary} fontSize={12}>
                  {item.likes > 0 ? item.likes : ''}
                </Text>
              </XStack>
            </XStack>
            <Text color={palette.text} fontSize={14} lineHeight={21}>
              {item.content}
            </Text>
            {item.replyCount > 0 ? (
              <Text color={palette.textTertiary} fontSize={11.5}>
                {item.replyCount} 条回复
              </Text>
            ) : null}
          </YStack>
        )}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  avatar: {
    width: 34,
    height: 34,
    borderRadius: 17,
  },
});
