import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';

import type { PlayerTrack } from '@/features/player/types';

const STORAGE_KEY = 'qq_lite_liked_tracks_v1';

let tracks: PlayerTrack[] = [];
let ready = false;
let hydrated = false;
let hydratePromise: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function persist() {
  void SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(tracks.slice(0, 200))).catch(() => {});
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
              tracks = parsed.filter((item) => item && typeof item === 'object' && item.hash);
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

export function toggleQQLike(track: PlayerTrack): boolean {
  const index = tracks.findIndex(
    (item) => item.hash === track.hash && (item.source ?? 'qq') === (track.source ?? 'qq')
  );
  let liked: boolean;
  if (index >= 0) {
    tracks = tracks.filter((_, i) => i !== index);
    liked = false;
  } else {
    tracks = [track, ...tracks];
    liked = true;
  }
  emit();
  persist();
  return liked;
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

export function useIsQQLiked(track: PlayerTrack | null | undefined): boolean {
  if (!hydrated) void hydrateQQLikes();
  const likes = useSyncExternalStore(
    subscribeQQLikes,
    () => tracks,
    () => tracks
  );
  if (!track) return false;
  return likes.some(
    (item) => item.hash === track.hash && (item.source ?? 'qq') === (track.source ?? 'qq')
  );
}

export function isQQLikesReady(): boolean {
  return ready;
}
