import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { SongListItem } from '@/components/ui/song-list-item';
import { showToast } from '@/components/ui/toast';
import { playerActions, usePlayer } from '@/features/player/store';
import { showPlaybackError } from '@/features/player/play-error';
import { confirmQQLikeToggle } from '@/features/qq/like-action';
import { loadMoreQQLikes, syncQQLikesFromQQ, useQQLiked, useQQLikesStatus } from '@/features/qq/likes';
import { hydrateQQAccount } from '@/features/qq/qq-api';
import { usePalette } from '@/hooks/use-palette';

export default function QQLikesScreen() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const player = usePlayer();
  const tracks = useQQLiked();
  const status = useQQLikesStatus();
  const [loggedIn, setLoggedIn] = useState<boolean | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      void hydrateQQAccount().then((account) => {
        if (!active) return;
        setLoggedIn(Boolean(account));
        if (account) {
          void syncQQLikesFromQQ().catch(() => undefined);
        }
      });
      return () => {
        active = false;
      };
    }, [])
  );

  const playAll = () => {
    if (!tracks.length) return;
    void playerActions
      .playTracks(tracks, 0)
      .then(() => router.push('/player'))
      .catch(showPlaybackError);
  };

  const totalCount = status.synced ? status.total : tracks.length;

  return (
    <View style={[styles.root, { backgroundColor: palette.background, paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={styles.iconButton}>
          <Ionicons name="chevron-back" size={26} color={palette.text} />
        </Pressable>
        <Text style={[styles.topTitle, { color: palette.text }]}>我喜欢的音乐</Text>
        <View style={{ width: 40 }} />
      </View>

      {loggedIn === null ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color={palette.accent} />
        </View>
      ) : loggedIn === false ? (
        <View style={styles.empty}>
          <Ionicons name="heart-outline" size={42} color={palette.textTertiary} />
          <Text style={[styles.emptyTitle, { color: palette.text }]}>登录后同步 QQ 音乐我喜欢的音乐</Text>
          <Text style={[styles.emptySub, { color: palette.textTertiary }]}>
            登录 QQ 音乐账号后，这里会显示账号里「我喜欢的音乐」，点红心也会同步到账号
          </Text>
          <Pressable
            onPress={() => router.push('/qq-login')}
            style={({ pressed }) => [
              styles.button,
              { backgroundColor: palette.accent, opacity: pressed ? 0.8 : 1 },
            ]}>
            <Text style={styles.buttonText}>去登录</Text>
          </Pressable>
        </View>
      ) : status.syncing && !tracks.length ? (
        <View style={styles.centerBox}>
          <ActivityIndicator color={palette.accent} />
          <Text style={{ color: palette.textTertiary, fontSize: 13, marginTop: 10 }}>
            正在同步 QQ 音乐「我喜欢的音乐」…
          </Text>
        </View>
      ) : !tracks.length ? (
        <View style={styles.empty}>
          <Ionicons name="heart-outline" size={42} color={palette.textTertiary} />
          <Text style={[styles.emptyTitle, { color: palette.text }]}>
            {status.error ? '同步失败' : '还没有喜欢的歌曲'}
          </Text>
          <Text style={[styles.emptySub, { color: palette.textTertiary }]}>
            {status.error || '在播放页点红心，歌曲会同步到 QQ 音乐「我喜欢的音乐」'}
          </Text>
          <Pressable
            onPress={() => {
              if (status.error) {
                void syncQQLikesFromQQ().catch((err: unknown) =>
                  showToast(err instanceof Error ? err.message : '同步失败')
                );
              } else {
                router.push('/(tabs)');
              }
            }}
            style={({ pressed }) => [
              styles.button,
              { backgroundColor: palette.accent, opacity: pressed ? 0.8 : 1 },
            ]}>
            <Text style={styles.buttonText}>{status.error ? '重新同步' : '去听歌'}</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 130 }}>
          <View style={styles.listHead}>
            <Text style={{ color: palette.textTertiary, fontSize: 12 }}>
              共 {totalCount} 首
              {status.syncing ? ' · 同步中…' : ''}
            </Text>
            <Pressable
              onPress={playAll}
              style={({ pressed }) => [
                styles.playAll,
                { backgroundColor: palette.accentSoft, opacity: pressed ? 0.7 : 1 },
              ]}>
              <Ionicons name="play" size={15} color={palette.accent} />
              <Text style={{ color: palette.accent, fontSize: 13, fontWeight: '700' }}>播放全部</Text>
            </Pressable>
          </View>
          {status.error ? (
            <Pressable
              onPress={() =>
                void syncQQLikesFromQQ().catch((err: unknown) =>
                  showToast(err instanceof Error ? err.message : '同步失败')
                )
              }
              style={[styles.errorBar, { backgroundColor: palette.accentSoft }]}>
              <Text style={{ color: palette.accent, fontSize: 12, flex: 1 }} numberOfLines={2}>
                同步失败：{status.error}（当前显示的是本地缓存）
              </Text>
              <Text style={{ color: palette.accent, fontSize: 12, fontWeight: '700' }}>重试</Text>
            </Pressable>
          ) : null}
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
                    .catch(showPlaybackError);
                }}
                onMore={() => void confirmQQLikeToggle(track)}
              />
            ))}
          </View>
          {status.hasMore ? (
            <Pressable
              onPress={() =>
                void loadMoreQQLikes().catch((err: unknown) =>
                  showToast(err instanceof Error ? err.message : '加载更多失败')
                )
              }
              disabled={status.loadingMore}
              style={({ pressed }) => [
                styles.moreButton,
                { borderColor: palette.border, opacity: pressed ? 0.7 : 1 },
              ]}>
              {status.loadingMore ? (
                <ActivityIndicator size="small" color={palette.accent} />
              ) : (
                <Text style={{ color: palette.accent, fontSize: 13, fontWeight: '600' }}>加载更多</Text>
              )}
            </Pressable>
          ) : (
            <Text style={[styles.endText, { color: palette.textTertiary }]}>— 已经到底了 —</Text>
          )}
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
  centerBox: { alignItems: 'center', paddingTop: 80 },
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
  errorBar: {
    marginHorizontal: 14,
    marginBottom: 8,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 9,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  empty: { alignItems: 'center', paddingTop: 100, paddingHorizontal: 30, gap: 10 },
  emptyTitle: { fontSize: 16, fontWeight: '700', marginTop: 4, textAlign: 'center' },
  emptySub: { fontSize: 12.5, textAlign: 'center', lineHeight: 19 },
  button: { marginTop: 12, height: 38, paddingHorizontal: 24, borderRadius: 19, justifyContent: 'center' },
  buttonText: { color: '#FFFFFF', fontSize: 14, fontWeight: '700' },
  moreButton: {
    alignSelf: 'center',
    marginTop: 10,
    height: 36,
    paddingHorizontal: 26,
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
  },
  endText: { textAlign: 'center', fontSize: 11, paddingVertical: 16 },
});
