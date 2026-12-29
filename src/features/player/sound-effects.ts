import type { AudioPlayer } from 'expo-audio';

import {
  getSoundEffectPreset,
  isSoundEffectId,
  SOUND_EFFECT_PRESETS,
  type SoundEffectId,
  type SoundEffectPreset,
} from '@/constants/soundEffects';
import { getSoundEffectId, settingsActions } from '@/features/settings/store';

export { isSoundEffectId, SOUND_EFFECT_PRESETS, type SoundEffectId, type SoundEffectPreset };

/** 把当前音效预设应用到 expo-audio 播放器（原生补丁提供的 setSoundEffect 方法）。 */
export function applySoundEffect(player: AudioPlayer | null, id: SoundEffectId = getSoundEffectId()): void {
  if (!player) {
    return;
  }

  const preset = getSoundEffectPreset(id);
  const target = player as unknown as { setSoundEffect?: (presetIndex: number) => void };
  try {
    target.setSoundEffect?.(preset.nativeIndex);
  } catch {
    // 忽略个别机型 AudioEffect 不可用导致的异常
  }
}

/** 切换音效并持久化。 */
export function setSoundEffect(id: SoundEffectId, player: AudioPlayer | null): void {
  settingsActions.setSoundEffectId(id);
  applySoundEffect(player, id);
}
