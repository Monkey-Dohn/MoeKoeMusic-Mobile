import { requireNativeModule } from 'expo-modules-core';

type QQCookieModule = {
  getCookie(url: string): Promise<string>;
  clearCookies(): Promise<void>;
};

export default requireNativeModule<QQCookieModule>('QQCookie');
