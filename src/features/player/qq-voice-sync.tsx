import { useEffect } from 'react';

import { libraryActions, useLikedMap } from '@/features/library/store';

import { usePlayer } from './store';
import { writeVoiceState } from './voice-state';

/**
 * 把当前曲目、播放状态和「我喜欢」状态写到应用 files 目录，
 * 供同进程的 QQ 语音 AIDL Service（小爱）回答 getCurrentSong/isFavouriteMid/getPlaybackState。
 */
export function QQVoiceSync() {
  const { track, playing, buffering, mode, index } = usePlayer();
  const likedMap = useLikedMap();
  const hash = track?.hash ?? '';
  const title = track?.title ?? '';
  const artist = track?.artist ?? '';
  const album = track?.album ?? '';
  const durationMs = track?.durationMs ?? 0;
  const liked = hash ? likedMap[hash] !== undefined : false;

  // 启动时拉一次「我喜欢」映射，避免没打开过播放页时小爱拿到空的收藏状态。
  useEffect(() => {
    void libraryActions.ensure().catch(() => undefined);
  }, []);

  useEffect(() => {
    writeVoiceState({
      hash,
      title,
      artist,
      album,
      durationMs,
      index,
      playing,
      buffering,
      mode,
      liked,
      likedHashes: Object.keys(likedMap),
    });
    // likedMap 对象只在喜欢列表变化时整体替换，作为依赖可同步所有收藏变化。
  }, [hash, title, artist, album, durationMs, index, playing, buffering, mode, liked, likedMap]);

  return null;
}
