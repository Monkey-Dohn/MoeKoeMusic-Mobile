import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useMemo, useRef, useState } from 'react';
import {
  Alert,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Artwork } from '@/components/ui/artwork';
import { SideMenu } from '@/components/ui/side-menu';
import { showToast } from '@/components/ui/toast';
import { playerActions, usePlayer } from '@/features/player/store';
import { showPlaybackError } from '@/features/player/play-error';
import type { PlayerTrack } from '@/features/player/types';
import { useQQHistory } from '@/features/qq/history';
import { useQQLiked } from '@/features/qq/likes';
import { addLocalNote, removeLocalNote, useLocalNotes, type LocalNote } from '@/features/qq/notes';
import { fetchQQPlaylistSquare, type QQPlaylistSquareItem } from '@/features/qq/qq-api';
import { usePalette } from '@/hooks/use-palette';

type FeedTab = 'follow' | 'recommend';

type CardItem =
  | { kind: 'note'; note: LocalNote }
  | { kind: 'playlist'; playlist: QQPlaylistSquareItem }
  | { kind: 'track'; track: PlayerTrack; index: number; list: PlayerTrack[] };

function formatCount(value?: number): string {
  if (!value || !Number.isFinite(value) || value <= 0) return '0';
  if (value >= 100000000) return `${(value / 100000000).toFixed(1).replace(/\.0$/, '')}亿`;
  if (value >= 10000) return `${Math.round(value / 10000)}万`;
  return String(value);
}

export default function NotesScreen() {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const { width } = useWindowDimensions();
  const player = usePlayer();
  const likedTracks = useQQLiked();
  const history = useQQHistory();
  const localNotes = useLocalNotes();
  const [tab, setTab] = useState<FeedTab>('recommend');
  const [menuOpen, setMenuOpen] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const [playlists, setPlaylists] = useState<QQPlaylistSquareItem[]>([]);
  const [refreshing, setRefreshing] = useState(false);
  const requestId = useRef(0);

  const load = useCallback(async () => {
    const id = ++requestId.current;
    try {
      const res = await fetchQQPlaylistSquare(1, 14);
      if (id === requestId.current) setPlaylists(res.items);
    } catch {
      // 保留已有内容
    } finally {
      if (id === requestId.current) setRefreshing(false);
    }
  }, []);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load])
  );

  const colWidth = Math.floor((width - 28 - 10) / 2);

  const cards: CardItem[] = useMemo(() => {
    const result: CardItem[] = [];
    if (tab === 'recommend') {
      for (const note of localNotes) result.push({ kind: 'note', note });
      for (const playlist of playlists) result.push({ kind: 'playlist', playlist });
      if (!result.length) {
        const recentList = history.slice(0, 10).map((entry) => entry.track);
        recentList.forEach((track, index) => {
          result.push({ kind: 'track', track, index, list: recentList });
        });
      }
    } else {
      const likedList = likedTracks.slice(0, 20);
      likedList.forEach((track, index) => {
        result.push({ kind: 'track', track, index, list: likedList });
      });
    }
    return result;
  }, [tab, localNotes, playlists, likedTracks, history]);

  const leftCards = cards.filter((_, index) => index % 2 === 0);
  const rightCards = cards.filter((_, index) => index % 2 === 1);

  const publishNote = () => {
    const text = draft.trim();
    if (!text) {
      showToast('写点听歌感受再发布');
      return;
    }
    addLocalNote(text, player.track ?? null);
    setDraft('');
    setComposeOpen(false);
    setTab('recommend');
    showToast('笔记已发布');
  };

  const confirmDeleteNote = (note: LocalNote) => {
    Alert.alert('删除笔记', '删除后无法恢复，确定删除这条笔记？', [
      { text: '取消', style: 'cancel' },
      { text: '删除', style: 'destructive', onPress: () => removeLocalNote(note.id) },
    ]);
  };

  const playTrack = (track: PlayerTrack, index: number, list: PlayerTrack[]) => {
    void playerActions
      .playTracks(list, Math.max(0, index))
      .then(() => router.push('/player'))
      .catch(showPlaybackError);
  };

  const renderCard = (item: CardItem, index: number) => {
    if (item.kind === 'note') {
      const { note } = item;
      const track = note.track;
      return (
        <Pressable
          key={note.id}
          onLongPress={() => confirmDeleteNote(note)}
          onPress={() => {
            if (track) {
              void playerActions
                .playTracks([track], 0)
                .then(() => router.push('/player'))
                .catch(showPlaybackError);
            }
          }}
          style={({ pressed }) => [
            styles.card,
            { backgroundColor: palette.card, opacity: pressed ? 0.85 : 1 },
          ]}>
          {track?.coverUrl ? (
            <View style={{ width: colWidth, height: 150, backgroundColor: palette.cardAlt }}>
              <Image source={{ uri: track.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" />
              <LinearGradient
                colors={['transparent', 'rgba(0,0,0,0.55)']}
                style={StyleSheet.absoluteFill}
              />
              <View style={styles.noteTrackTag}>
                <Text style={styles.noteTrackText} numberOfLines={1}>
                  ♫ {track.title}
                </Text>
              </View>
            </View>
          ) : null}
          <View style={styles.cardBody}>
            <Text style={[styles.cardTitle, { color: palette.text }]} numberOfLines={5}>
              {note.text}
            </Text>
            <View style={styles.cardFooter}>
              <View style={[styles.avatarDot, { backgroundColor: palette.accent }]}>
                <Text style={styles.avatarDotText}>我</Text>
              </View>
              <Text style={[styles.cardUser, { color: palette.textTertiary }]} numberOfLines={1}>
                我的笔记
              </Text>
              <Ionicons name="heart-outline" size={14} color={palette.textTertiary} />
            </View>
          </View>
        </Pressable>
      );
    }

    if (item.kind === 'playlist') {
      const { playlist } = item;
      const imageHeight = 158 + (index % 3) * 26;
      return (
        <Pressable
          key={`pl-${playlist.id}`}
          onPress={() => router.push(`/qq-playlist/${playlist.id}?dirid=${playlist.dirid}` as never)}
          style={({ pressed }) => [
            styles.card,
            { backgroundColor: palette.card, opacity: pressed ? 0.82 : 1 },
          ]}>
          <View style={{ width: colWidth, height: imageHeight, backgroundColor: palette.cardAlt }}>
            {playlist.coverUrl ? (
              <Image source={{ uri: playlist.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={160} />
            ) : (
              <View style={styles.coverFallback}>
                <Ionicons name="musical-notes" size={28} color={palette.textTertiary} />
              </View>
            )}
            <View style={styles.playTag}>
              <Ionicons name="play" size={20} color="#FFFFFF" />
            </View>
          </View>
          <View style={styles.cardBody}>
            {playlist.tags?.length ? (
              <Text style={[styles.musicLine, { color: palette.textSecondary }]} numberOfLines={1}>
                ♫ {playlist.tags[0]}
              </Text>
            ) : null}
            <Text style={[styles.cardTitle, { color: palette.text }]} numberOfLines={2}>
              {playlist.title}
            </Text>
            <View style={styles.cardFooter}>
              <View style={[styles.avatarDot, { backgroundColor: palette.cardAlt }]}>
                <Text style={[styles.avatarDotText, { color: palette.textSecondary }]}>
                  {(playlist.creator || 'Q').slice(0, 1)}
                </Text>
              </View>
              <Text style={[styles.cardUser, { color: palette.textTertiary }]} numberOfLines={1}>
                {playlist.creator || 'QQ音乐'}
              </Text>
              <Ionicons name="heart-outline" size={14} color={palette.textTertiary} />
              <Text style={[styles.likeText, { color: palette.textTertiary }]}>
                {formatCount(playlist.playCount)}
              </Text>
            </View>
          </View>
        </Pressable>
      );
    }

    const { track, index: trackIndex, list } = item;
    return (
      <Pressable
        key={`track-${track.hash}-${index}`}
        onPress={() => playTrack(track, trackIndex, list)}
        style={({ pressed }) => [
          styles.card,
          { backgroundColor: palette.card, opacity: pressed ? 0.82 : 1 },
        ]}>
        <View style={{ width: colWidth, height: 174 + (index % 3) * 20, backgroundColor: palette.cardAlt }}>
          {track.coverUrl ? (
            <Image source={{ uri: track.coverUrl }} style={StyleSheet.absoluteFill} contentFit="cover" transition={160} />
          ) : (
            <View style={styles.coverFallback}>
              <Ionicons name="musical-notes" size={28} color={palette.textTertiary} />
            </View>
          )}
          <View style={styles.playTag}>
            <Ionicons name="play" size={20} color="#FFFFFF" />
          </View>
        </View>
        <View style={styles.cardBody}>
          <Text style={[styles.musicLine, { color: palette.textSecondary }]} numberOfLines={1}>
            ♫ {track.artist || '未知歌手'}
          </Text>
          <Text style={[styles.cardTitle, { color: palette.text }]} numberOfLines={2}>
            {track.title}
          </Text>
          <View style={styles.cardFooter}>
            <View style={[styles.avatarDot, { backgroundColor: palette.accent }]}>
              <Ionicons name="musical-notes" size={11} color="#FFFFFF" />
            </View>
            <Text style={[styles.cardUser, { color: palette.textTertiary }]} numberOfLines={1}>
              {tab === 'follow' ? '我喜欢的音乐' : '最近播放'}
            </Text>
            <Ionicons name="heart-outline" size={14} color={palette.textTertiary} />
          </View>
        </View>
      </Pressable>
    );
  };

  return (
    <View style={[styles.root, { backgroundColor: palette.background, paddingTop: insets.top }]}>
      <View style={styles.header}>
        <Pressable onPress={() => setMenuOpen(true)} hitSlop={10} style={styles.headerIcon}>
          <Ionicons name="menu" size={26} color={palette.text} />
        </Pressable>
        <View style={styles.headerTabs}>
          {(
            [
              { key: 'follow', label: '关注' },
              { key: 'recommend', label: '推荐' },
            ] as const
          ).map((item) => {
            const active = tab === item.key;
            return (
              <Pressable
                key={item.key}
                onPress={() => setTab(item.key)}
                style={({ pressed }) => [styles.headerTab, { opacity: pressed ? 0.7 : 1 }]}>
                <Text
                  style={[
                    styles.headerTabText,
                    {
                      color: active ? palette.text : palette.textTertiary,
                      fontWeight: active ? '800' : '500',
                    },
                  ]}>
                  {item.label}
                </Text>
                <View
                  style={[
                    styles.headerTabLine,
                    { backgroundColor: active ? palette.text : 'transparent' },
                  ]}
                />
              </Pressable>
            );
          })}
        </View>
        <View style={styles.headerRight}>
          <Pressable onPress={() => router.push('/qq-search')} hitSlop={8} style={styles.headerIconSmall}>
            <Ionicons name="search-outline" size={23} color={palette.text} />
          </Pressable>
          <Pressable
            onPress={() => setComposeOpen(true)}
            hitSlop={8}
            style={({ pressed }) => [
              styles.addButton,
              { backgroundColor: palette.accent, opacity: pressed ? 0.75 : 1 },
            ]}>
            <Ionicons name="add" size={22} color="#FFFFFF" />
          </Pressable>
        </View>
      </View>

      <ScrollView
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{ paddingHorizontal: 14, paddingTop: 8, paddingBottom: 96 }}
        refreshControl={
          <RefreshControl
            refreshing={refreshing}
            onRefresh={() => {
              setRefreshing(true);
              void load();
            }}
            tintColor={palette.accent}
            colors={[palette.accent]}
            progressBackgroundColor={palette.card}
          />
        }>
        {!cards.length ? (
          <View style={styles.empty}>
            <View style={[styles.emptyIcon, { backgroundColor: palette.accentSoft }]}>
              <Ionicons name="reader-outline" size={30} color={palette.accent} />
            </View>
            <Text style={[styles.emptyTitle, { color: palette.text }]}>
              {tab === 'follow' ? '还没有喜欢的歌曲' : '还没有笔记内容'}
            </Text>
            <Text style={[styles.emptySub, { color: palette.textTertiary }]}>
              {tab === 'follow' ? '在播放页点亮红心后，会出现在这里' : '点击右上角 + 发布第一条听歌笔记'}
            </Text>
            <Pressable
              onPress={() => router.push('/qq-search')}
              style={[styles.emptyButton, { backgroundColor: palette.accent }]}>
              <Text style={{ color: '#FFFFFF', fontSize: 13, fontWeight: '700' }}>去搜索好歌</Text>
            </Pressable>
          </View>
        ) : (
          <View style={styles.masonry}>
            <View style={{ width: colWidth, gap: 10 }}>
              {leftCards.map((item, index) => renderCard(item, index * 2))}
            </View>
            <View style={{ width: colWidth, gap: 10 }}>
              {rightCards.map((item, index) => renderCard(item, index * 2 + 1))}
            </View>
          </View>
        )}
      </ScrollView>

      <SideMenu visible={menuOpen} onClose={() => setMenuOpen(false)} />

      <Modal visible={composeOpen} transparent animationType="fade" onRequestClose={() => setComposeOpen(false)}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalOverlay}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setComposeOpen(false)} />
          <View style={[styles.composeCard, { backgroundColor: palette.card }]}>
            <Text style={[styles.composeTitle, { color: palette.text }]}>发布笔记</Text>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder="分享此刻听的歌…"
              placeholderTextColor={palette.textTertiary}
              multiline
              autoFocus
              style={[
                styles.composeInput,
                { color: palette.text, backgroundColor: palette.cardAlt },
              ]}
            />
            {player.track ? (
              <View style={[styles.attachRow, { backgroundColor: palette.cardAlt }]}>
                <Artwork uri={player.track.coverUrl} size={40} radius={6} />
                <View style={{ flex: 1 }}>
                  <Text style={[styles.attachTitle, { color: palette.text }]} numberOfLines={1}>
                    {player.track.title}
                  </Text>
                  <Text style={[styles.attachSub, { color: palette.textTertiary }]} numberOfLines={1}>
                    {player.track.artist || '未知歌手'}
                  </Text>
                </View>
                <Ionicons name="musical-notes-outline" size={18} color={palette.accent} />
              </View>
            ) : null}
            <View style={styles.composeActions}>
              <Pressable
                onPress={() => setComposeOpen(false)}
                style={[styles.composeCancel, { backgroundColor: palette.cardAlt }]}>
                <Text style={{ color: palette.textSecondary, fontSize: 14, fontWeight: '600' }}>取消</Text>
              </Pressable>
              <Pressable
                onPress={publishNote}
                style={[styles.composeSubmit, { backgroundColor: palette.accent }]}>
                <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '700' }}>发布</Text>
              </Pressable>
            </View>
          </View>
        </KeyboardAvoidingView>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  header: {
    height: 48,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 10,
  },
  headerIcon: {
    width: 38,
    height: 42,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerIconSmall: {
    width: 34,
    height: 38,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTabs: {
    flex: 1,
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 26,
  },
  headerTab: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    height: 44,
  },
  headerTabText: { fontSize: 17 },
  headerTabLine: { width: 20, height: 2.5, borderRadius: 2 },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  addButton: {
    width: 30,
    height: 30,
    borderRadius: 15,
    alignItems: 'center',
    justifyContent: 'center',
  },
  masonry: {
    flexDirection: 'row',
    gap: 10,
  },
  card: {
    borderRadius: 10,
    overflow: 'hidden',
  },
  coverFallback: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  playTag: {
    position: 'absolute',
    right: 10,
    bottom: 10,
    width: 28,
    height: 28,
    alignItems: 'center',
    justifyContent: 'center',
  },
  noteTrackTag: {
    position: 'absolute',
    left: 8,
    right: 8,
    bottom: 8,
  },
  noteTrackText: { color: '#FFFFFF', fontSize: 11, fontWeight: '600' },
  cardBody: { paddingHorizontal: 10, paddingTop: 9, paddingBottom: 10, gap: 5 },
  musicLine: { fontSize: 11.5 },
  cardTitle: { fontSize: 14.5, fontWeight: '700', lineHeight: 19 },
  cardFooter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    marginTop: 3,
  },
  avatarDot: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarDotText: { color: '#FFFFFF', fontSize: 9.5, fontWeight: '700' },
  cardUser: { flex: 1, fontSize: 10.5 },
  likeText: { fontSize: 10.5 },
  empty: { alignItems: 'center', paddingTop: 100, paddingHorizontal: 20 },
  emptyIcon: {
    width: 68,
    height: 68,
    borderRadius: 34,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700' },
  emptySub: { fontSize: 12.5, marginTop: 6, textAlign: 'center' },
  emptyButton: {
    marginTop: 18,
    height: 36,
    paddingHorizontal: 20,
    borderRadius: 18,
    justifyContent: 'center',
  },
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: 20,
    backgroundColor: 'rgba(0,0,0,0.58)',
  },
  composeCard: {
    width: '100%',
    maxWidth: 420,
    borderRadius: 16,
    padding: 16,
    gap: 12,
  },
  composeTitle: { fontSize: 17, fontWeight: '800' },
  composeInput: {
    minHeight: 110,
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    textAlignVertical: 'top',
  },
  attachRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderRadius: 10,
    padding: 8,
  },
  attachTitle: { fontSize: 13.5, fontWeight: '600' },
  attachSub: { fontSize: 11, marginTop: 3 },
  composeActions: { flexDirection: 'row', gap: 10 },
  composeCancel: {
    flex: 1,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
  composeSubmit: {
    flex: 1,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
