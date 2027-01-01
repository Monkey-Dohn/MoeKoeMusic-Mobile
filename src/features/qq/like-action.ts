import { Alert } from 'react-native';

import { showToast } from '@/components/ui/toast';
import type { PlayerTrack } from '@/features/player/types';
import { getQQLikedTracks, hydrateQQLikes, toggleQQLike } from '@/features/qq/likes';
import { hydrateQQAccount } from '@/features/qq/qq-api';

function trackKey(track: PlayerTrack): string {
  return `${track.source ?? 'qq'}:${track.hash}`;
}

/**
 * 红心操作统一入口：先弹确认，再写入 QQ 音乐账号「我喜欢的音乐」（dirid=201）。
 */
export async function confirmQQLikeToggle(
  track: PlayerTrack,
  handlers?: { onSuccess?: (liked: boolean) => void; onError?: (message: string) => void }
): Promise<void> {
  await hydrateQQLikes();
  const account = await hydrateQQAccount();
  if (!account) {
    showToast('请先登录 QQ 音乐');
    return;
  }
  const liked = getQQLikedTracks().some((item) => trackKey(item) === trackKey(track));
  Alert.alert(
    liked ? '取消喜欢' : '添加到喜欢的音乐',
    liked
      ? `确定将《${track.title}》从 QQ 音乐「我喜欢的音乐」移除？`
      : `确定将《${track.title}》添加到 QQ 音乐「我喜欢的音乐」？`,
    [
      { text: '取消', style: 'cancel' },
      {
        text: liked ? '移除' : '喜欢',
        style: liked ? 'destructive' : 'default',
        onPress: () => {
          void toggleQQLike(track)
            .then((result) => {
              showToast(
                result ? '已添加到 QQ 音乐「我喜欢的音乐」' : '已从 QQ 音乐「我喜欢的音乐」移除'
              );
              handlers?.onSuccess?.(result);
            })
            .catch((error: unknown) => {
              const message = error instanceof Error && error.message ? error.message : '操作失败，请稍后重试';
              showToast(message);
              handlers?.onError?.(message);
            });
        },
      },
    ]
  );
}
