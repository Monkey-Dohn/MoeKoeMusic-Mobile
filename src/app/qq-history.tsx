import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SongListItem } from '@/components/ui/song-list-item';
import { showToast } from '@/components/ui/toast';
import { playerActions, usePlayer } from '@/features/player/store';
import { showPlaybackError } from '@/features/player/play-error';
import { clearHistory, useQQHistory } from '@/features/qq/history';
import { usePalette } from '@/hooks/use-palette';

export default function QQHistoryScreen() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const player = usePlayer();
  const entries = useQQHistory();

  const onClear = () => {
    if (!entries.length) return;
    Alert.alert('清空最近播放', '只会清空本机最近播放记录，不影响账号歌单。', [
      { text: '取消', style: 'cancel' },
      {
        text: '清空',
        style: 'destructive',
        onPress: () => {
          clearHistory();
          showToast('已清空最近播放');
        },
      },
    ]);
  };

  return (
    <View style={[styles.root, { backgroundColor: palette.background, paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={styles.iconButton}>
          <Ionicons name="chevron-back" size={26} color={palette.text} />
        </Pressable>
        <Text style={[styles.title, { color: palette.text }]}>最近播放</Text>
        {entries.length ? (
          <Pressable onPress={onClear} hitSlop={10} style={styles.iconButton}>
            <Ionicons name="trash-outline" size={20} color={palette.textTertiary} />
          </Pressable>
        ) : (
          <View style={styles.iconButton} />
        )}
      </View>

      {!entries.length ? (
        <View style={styles.empty}>
          <Ionicons name="time-outline" size={34} color={palette.textTertiary} />
          <Text style={[styles.emptyText, { color: palette.textTertiary }]}>
            还没有听歌记录，去首页听一首吧
          </Text>
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
          <Text style={[styles.count, { color: palette.textTertiary }]}>
            最近听过 {entries.length} 首
          </Text>
          {entries.map((entry, index) => (
            <SongListItem
              key={`${entry.track.hash}-${entry.playedAt}`}
              track={entry.track}
              active={
                player.track?.hash === entry.track.hash &&
                player.track?.source === entry.track.source
              }
              onPress={() => {
                void playerActions
                  .playTracks(
                    entries.map((item) => item.track),
                    index
                  )
                  .then(() => router.push('/player'))
                  .catch(showPlaybackError);
              }}
            />
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    height: 50,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
  },
  iconButton: {
    width: 40,
    height: 40,
    alignItems: 'center',
    justifyContent: 'center',
  },
  title: { flex: 1, textAlign: 'center', fontSize: 17, fontWeight: '800' },
  count: { fontSize: 12, paddingHorizontal: 16, paddingTop: 6, paddingBottom: 6 },
  empty: { alignItems: 'center', paddingTop: 120, gap: 12 },
  emptyText: { fontSize: 13 },
});
