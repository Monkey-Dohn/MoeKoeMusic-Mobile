import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';

import type { PlayerTrack } from '@/features/player/types';

const STORAGE_KEY = 'qq_lite_play_history_v1';
const MAX_ITEMS = 80;

export type HistoryEntry = {
  track: PlayerTrack;
  playedAt: number;
};

let entries: HistoryEntry[] = [];
let hydrated = false;
let hydratePromise: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function persist() {
  void SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(entries.slice(0, MAX_ITEMS))).catch(
    () => {}
  );
}

export function hydrateQQHistory(): Promise<void> {
  if (hydrated) return Promise.resolve();
  if (!hydratePromise) {
    hydratePromise = SecureStore.getItemAsync(STORAGE_KEY)
      .then((raw) => {
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              entries = parsed.filter(
                (item) => item && item.track && typeof item.track.hash === 'string'
              );
            }
          } catch {
            entries = [];
          }
        }
        hydrated = true;
        emit();
      })
      .catch(() => {
        hydrated = true;
        emit();
      });
  }
  return hydratePromise;
}

export function recordHistory(track: PlayerTrack) {
  if (!track?.hash) return;
  const now = Date.now();
  const filtered = entries.filter(
    (item) =>
      !(item.track.hash === track.hash && (item.track.source ?? 'qq') === (track.source ?? 'qq'))
  );
  entries = [{ track, playedAt: now }, ...filtered].slice(0, MAX_ITEMS);
  hydrated = true;
  emit();
  persist();
}

export function getHistoryEntries(): HistoryEntry[] {
  return entries;
}

export function clearHistory() {
  entries = [];
  hydrated = true;
  emit();
  persist();
}

export function subscribeQQHistory(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function useQQHistory(): HistoryEntry[] {
  if (!hydrated) void hydrateQQHistory();
  return useSyncExternalStore(
    subscribeQQHistory,
    () => entries,
    () => entries
  );
}
