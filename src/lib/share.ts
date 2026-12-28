import { Share } from 'react-native';

import type { PlayerTrack } from '@/features/player/types';

/** 分享当前歌曲（歌名 + 歌手）。 */
export async function shareTrack(track: PlayerTrack): Promise<boolean> {
  const message = `分享歌曲《${track.artist} - ${track.title}》`;

  try {
    const result = await Share.share({ message }, { dialogTitle: '分享歌曲' });
    return result.action !== Share.dismissedAction;
  } catch {
    return false;
  }
}
