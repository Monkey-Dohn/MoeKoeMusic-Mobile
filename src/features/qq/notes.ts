import * as SecureStore from 'expo-secure-store';
import { useSyncExternalStore } from 'react';

import type { PlayerTrack } from '@/features/player/types';

const STORAGE_KEY = 'qq_lite_local_notes_v1';
const MAX_NOTES = 80;

export type LocalNote = {
  id: string;
  text: string;
  track: PlayerTrack | null;
  createdAt: number;
};

let notes: LocalNote[] = [];
let hydrated = false;
let hydratePromise: Promise<void> | null = null;
const listeners = new Set<() => void>();

function emit() {
  for (const listener of listeners) listener();
}

function persist() {
  void SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(notes.slice(0, MAX_NOTES))).catch(
    () => undefined
  );
}

export function hydrateLocalNotes(): Promise<void> {
  if (hydrated) return Promise.resolve();
  if (!hydratePromise) {
    hydratePromise = SecureStore.getItemAsync(STORAGE_KEY)
      .then((raw) => {
        if (raw) {
          try {
            const parsed = JSON.parse(raw);
            if (Array.isArray(parsed)) {
              notes = parsed.filter(
                (item) => item && typeof item.id === 'string' && typeof item.text === 'string'
              );
            }
          } catch {
            notes = [];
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

export function addLocalNote(text: string, track: PlayerTrack | null) {
  const trimmed = text.trim();
  if (!trimmed) return;
  const note: LocalNote = {
    id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
    text: trimmed,
    track,
    createdAt: Date.now(),
  };
  notes = [note, ...notes].slice(0, MAX_NOTES);
  hydrated = true;
  emit();
  persist();
}

export function removeLocalNote(id: string) {
  notes = notes.filter((item) => item.id !== id);
  emit();
  persist();
}

export function useLocalNotes(): LocalNote[] {
  if (!hydrated) void hydrateLocalNotes();
  return useSyncExternalStore(
    (listener) => {
      listeners.add(listener);
      return () => listeners.delete(listener);
    },
    () => notes,
    () => notes
  );
}
