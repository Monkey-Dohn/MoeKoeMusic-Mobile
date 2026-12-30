import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { startTransition, useEffect, useState } from 'react';
import { FlatList, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Spinner, Text, View, XStack, YStack } from 'tamagui';

import { Artwork } from '@/components/ui/artwork';
import { MaxContentWidth } from '@/constants/theme';
import { fetchRankGroups, type RankGroup } from '@/features/discover/discover-api';
import { usePalette } from '@/hooks/use-palette';

export default function RanksScreen() {
  const palette = usePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [ranks, setRanks] = useState<RankGroup[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  async function load() {
    setLoading(true);
    setError('');
    try {
      const items = await fetchRankGroups();
      startTransition(() => {
        setRanks(items);
        setLoading(false);
      });
    } catch (caught) {
      startTransition(() => {
        setLoading(false);
        setError(caught instanceof Error ? caught.message : '榜单加载失败');
      });
    }
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <View flex={1} backgroundColor={palette.background}>
      <FlatList
        data={loading || error ? [] : ranks}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          alignSelf: 'center',
          width: '100%',
          maxWidth: MaxContentWidth,
          paddingHorizontal: 14,
          paddingTop: insets.top + 8,
          paddingBottom: insets.bottom + 28,
        }}
        ListHeaderComponent={
          <XStack alignItems="center" gap={12} paddingBottom={14} paddingHorizontal={2}>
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
              全部排行榜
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
                  {error || '暂时没有可用的榜单'}
                </Text>
                <Text
                  color={palette.accent}
                  fontSize={14}
                  fontWeight="700"
                  pressStyle={{ opacity: 0.6 }}
                  onPress={() => void load()}>
                  重新加载
                </Text>
              </>
            )}
          </YStack>
        }
        renderItem={({ item }) => (
          <XStack
            alignItems="center"
            gap={13}
            paddingVertical={9}
            paddingHorizontal={6}
            borderRadius={16}
            pressStyle={{ opacity: 0.7, backgroundColor: palette.cardAlt }}
            onPress={() =>
              router.push({
                pathname: '/rank/[id]',
                params: { id: item.id, name: item.name, cover: item.coverUrl ?? '' },
              })
            }>
            <Artwork uri={item.coverUrl} size={62} radius={14} />
            <YStack flex={1} gap={3}>
              <Text color={palette.text} fontSize={15.5} fontWeight="700" numberOfLines={1}>
                {item.name}
              </Text>
              {item.intro ? (
                <Text color={palette.textTertiary} fontSize={12} numberOfLines={2}>
                  {item.intro}
                </Text>
              ) : null}
            </YStack>
            <Ionicons name="chevron-forward" size={17} color={palette.textTertiary} />
          </XStack>
        )}
      />
    </View>
  );
}
