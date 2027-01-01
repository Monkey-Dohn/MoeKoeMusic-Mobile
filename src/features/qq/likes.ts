import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';

import type { PlayerTrack } from '@/features/player/types';
import { fetchQQFavoriteSongs, likeQQSong, unlikeQQSong } from '@/features/qq/qq-api';

const STORAGE_KEY = 'qq_lite_liked_tracks_v1';
const PAGE_SIZE = 50;

export type QQLikesStatus = {
  syncing: boolean;
  loadingMore: boolean;
  hasMore: boolean;
  total: number;
  error: string | null;
  synced: boolean;
};

let tracks: PlayerTrack[] = [];
let loadedPage = 0;
let ready = false;
let hydrated = false;
let hydratePromise: Promise<void> | null = null;
let syncPromise: Promise<void> | null = null;
let status: QQLikesStatus = {
  syncing: false,
  loadingMore: false,
  hasMore: false,
  total: 0,
  error: null,
  synced: false,
};
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function patchStatus(patch: Partial<QQLikesStatus>) {
  status = { ...status, ...patch };
  emit();
}

function persist() {
  void SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(tracks.slice(0, 200))).catch(() => {});
}

function trackKey(item: PlayerTrack): string {
  return `${item.source ?? 'qq'}:${item.hash}`;
}

function dedupeTracks(list: PlayerTrack[]): PlayerTrack[] {
  const seen = new Set<string>();
  const result: PlayerTrack[] = [];
  for (const item of list) {
    if (!item || typeof item !== 'object' || !item.hash) continue;
    const key = trackKey(item);
    if (seen.has(key)) continue;
    seen.add(key);
    result.push(item);
  }
  return result;
}

function errorMessage(error: unknown): string {
  if (error instanceof Error && error.message) return error.message;
  return '同步 QQ 音乐我喜欢的音乐失败';
}

export function hydrateQQLikes(): Promise<void> {
  if (hydrated) return Promise.resolve();
  if (!hydratePromise) {
    hydratePromise = SecureStore.getItemAsync(STORAGE_KEY)
      .then((raw) => {
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              tracks = dedupeTracks(parsed);
            }
          } catch {
            tracks = [];
          }
        }
        hydrated = true;
        ready = true;
        emit();
      })
      .catch(() => {
        hydrated = true;
        ready = true;
        emit();
      });
  }
  return hydratePromise;
}

export function getQQLikedTracks(): PlayerTrack[] {
  return tracks;
}

export function getQQLikesStatus(): QQLikesStatus {
  return status;
}

/**
 * 从 QQ 音乐账号拉取「我喜欢的音乐」（dirid=201）。
 * 失败时保留本地已有缓存并把错误写入 status.error，同时向调用方抛错。
 */
export function syncQQLikesFromQQ(): Promise<void> {
  if (syncPromise) return syncPromise;
  syncPromise = (async () => {
    await hydrateQQLikes();
    patchStatus({ syncing: true, error: null });
    try {
      const result = await fetchQQFavoriteSongs(1, PAGE_SIZE);
      tracks = dedupeTracks(result.tracks);
      loadedPage = 1;
      patchStatus({
        syncing: false,
        hasMore: result.hasMore,
        total: result.total,
        synced: true,
        error: null,
      });
      persist();
    } catch (error) {
      const message = errorMessage(error);
      patchStatus({ syncing: false, synced: false, error: message });
      throw new Error(message);
    } finally {
      syncPromise = null;
    }
  })();
  return syncPromise;
}

export async function loadMoreQQLikes(): Promise<void> {
  if (status.loadingMore || status.syncing || !status.hasMore || !status.synced) return;
  const nextPage = loadedPage + 1;
  patchStatus({ loadingMore: true, error: null });
  try {
    const result = await fetchQQFavoriteSongs(nextPage, PAGE_SIZE);
    tracks = dedupeTracks([...tracks, ...result.tracks]);
    loadedPage = nextPage;
    patchStatus({
      loadingMore: false,
      hasMore: result.hasMore && result.tracks.length > 0,
      total: result.total,
    });
    persist();
  } catch (error) {
    const message = errorMessage(error);
    patchStatus({ loadingMore: false, error: message });
    throw new Error(message);
  }
}

/**
 * 喜欢/取消喜欢：同步写入 QQ 音乐账号「我喜欢的音乐」（dirid=201）。
 * 成功后才更新本地状态与缓存；失败时抛错，由调用方提示。
 */
export async function toggleQQLike(track: PlayerTrack): Promise<boolean> {
  await hydrateQQLikes();
  const key = trackKey(track);
  const index = tracks.findIndex((item) => trackKey(item) === key);
  const shouldLike = index < 0;
  if (shouldLike) {
    await likeQQSong(track);
    tracks = dedupeTracks([track, ...tracks]);
    patchStatus({ total: status.synced ? status.total + 1 : status.total });
  } else {
    await unlikeQQSong(track);
    tracks = tracks.filter((item) => trackKey(item) !== key);
    patchStatus({ total: status.synced ? Math.max(0, status.total - 1) : status.total });
  }
  emit();
  persist();
  return shouldLike;
}

export function subscribeQQLikes(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useQQLiked(): PlayerTrack[] {
  if (!hydrated) void hydrateQQLikes();
  return useSyncExternalStore(
    subscribeQQLikes,
    () => tracks,
    () => tracks
  );
}

export function useQQLikesStatus(): QQLikesStatus {
  if (!hydrated) void hydrateQQLikes();
  return useSyncExternalStore(
    subscribeQQLikes,
    () => status,
    () => status
  );
}

export function useIsQQLiked(track: PlayerTrack | null | undefined): boolean {
  if (!hydrated) void hydrateQQLikes();
  const likes = useSyncExternalStore(
    subscribeQQLikes,
    () => tracks,
    () => tracks
  );
  if (!track) return false;
  const key = trackKey(track);
  return likes.some((item) => trackKey(item) === key);
}

export function isQQLikesReady(): boolean {
  return ready;
}

/** 退出登录时清空本地喜欢缓存，避免切换账号后串用。 */
export function resetQQLikesLocal(): void {
  tracks = [];
  loadedPage = 0;
  status = {
    syncing: false,
    loadingMore: false,
    hasMore: false,
    total: 0,
    error: null,
    synced: false,
  };
  emit();
  persist();
}
