import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Artwork } from '@/components/ui/artwork';
import {
  fetchQQUserPlaylists,
  hydrateQQAccount,
  type QQUserPlaylist,
} from '@/features/qq/qq-api';
import { usePalette } from '@/hooks/use-palette';

export default function QQPlaylistsScreen() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);
  const [items, setItems] = useState<QQUserPlaylist[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const account = await hydrateQQAccount();
    setLoggedIn(Boolean(account));
    if (!account) {
      setItems([]);
      setLoading(false);
      return;
    }
    try {
      setItems(await fetchQQUserPlaylists());
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : '歌单加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  return (
    <View style={[styles.root, { backgroundColor: palette.background, paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={styles.iconButton}>
          <Ionicons name="chevron-back" size={26} color={palette.text} />
        </Pressable>
        <Text style={[styles.topTitle, { color: palette.text }]}>我的歌单</Text>
        <View style={{ width: 40 }} />
      </View>

      {loggedIn === false ? (
        <View style={styles.empty}>
          <Ionicons name="albums-outline" size={40} color={palette.textTertiary} />
          <Text style={[styles.emptyTitle, { color: palette.text }]}>登录后查看你的歌单</Text>
          <Pressable
            onPress={() => router.push('/qq-login')}
            style={({ pressed }) => [
              styles.button,
              { backgroundColor: palette.accent, opacity: pressed ? 0.8 : 1 },
            ]}>
            <Text style={styles.buttonText}>去登录</Text>
          </Pressable>
        </View>
      ) : loading ? (
        <Text style={[styles.status, { color: palette.textTertiary }]}>加载中…</Text>
      ) : error ? (
        <View style={styles.empty}>
          <Text style={[styles.emptyTitle, { color: palette.textSecondary }]}>{error}</Text>
          <Pressable
            onPress={() => void load()}
            style={({ pressed }) => [
              styles.button,
              { backgroundColor: palette.accent, opacity: pressed ? 0.8 : 1 },
            ]}>
            <Text style={styles.buttonText}>重新加载</Text>
          </Pressable>
        </View>
      ) : !items.length ? (
        <View style={styles.empty}>
          <Text style={[styles.emptyTitle, { color: palette.textSecondary }]}>暂无歌单</Text>
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
          <View style={{ paddingHorizontal: 14, paddingTop: 8 }}>
            {items.map((item) => (
              <Pressable
                key={item.id}
                onPress={() => router.push(`/qq-playlist/${item.id}`)}
                style={({ pressed }) => [
                  styles.row,
                  { backgroundColor: palette.card, borderColor: palette.border, opacity: pressed ? 0.7 : 1 },
                ]}>
                <Artwork uri={item.coverUrl} size={54} radius={10} />
                <View style={{ flex: 1, marginLeft: 12 }}>
                  <Text style={[styles.rowTitle, { color: palette.text }]} numberOfLines={1}>
                    {item.title}
                  </Text>
                  <Text style={[styles.rowSub, { color: palette.textTertiary }]}>
                    {item.songCount} 首歌曲
                  </Text>
                </View>
                <Ionicons name="chevron-forward" size={17} color={palette.textTertiary} />
              </Pressable>
            ))}
          </View>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  topBar: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 8,
  },
  iconButton: { width: 40, height: 40, alignItems: 'center', justifyContent: 'center' },
  topTitle: { fontSize: 16, fontWeight: '700' },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 10,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 10,
  },
  rowTitle: { fontSize: 14.5, fontWeight: '600' },
  rowSub: { fontSize: 12, marginTop: 5 },
  empty: { alignItems: 'center', paddingTop: 95, gap: 12, paddingHorizontal: 30 },
  emptyTitle: { fontSize: 14 },
  button: { height: 38, paddingHorizontal: 22, borderRadius: 19, justifyContent: 'center' },
  buttonText: { color: '#FFFFFF', fontSize: 13.5, fontWeight: '700' },
  status: { textAlign: 'center', fontSize: 13, paddingVertical: 60 },
});
