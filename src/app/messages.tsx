import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { startTransition, useEffect, useState } from 'react';
import { FlatList, StyleSheet } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Spinner, Text, View, XStack, YStack } from 'tamagui';

import { Artwork } from '@/components/ui/artwork';
import { MaxContentWidth } from '@/constants/theme';
import { isLoggedIn } from '@/features/account/user-api';
import { fetchFollowUpdates, type FollowUpdate } from '@/features/follow/follow-api';
import { playerActions } from '@/features/player/store';
import { showPlaybackError } from '@/features/player/play-error';
import { usePalette } from '@/hooks/use-palette';

export default function MessagesScreen() {
  const palette = usePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const [updates, setUpdates] = useState<FollowUpdate[]>([]);
  const [loading, setLoading] = useState(isLoggedIn());
  const [error, setError] = useState('');
  const logged = isLoggedIn();

  async function load() {
    if (!isLoggedIn()) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError('');
    try {
      const items = await fetchFollowUpdates(30);
      startTransition(() => {
        setUpdates(items);
        setLoading(false);
      });
    } catch (caught) {
      startTransition(() => {
        setLoading(false);
        setError(caught instanceof Error ? caught.message : '消息加载失败');
      });
    }
  }

  useEffect(() => {
    void load();
  }, []);

  return (
    <View flex={1} backgroundColor={palette.background}>
      <FlatList
        data={loading || error ? [] : updates}
        keyExtractor={(item) => item.id}
        showsVerticalScrollIndicator={false}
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
              消息
            </Text>
          </XStack>
        }
        ListEmptyComponent={
          <YStack alignItems="center" paddingVertical={70} gap={12} paddingHorizontal={24}>
            {!logged ? (
              <>
                <Ionicons name="lock-closed-outline" size={38} color={palette.textTertiary} />
                <Text color={palette.textTertiary} fontSize={13} textAlign="center">
                  登录后查看关注歌手的新歌与新专辑消息
                </Text>
                <Text
                  color={palette.accent}
                  fontSize={14}
                  fontWeight="700"
                  pressStyle={{ opacity: 0.6 }}
                  onPress={() => router.push('/login')}>
                  去登录
                </Text>
              </>
            ) : loading ? (
              <Spinner size="large" color={palette.accent} />
            ) : (
              <>
                <Ionicons name="notifications-off-outline" size={38} color={palette.textTertiary} />
                <Text color={palette.textTertiary} fontSize={13} textAlign="center">
                  {error || '关注的歌手暂时没有新消息'}
                </Text>
                {error ? (
                  <Text
                    color={palette.accent}
                    fontSize={14}
                    fontWeight="700"
                    pressStyle={{ opacity: 0.6 }}
                    onPress={() => void load()}>
                    重新加载
                  </Text>
                ) : null}
              </>
            )}
          </YStack>
        }
        renderItem={({ item }) => (
          <XStack
            alignItems="center"
            gap={12}
            paddingVertical={10}
            paddingHorizontal={4}
            borderRadius={16}
            pressStyle={{ opacity: 0.7, backgroundColor: palette.cardAlt }}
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
                void playerActions.playTracks([item.track], 0).catch(showPlaybackError);
              }
            }}>
            <Artwork uri={item.coverUrl} size={58} radius={14} />
            <YStack flex={1} gap={3}>
              <Text color={palette.text} fontSize={14.5} fontWeight="700" numberOfLines={1}>
                {item.title}
              </Text>
              <Text color={palette.textSecondary} fontSize={12.5} numberOfLines={1}>
                关注歌手 {item.subtitle} 有新作品
              </Text>
              {item.date ? (
                <Text color={palette.textTertiary} fontSize={11.5} numberOfLines={1}>
                  {item.date}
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
