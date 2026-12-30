import { hydrateSettings } from '@/features/settings/store';

import { runVoiceCommand, type VoiceCommandParams } from './voice-commands';
import { startVoiceStateWatcher, writeCurrentVoiceState } from './voice-state';

let watcherStarted = false;

function toParams(raw: unknown): VoiceCommandParams {
  const result: VoiceCommandParams = {};
  if (!raw || typeof raw !== 'object') {
    return result;
  }
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    if (typeof value === 'string') {
      result[key] = value;
    } else if (typeof value === 'number' || typeof value === 'boolean') {
      result[key] = String(value);
    }
  }
  return result;
}

/** Headless JS 任务：锁屏/后台收到小爱指令时，不打开界面也能完成搜索与播放。 */
export async function runHeadlessVoiceTask(raw: unknown): Promise<void> {
  try {
    await hydrateSettings().catch(() => undefined);
    if (!watcherStarted) {
      watcherStarted = true;
      startVoiceStateWatcher();
    }
    await runVoiceCommand(toParams(raw));
    writeCurrentVoiceState();
  } catch (error) {
    console.warn('[voice-headless] command failed', error);
  }
}
