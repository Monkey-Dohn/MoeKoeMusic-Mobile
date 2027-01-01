import { Ionicons } from '@expo/vector-icons';
import { router } from 'expo-router';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SongListItem } from '@/components/ui/song-list-item';
import { showToast } from '@/components/ui/toast';
import { playerActions, usePlayer } from '@/features/player/store';
import { useQQLiked } from '@/features/qq/likes';
import { usePalette } from '@/hooks/use-palette';

export default function QQLikesScreen() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const player = usePlayer();
  const tracks = useQQLiked();

  return (
    <View style={[styles.root, { backgroundColor: palette.background, paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={styles.iconButton}>
          <Ionicons name="chevron-back" size={26} color={palette.text} />
        </Pressable>
        <Text style={[styles.topTitle, { color: palette.text }]}>我喜欢的音乐</Text>
        <View style={{ width: 40 }} />
      </View>

      {!tracks.length ? (
        <View style={styles.empty}>
          <Ionicons name="heart-outline" size={42} color={palette.textTertiary} />
          <Text style={[styles.emptyTitle, { color: palette.text }]}>还没有喜欢的歌曲</Text>
          <Text style={[styles.emptySub, { color: palette.textTertiary }]}>
            在播放页点红心，歌曲会保存在这里
          </Text>
          <Pressable
            onPress={() => router.push('/(tabs)')}
            style={({ pressed }) => [
              styles.button,
              { backgroundColor: palette.accent, opacity: pressed ? 0.8 : 1 },
            ]}>
            <Text style={styles.buttonText}>去听歌</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 130 }}>
          <View style={styles.listHead}>
            <Text style={{ color: palette.textTertiary, fontSize: 12 }}>共 {tracks.length} 首</Text>
            <Pressable
              onPress={() => {
                void playerActions
                  .playTracks(tracks, 0)
                  .then(() => router.push('/player'))
                  .catch(() => showToast('播放失败'));
              }}
              style={({ pressed }) => [
                styles.playAll,
                { backgroundColor: palette.accentSoft, opacity: pressed ? 0.7 : 1 },
              ]}>
              <Ionicons name="play" size={15} color={palette.accent} />
              <Text style={{ color: palette.accent, fontSize: 13, fontWeight: '700' }}>播放全部</Text>
            </Pressable>
          </View>
          <View style={{ paddingHorizontal: 6 }}>
            {tracks.map((track, index) => (
              <SongListItem
                key={`${track.hash}-${index}`}
                track={track}
                active={player.track?.hash === track.hash && player.track?.source === 'qq'}
                onPress={() => {
                  void playerActions
                    .playTracks(tracks, index)
                    .then(() => router.push('/player'))
                    .catch(() => showToast('播放失败'));
                }}
              />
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
  listHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 10,
    paddingBottom: 8,
  },
  playAll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 32,
    paddingHorizontal: 13,
    borderRadius: 16,
  },
  empty: { alignItems: 'center', paddingTop: 110, paddingHorizontal: 30, gap: 10 },
  emptyTitle: { fontSize: 16, fontWeight: '700', marginTop: 4 },
  emptySub: { fontSize: 12.5, textAlign: 'center' },
  button: { marginTop: 12, height: 38, paddingHorizontal: 24, borderRadius: 19, justifyContent: 'center' },
  buttonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
});
