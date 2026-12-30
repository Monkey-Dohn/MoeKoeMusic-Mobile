import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { startTransition, useEffect, useRef, useState } from 'react';
import { FlatList, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Spinner, Text, View, XStack, YStack } from 'tamagui';

import { Artwork } from '@/components/ui/artwork';
import { MaxContentWidth } from '@/constants/theme';
import { fetchAudiobooks, type Audiobook } from '@/features/audiobook/audiobook-api';
import { usePalette } from '@/hooks/use-palette';

export default function AudiobooksScreen() {
  const palette = usePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const requestIdRef = useRef(0);
  const [items, setItems] = useState<Audiobook[]>([]);
  const [page, setPage] = useState(1);
  const [hasMore, setHasMore] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState('');

  async function loadPage(nextPage: number) {
    const requestId = ++requestIdRef.current;
    if (nextPage === 1) {
      setLoading(true);
      setError('');
    } else {
      setLoadingMore(true);
    }
    try {
      const result = await fetchAudiobooks(nextPage);
      if (requestId !== requestIdRef.current) return;
      startTransition(() => {
        setItems((current) => {
          if (nextPage === 1) return result.items;
          const seen = new Set(current.map((item) => item.albumId));
          return [...current, ...result.items.filter((item) => !seen.has(item.albumId))];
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
          setItems([]);
          setError(caught instanceof Error ? caught.message : '听书内容加载失败');
        }
      });
    }
  }

  useEffect(() => {
    void loadPage(1);
  }, []);

  return (
    <View flex={1} backgroundColor={palette.background}>
      <FlatList
        data={loading || error ? [] : items}
        keyExtractor={(item) => item.albumId}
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
          paddingHorizontal: 14,
          paddingTop: insets.top + 8,
          paddingBottom: insets.bottom + 110,
          gap: 4,
        }}
        ListHeaderComponent={
          <XStack alignItems="center" gap={12} paddingBottom={12} paddingHorizontal={2}>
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
              听书
            </Text>
          </XStack>
        }
        ListEmptyComponent={
          <YStack alignItems="center" paddingVertical={70} gap={12}>
            {loading ? (
              <Spinner size="large" color={palette.accent} />
            ) : (
              <>
                <Ionicons name="cloud-offline-outline" size={38} color={palette.textTertiary} />
                <Text color={palette.textTertiary} fontSize={13}>
                  {error || '暂时没有听书内容'}
                </Text>
                <Text
                  color={palette.accent}
                  fontSize={14}
                  fontWeight="700"
                  pressStyle={{ opacity: 0.6 }}
                  onPress={() => void loadPage(1)}>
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
          <XStack
            gap={12}
            paddingVertical={10}
            paddingHorizontal={4}
            borderRadius={18}
            pressStyle={{ opacity: 0.72, backgroundColor: palette.cardAlt }}
            onPress={() =>
              router.push({
                pathname: '/audiobook/[id]',
                params: {
                  id: item.albumId,
                  name: item.name,
                  cover: item.coverUrl ?? '',
                  author: item.author,
                  intro: item.intro,
                },
              })
            }>
            <Artwork uri={item.coverUrl} size={76} radius={16} />
            <YStack flex={1} gap={4}>
              <Text color={palette.text} fontSize={15} fontWeight="700" numberOfLines={2}>
                {item.name}
              </Text>
              <Text color={palette.textSecondary} fontSize={12.5} numberOfLines={1}>
                {item.author}
                {item.tag ? ` · ${item.tag}` : ''}
              </Text>
              <Text color={palette.textTertiary} fontSize={11.5} numberOfLines={1}>
                {item.audioTotal ? `${item.audioTotal} 集` : '听书专辑'}
                {item.playCountText ? ` · ${item.playCountText} 播放` : ''}
              </Text>
            </YStack>
            <Ionicons name="chevron-forward" size={17} color={palette.textTertiary} />
          </XStack>
        )}
      />
    </View>
  );
}
