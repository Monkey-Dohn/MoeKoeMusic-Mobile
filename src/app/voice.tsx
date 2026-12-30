import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef } from 'react';
import { View } from 'tamagui';

import { runVoiceCommand, type VoiceCommandParams } from '@/features/player/voice-commands';

/**
 * 小爱语音指令落点：原生 QQMusicApiService 收到指令后优先走 Headless 任务；
 * 该页面保留为兜底入口（kugou:///voice?action=...），两者共用同一份 runVoiceCommand。
 */
export default function VoiceScreen() {
  const params = useLocalSearchParams<Record<string, string | string[]>>();
  const router = useRouter();
  const lastHandled = useRef('');

  const stamp = Array.isArray(params.ts) ? params.ts[0] : params.ts;
  const actionRaw = Array.isArray(params.action) ? params.action[0] : params.action;

  useEffect(() => {
    const token = `${stamp ?? ''}|${actionRaw ?? ''}`;
    if (lastHandled.current === token) {
      return;
    }
    lastHandled.current = token;

    let cancelled = false;
    void runVoiceCommand(params as VoiceCommandParams).then((destination) => {
      if (cancelled) {
        return;
      }
      router.replace(destination === 'player' ? '/player' : '/');
    });

    return () => {
      cancelled = true;
    };
    // 仅在深链参数变化时重新执行
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stamp, actionRaw]);

  return <View flex={1} backgroundColor="$background" />;
}
