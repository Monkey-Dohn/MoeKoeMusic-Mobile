import * as SecureStore from 'expo-secure-store';

import { showToast } from '@/components/ui/toast';
import { bootstrapMobileApi } from '@/lib/kugou-api';

import { isLoggedIn } from './user-api';
import { getLocalDateKey, markDailyVipDoneToday, signInDailyVip, upgradeDailyVip } from './vip-api';

const STORAGE_KEY = 'kugou.app.dailyVipAuto';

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
    // 写失败只会让下次启动再试一次，不影响正常使用
  }
}

let runPromise: Promise<void> | null = null;

/**
 * 冷启动时调用：每天自动签到领取 1 天畅听 VIP，并顺带升级为概念版 VIP（更高音质）。
 * 当天已执行过、未登录或网络失败时静默跳过，不打扰用户。
 */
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
  const today = getLocalDateKey();
  if ((await readLastAutoDate()) === today) {
    return;
  }

  await bootstrapMobileApi();
  if (!isLoggedIn()) {
    return;
  }

  const signIn = await signInDailyVip();
  let toastMessage = '';

  if (!signIn.alreadyDone) {
    toastMessage = signIn.message;
  } else if (signIn.message.includes('风控')) {
    await writeLastAutoDate(today);
    showToast(signIn.message);
    return;
  }

  if (!signIn.alreadyDone || signIn.canUpgrade) {
    await markDailyVipDoneToday();
  }

  if (signIn.canUpgrade) {
    try {
      const upgrade = await upgradeDailyVip();
      if (!upgrade.alreadyDone) {
        toastMessage = toastMessage ? `${toastMessage}，并升级概念版 VIP` : upgrade.message;
      }
    } catch {
      // 升级失败不影响已经领到的畅听 VIP
    }
  }

  await writeLastAutoDate(today);
  if (toastMessage) {
    showToast(toastMessage);
  }
}
