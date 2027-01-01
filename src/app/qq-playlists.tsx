import { Ionicons } from '@expo/vector-icons';
import { router, useFocusEffect } from 'expo-router';
import { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  KeyboardAvoidingView,
  Modal,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Artwork } from '@/components/ui/artwork';
import { showToast } from '@/components/ui/toast';
import {
  createQQPlaylist,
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
  const [modalVisible, setModalVisible] = useState(false);
  const [newName, setNewName] = useState('');
  const [creating, setCreating] = useState(false);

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

  const openCreate = () => {
    if (loggedIn === false) {
      router.push('/qq-login');
      return;
    }
    setNewName('');
    setModalVisible(true);
  };

  const handleCreate = async () => {
    const name = newName.trim();
    if (!name) {
      showToast('请输入歌单名称');
      return;
    }
    if (creating) return;
    setCreating(true);
    try {
      const created = await createQQPlaylist(name);
      setModalVisible(false);
      setNewName('');
      showToast(`已创建歌单「${created.title}」`);
      await load();
    } catch (err) {
      showToast(err instanceof Error && err.message ? err.message : '创建歌单失败');
    } finally {
      setCreating(false);
    }
  };

  return (
    <View style={[styles.root, { backgroundColor: palette.background, paddingTop: insets.top }]}>
      <View style={styles.topBar}>
        <Pressable onPress={() => router.back()} hitSlop={10} style={styles.iconButton}>
          <Ionicons name="chevron-back" size={26} color={palette.text} />
        </Pressable>
        <Text style={[styles.topTitle, { color: palette.text }]}>我的歌单</Text>
        <Pressable onPress={openCreate} hitSlop={10} style={styles.iconButton}>
          <Ionicons name="add" size={27} color={palette.text} />
        </Pressable>
      </View>

      {loggedIn === false ? (
        <View style={styles.empty}>
          <Ionicons name="albums-outline" size={40} color={palette.textTertiary} />
          <Text style={[styles.emptyTitle, { color: palette.text }]}>登录后查看和新建你的歌单</Text>
          <Pressable
            onPress={() => router.push('/qq-login')}
            style={({ pressed }) => [
              styles.button,
              { backgroundColor: palette.accent, opacity: pressed ? 0.8 : 1 },
            ]}>
            <Text style={styles.buttonText}>去登录</Text>
          </Pressable>
        </View>
      ) : loading && !items.length ? (
        <Text style={[styles.status, { color: palette.textTertiary }]}>加载中…</Text>
      ) : error && !items.length ? (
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
          <Pressable
            onPress={openCreate}
            style={({ pressed }) => [
              styles.button,
              { backgroundColor: palette.accent, opacity: pressed ? 0.8 : 1 },
            ]}>
            <Text style={styles.buttonText}>新建歌单</Text>
          </Pressable>
        </View>
      ) : (
        <ScrollView showsVerticalScrollIndicator={false} contentContainerStyle={{ paddingBottom: 40 }}>
          {error ? (
            <Pressable onPress={() => void load()} style={{ paddingHorizontal: 18, paddingTop: 4, paddingBottom: 8 }}>
              <Text style={{ color: palette.accent, fontSize: 12 }}>刷新失败，点击重试：{error}</Text>
            </Pressable>
          ) : null}
          <View style={{ paddingHorizontal: 14, paddingTop: 8 }}>
            {items.map((item) => (
              <Pressable
                key={item.id}
                onPress={() =>
                  router.push(
                    `/qq-playlist/${item.id}?dirid=${item.dirid ?? 0}&mine=1`
                  )
                }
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

      <Modal
        visible={modalVisible}
        transparent
        animationType="fade"
        onRequestClose={() => {
          if (!creating) setModalVisible(false);
        }}>
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={styles.modalBackdrop}>
          <Pressable
            style={StyleSheet.absoluteFill}
            onPress={() => {
              if (!creating) setModalVisible(false);
            }}
          />
          <View style={[styles.modalCard, { backgroundColor: palette.card, borderColor: palette.border }]}>
            <Text style={[styles.modalTitle, { color: palette.text }]}>新建歌单</Text>
            <Text style={[styles.modalSub, { color: palette.textTertiary }]}>
              歌单会创建在你的 QQ 音乐账号中
            </Text>
            <TextInput
              value={newName}
              onChangeText={setNewName}
              placeholder="给歌单起个名字"
              placeholderTextColor={palette.textTertiary}
              maxLength={40}
              autoFocus
              editable={!creating}
              returnKeyType="done"
              onSubmitEditing={() => void handleCreate()}
              style={[
                styles.modalInput,
                { color: palette.text, borderColor: palette.border, backgroundColor: palette.background },
              ]}
            />
            <View style={styles.modalActions}>
              <Pressable
                disabled={creating}
                onPress={() => setModalVisible(false)}
                style={({ pressed }) => [
                  styles.modalButton,
                  { borderColor: palette.border, opacity: pressed ? 0.7 : 1 },
                ]}>
                <Text style={{ color: palette.textSecondary, fontSize: 14, fontWeight: '600' }}>取消</Text>
              </Pressable>
              <Pressable
                disabled={creating}
                onPress={() => void handleCreate()}
                style={({ pressed }) => [
                  styles.modalButton,
                  { backgroundColor: palette.accent, borderColor: palette.accent, opacity: pressed || creating ? 0.7 : 1 },
                ]}>
                {creating ? (
                  <ActivityIndicator size="small" color="#FFFFFF" />
                ) : (
                  <Text style={{ color: '#FFFFFF', fontSize: 14, fontWeight: '700' }}>确认创建</Text>
                )}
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
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', alignItems: 'center', justifyContent: 'center', paddingHorizontal: 28 },
  modalCard: { width: '100%', maxWidth: 360, borderRadius: 16, borderWidth: StyleSheet.hairlineWidth, padding: 18 },
  modalTitle: { fontSize: 17, fontWeight: '800' },
  modalSub: { fontSize: 12, marginTop: 5 },
  modalInput: {
    marginTop: 14,
    height: 42,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    fontSize: 14,
  },
  modalActions: { flexDirection: 'row', gap: 10, marginTop: 16 },
  modalButton: {
    flex: 1,
    height: 40,
    borderRadius: 20,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
