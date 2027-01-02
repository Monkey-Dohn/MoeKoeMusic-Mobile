import { Ionicons } from '@expo/vector-icons';
import { LinearGradient } from 'expo-linear-gradient';
import { router } from 'expo-router';
import { useCallback, useEffect, useState } from 'react';
import { Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SongListItem } from '@/components/ui/song-list-item';
import { showToast } from '@/components/ui/toast';
import { playerActions, usePlayer } from '@/features/player/store';
import { showPlaybackError } from '@/features/player/play-error';
import type { PlayerTrack } from '@/features/player/types';
import { fetchQQGuessRecommend, hydrateQQAccount } from '@/features/qq/qq-api';
import { usePalette } from '@/hooks/use-palette';

export default function QQDailyScreen() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const player = usePlayer();
  const [tracks, setTracks] = useState<PlayerTrack[]>([]);
  const [loading, setLoading] = useState(true);
  const [needLogin, setNeedLogin] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    const account = await hydrateQQAccount();
    if (!account) {
      setNeedLogin(true);
      setTracks([]);
      setLoading(false);
      return;
    }
    setNeedLogin(false);
    try {
      const list = await fetchQQGuessRecommend(30);
      setTracks(list);
      if (!list.length) setError('今天的推荐还没准备好，稍后再试');
    } catch (err) {
      setError(err instanceof Error && err.message ? err.message : '每日推荐加载失败');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const play = async (index: number) => {
    if (!tracks.length) return;
    await playerActions.playTracks(tracks, index);
    router.push('/player');
  };

  const now = new Date();

  return (
    <View style={[styles.root, { backgroundColor: palette.background, paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={styles.iconButton}>
          <Ionicons name="chevron-back" size={26} color={palette.text} />
        </Pressable>
        <Text style={[styles.topTitle, { color: palette.text }]}>每日推荐</Text>
        <View style={{ width: 38 }} />
      </View>

      <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 130 }}>
        <LinearGradient
          colors={['#2FBE7A', '#1E7E54']}
          start={{ x: 0, y: 0 }}
          end={{ x: 1, y: 1 }}
          style={styles.hero}>
          <View style={{ flex: 1 }}>
            <Text style={styles.heroDate}>
              {now.getMonth() + 1}月{now.getDate()}日
            </Text>
            <Text style={styles.heroTitle}>每日歌曲推荐</Text>
            <Text style={styles.heroSub}>根据你的音乐口味，每天 6:00 更新</Text>
          </View>
          <View style={styles.calendarBox}>
            <Text style={styles.calendarMonth}>{now.getMonth() + 1}月</Text>
            <Text style={styles.calendarDay}>{now.getDate()}</Text>
          </View>
        </LinearGradient>

        {needLogin ? (
          <View style={styles.empty}>
            <Ionicons name="lock-closed-outline" size={34} color={palette.textTertiary} />
            <Text style={[styles.emptyText, { color: palette.textSecondary }]}>
              登录 QQ 音乐后查看每日推荐
            </Text>
            <Pressable
              onPress={() => router.replace('/qq-login')}
              style={({ pressed }) => [
                styles.primaryButton,
                { backgroundColor: palette.accent, opacity: pressed ? 0.8 : 1 },
              ]}>
              <Text style={styles.primaryText}>去登录</Text>
            </Pressable>
          </View>
        ) : loading ? (
          <Text style={[styles.status, { color: palette.textTertiary }]}>正在生成今日推荐…</Text>
        ) : error ? (
          <View style={styles.empty}>
            <Text style={[styles.emptyText, { color: palette.textSecondary }]}>{error}</Text>
            <Pressable
              onPress={() => void load()}
              style={({ pressed }) => [
                styles.primaryButton,
                { backgroundColor: palette.accent, opacity: pressed ? 0.8 : 1 },
              ]}>
              <Text style={styles.primaryText}>重新加载</Text>
            </Pressable>
          </View>
        ) : (
          <>
            <View style={styles.listHead}>
              <Text style={[styles.listCount, { color: palette.textTertiary }]}>
                共 {tracks.length} 首
              </Text>
              <Pressable
                onPress={() => {
                  if (tracks.length) void play(0).catch(showPlaybackError);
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
                  rank={index + 1}
                  active={player.track?.hash === track.hash && player.track?.source === 'qq'}
                  onPress={() => {
                    void play(index).catch(showPlaybackError);
                  }}
                />
              ))}
            </View>
          </>
        )}
      </ScrollView>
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
  hero: {
    marginHorizontal: 14,
    marginTop: 6,
    borderRadius: 16,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  heroDate: { color: 'rgba(255,255,255,0.8)', fontSize: 12, fontWeight: '600' },
  heroTitle: { color: '#FFFFFF', fontSize: 21, fontWeight: '800', marginTop: 5 },
  heroSub: { color: 'rgba(255,255,255,0.8)', fontSize: 11.5, marginTop: 6 },
  calendarBox: {
    width: 58,
    height: 62,
    borderRadius: 10,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  calendarMonth: { color: '#B92727', fontSize: 10, fontWeight: '700' },
  calendarDay: { color: '#B92727', fontSize: 24, fontWeight: '800', lineHeight: 27 },
  listHead: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: 16,
    paddingBottom: 8,
  },
  listCount: { fontSize: 12 },
  playAll: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 32,
    paddingHorizontal: 13,
    borderRadius: 16,
  },
  empty: { alignItems: 'center', paddingTop: 70, gap: 14 },
  emptyText: { fontSize: 14 },
  primaryButton: { height: 38, paddingHorizontal: 24, borderRadius: 19, justifyContent: 'center' },
  primaryText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  status: { textAlign: 'center', fontSize: 13, paddingVertical: 50 },
});
