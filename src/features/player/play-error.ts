import { showToast } from '@/components/ui/toast';

function messageOf(error: unknown): string {
  if (typeof error === 'string') return error.trim();
  if (error && typeof error === 'object' && 'message' in error) {
    const message = (error as { message?: unknown }).message;
    if (typeof message === 'string') return message.trim();
  }
  return '';
}

/** 把播放失败的真实原因（未登录、登录失效、无版权等）直接提示给用户，不再统一显示“播放失败”。 */
export function showPlaybackError(error: unknown) {
  showToast(messageOf(error) || '播放失败，请稍后重试');
}
