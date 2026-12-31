import * as SecureStore from 'expo-secure-store';

import { showToast } from '@/components/ui/toast';
import { claimQQSignIn, hydrateQQAccount, refreshQQProfile } from '@/features/qq/qq-api';

const STORAGE_KEY = 'qq_lite.dailySignAuto.v1';

async function readLastAutoDate(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(STORAGE_KEY);
  } catch {
    return null;
  }
}

async function writeLastAutoDate(date: string): Promise<void> {
  try {
    await SecureStore.setItemAsync(STORAGE_KEY, date);
  } catch {
    // 写失败只会让下次启动再试一次
  }
}

function localDateKey(): string {
  const now = new Date();
  return `${now.getFullYear()}-${now.getMonth() + 1}-${now.getDate()}`;
}

let runPromise: Promise<void> | null = null;

/** 冷启动时调用：每天自动领取 QQ 音乐简洁版畅听卡。 */
export function runAutoDailyVip(): Promise<void> {
  if (!runPromise) {
    runPromise = autoDailyVip()
      .catch(() => undefined)
      .finally(() => {
        runPromise = null;
      });
  }
  return runPromise;
}

async function autoDailyVip(): Promise<void> {
  const today = localDateKey();
  if ((await readLastAutoDate()) === today) {
    return;
  }

  const account = await hydrateQQAccount();
  if (!account) {
    return;
  }

  try {
    const result = await claimQQSignIn();
    await writeLastAutoDate(today);
    if (result.success) {
      showToast('今日畅听卡已自动领取');
      void refreshQQProfile();
    } else if (result.alreadyDone) {
      showToast('今天已经领过畅听卡了');
    }
  } catch {
    // 未登录、登录失效或网络失败时留给「我的」页手动重试
  }
}
