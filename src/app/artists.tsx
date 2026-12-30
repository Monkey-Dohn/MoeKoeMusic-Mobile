import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { startTransition, useEffect, useState } from 'react';
import { FlatList, StyleSheet, useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Spinner, Text, View, XStack, YStack } from 'tamagui';

import { Artwork } from '@/components/ui/artwork';
import { MaxContentWidth } from '@/constants/theme';
import { fetchSingerList, type SingerItem, type SingerSexFilter } from '@/features/artist/singer-api';
import { usePalette } from '@/hooks/use-palette';

const FILTERS: { value: SingerSexFilter; label: string }[] = [
  { value: 0, label: '全部' },
  { value: 1, label: '男歌手' },
  { value: 2, label: '女歌手' },
  { value: 3, label: '组合' },
];

function formatFans(count: number): string {
  if (count <= 0) return '';
  if (count >= 100000000) return `${(count / 100000000).toFixed(1)}亿粉丝`;
  if (count >= 10000) return `${(count / 10000).toFixed(1)}万粉丝`;
  return `${count}粉丝`;
}

export default function ArtistsScreen() {
  const palette = usePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const [filter, setFilter] = useState<SingerSexFilter>(0);
  const [singers, setSingers] = useState<SingerItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const contentWidth = Math.min(width, MaxContentWidth) - 28;
  const cardWidth = Math.max(88, Math.floor((contentWidth - 24) / 3));

  async function load(nextFilter: SingerSexFilter) {
    setLoading(true);
    setError('');
    try {
      const items = await fetchSingerList(nextFilter, 0);
      startTransition(() => {
        setSingers(items);
        setLoading(false);
      });
    } catch (caught) {
      startTransition(() => {
        setSingers([]);
        setLoading(false);
        setError(caught instanceof Error ? caught.message : '歌手加载失败');
      });
    }
  }

  useEffect(() => {
    void load(filter);
  }, [filter]);

  return (
    <View flex={1} backgroundColor={palette.background}>
      <FlatList
        key={cardWidth}
        data={loading || error ? [] : singers}
        keyExtractor={(item) => item.id}
        numColumns={3}
        showsVerticalScrollIndicator={false}
        columnWrapperStyle={{ gap: 12, paddingHorizontal: 14 }}
        contentContainerStyle={{
          alignSelf: 'center',
          width: '100%',
          maxWidth: MaxContentWidth,
          gap: 18,
          paddingTop: insets.top + 8,
          paddingBottom: insets.bottom + 28,
        }}
        ListHeaderComponent={
          <YStack gap={14}>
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
                歌手
              </Text>
            </XStack>
            <XStack gap={8} paddingHorizontal={16}>
              {FILTERS.map((item) => {
                const active = item.value === filter;
                return (
                  <YStack
                    key={item.value}
                    paddingHorizontal={14}
                    paddingVertical={7}
                    borderRadius={999}
                    backgroundColor={active ? palette.accent : palette.card}
                    pressStyle={{ opacity: 0.7 }}
                    onPress={() => setFilter(item.value)}>
                    <Text color={active ? palette.onAccent : palette.textSecondary} fontSize={13} fontWeight="700">
                      {item.label}
                    </Text>
                  </YStack>
                );
              })}
            </XStack>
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
                  {error || '暂时没有歌手数据'}
                </Text>
                <Text
                  color={palette.accent}
                  fontSize={14}
                  fontWeight="700"
                  pressStyle={{ opacity: 0.6 }}
                  onPress={() => void load(filter)}>
                  重新加载
                </Text>
              </>
            )}
          </YStack>
        }
        renderItem={({ item }) => (
          <YStack
            width={cardWidth}
            alignItems="center"
            gap={7}
            pressStyle={{ opacity: 0.7, scale: 0.98 }}
            onPress={() =>
              router.push({
                pathname: '/artist/[id]',
                params: { id: item.id, name: item.name, avatar: item.avatarUrl ?? '' },
              })
            }>
            <Artwork uri={item.avatarUrl} size={Math.min(84, cardWidth - 8)} radius={0} circle />
            <Text color={palette.text} fontSize={13} fontWeight="700" numberOfLines={1} textAlign="center">
              {item.name}
            </Text>
            <Text color={palette.textTertiary} fontSize={11} numberOfLines={1}>
              {formatFans(item.fansCount) || '歌手'}
            </Text>
          </YStack>
        )}
      />
    </View>
  );
}
