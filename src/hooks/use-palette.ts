import { useColorScheme } from 'react-native';

import { getPalette } from '@/constants/accents';
import type { AppPalette, SchemeName } from '@/constants/theme';
import { useAccentId } from '@/features/settings/store';

export function useEffectiveScheme(): SchemeName {
  // 深浅色始终跟随系统，不采用旧版本里手动选择的主题
  const systemScheme = useColorScheme();
  return systemScheme === 'dark' ? 'dark' : 'light';
}

export function usePalette(): AppPalette {
  const scheme = useEffectiveScheme();
  const accentId = useAccentId();
  return getPalette(accentId, scheme);
}

export function useIsDark(): boolean {
  return useEffectiveScheme() === 'dark';
}
