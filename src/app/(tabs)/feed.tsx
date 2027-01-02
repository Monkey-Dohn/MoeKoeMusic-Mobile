import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Alert, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Artwork } from '@/components/ui/artwork';
import { showToast } from '@/components/ui/toast';
import { playerActions } from '@/features/player/store';
import { showPlaybackError } from '@/features/player/play-error';
import { clearHistory, useQQHistory, type HistoryEntry } from '@/features/qq/history';
import { usePalette } from '@/hooks/use-palette';

function dayKey(ts: number): string {
  const date = new Date(ts);
  const now = new Date();
  const startOfToday = new Date(now.getFullYear(), now.getMonth(), now.getDate()).getTime();
  const startOfDay = new Date(date.getFullYear(), date.getMonth(), date.getDate()).getTime();
  const diff = Math.round((startOfToday - startOfDay) / 86400000);
  if (diff === 0) return '今天';
  if (diff === 1) return '昨天';
  if (diff < 7) return `${diff} 天前`;
  return `${date.getMonth() + 1}月${date.getDate()}日`;
}

function timeLabel(ts: number): string {
  const date = new Date(ts);
  return `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
}

function groupEntries(entries: HistoryEntry[]): { label: string; items: HistoryEntry[] }[] {
  const groups: { label: string; items: HistoryEntry[] }[] = [];
  for (const entry of entries) {
    const label = dayKey(entry.playedAt);
    const last = groups[groups.length - 1];
    if (last && last.label === label) last.items.push(entry);
    else groups.push({ label, items: [entry] });
  }
  return groups;
}

export default function FeedScreen() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const entries = useQQHistory();
  const groups = groupEntries(entries);

  const onClear = () => {
    if (!entries.length) return;
    Alert.alert('清空听歌动态', '会清空本机最近播放记录，不影响账号歌单。', [
      { text: '取消', style: 'cancel' },
      {
        text: '清空',
        style: 'destructive',
        onPress: () => {
          clearHistory();
          showToast('已清空听歌动态');
        },
      },
    ]);
  };

  return (
    <View style={[styles.root, { backgroundColor: palette.background, paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Text style={[styles.title, { color: palette.text }]}>动态</Text>
        {entries.length ? (
          <Pressable onPress={onClear} hitSlop={10} style={({ pressed }) => ({ opacity: pressed ? 0.55 : 1 })}>
            <Text style={{ color: palette.textTertiary, fontSize: 13 }}>清空</Text>
          </Pressable>
        ) : null}
      </View>

      {!entries.length ? (
        <View style={styles.empty}>
          <View style={[styles.emptyIcon, { backgroundColor: palette.accentSoft }]}>
            <Ionicons name="musical-notes-outline" size={32} color={palette.accent} />
          </View>
          <Text style={[styles.emptyTitle, { color: palette.text }]}>还没有听歌动态</Text>
          <Text style={[styles.emptySub, { color: palette.textTertiary }]}>
            听过的歌会按时间记录在这里
          </Text>
          <Pressable
            onPress={() => router.push('/(tabs)')}
            style={({ pressed }) => [
              styles.emptyButton,
              { backgroundColor: palette.accent, opacity: pressed ? 0.8 : 1 },
            ]}>
            <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '700' }}>去推荐页听歌</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 178 }}>
          {groups.map((group) => (
            <View key={group.label} style={{ marginTop: 10 }}>
              <View style={styles.groupHead}>
                <View style={[styles.dot, { backgroundColor: palette.accent }]} />
                <Text style={[styles.groupLabel, { color: palette.text }]}>{group.label}</Text>
              </View>
              <View
                style={[
                  styles.card,
                  { backgroundColor: palette.card, borderColor: palette.border },
                ]}>
                {group.items.map((entry, index) => (
                  <Pressable
                    key={`${entry.track.hash}-${entry.playedAt}`}
                    onPress={() => {
                      void playerActions
                        .playTracks(
                          group.items.map((item) => item.track),
                          index
                        )
                        .then(() => router.push('/player'))
                        .catch(showPlaybackError);
                    }}
                    style={({ pressed }) => [
                      styles.row,
                      index > 0 && { borderTopWidth: StyleSheet.hairlineWidth, borderTopColor: palette.border },
                      { opacity: pressed ? 0.65 : 1 },
                    ]}>
                    <Artwork uri={entry.track.coverUrl} size={46} radius={8} />
                    <View style={{ flex: 1, marginLeft: 11 }}>
                      <Text style={[styles.rowTitle, { color: palette.text }]} numberOfLines={1}>
                        {entry.track.title}
                      </Text>
                      <Text style={[styles.rowArtist, { color: palette.textTertiary }]} numberOfLines={1}>
                        {entry.track.artist || '未知歌手'}
                      </Text>
                    </View>
                    <Text style={[styles.time, { color: palette.textTertiary }]}>
                      {timeLabel(entry.playedAt)}
                    </Text>
                    <Ionicons name="play-circle-outline" size={21} color={palette.textTertiary} />
                  </Pressable>
                ))}
              </View>
            </View>
          ))}
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    height: 52,
  },
  title: { fontSize: 22, fontWeight: '800' },
  empty: { alignItems: 'center', paddingTop: 100, paddingHorizontal: 30 },
  emptyIcon: {
    width: 72,
    height: 72,
    borderRadius: 36,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 16,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700' },
  emptySub: { fontSize: 12.5, marginTop: 6 },
  emptyButton: { marginTop: 18, height: 36, paddingHorizontal: 20, borderRadius: 18, justifyContent: 'center' },
  groupHead: { flexDirection: 'row', alignItems: 'center', gap: 7, paddingHorizontal: 18, paddingVertical: 9 },
  dot: { width: 7, height: 7, borderRadius: 4 },
  groupLabel: { fontSize: 14, fontWeight: '700' },
  card: {
    marginHorizontal: 14,
    borderRadius: 14,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
  },
  row: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, paddingVertical: 10 },
  rowTitle: { fontSize: 14, fontWeight: '600' },
  rowArtist: { fontSize: 11.5, marginTop: 4 },
  time: { fontSize: 11, marginRight: 8 },
});
