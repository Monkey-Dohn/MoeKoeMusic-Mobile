export const Palette = {
  light: {
    accent: '#1EAFFF',
    accentPressed: '#0E97E6',
    accentSoft: 'rgba(30, 175, 255, 0.10)',
    accentBorder: 'rgba(30, 175, 255, 0.24)',
    onAccent: '#FFFFFF',
    gradientStart: '#5FC6FF',
    gradientEnd: '#1EAFFF',
    background: '#F7F7FA',
    card: '#FFFFFF',
    cardAlt: '#F1F2F6',
    border: 'rgba(17, 24, 39, 0.06)',
    text: '#12131F',
    textSecondary: '#6E7386',
    textTertiary: '#9DA2B3',
    placeholderStart: '#DDF3FF',
    placeholderEnd: '#E6F1FF',
    danger: '#E5484D',
    dangerSoft: 'rgba(229, 72, 77, 0.10)',
    barSurface: 'rgba(255, 255, 255, 0.98)',
    dockShadow: '#0F172A',
    vip: '#B97B1F',
    vipSoft: 'rgba(240, 184, 90, 0.18)',
    playerTop: '#EAF6FF',
    playerBottom: '#F7F7FA',
  },
  dark: {
    accent: '#3BB8FF',
    accentPressed: '#5CC6FF',
    accentSoft: 'rgba(59, 184, 255, 0.14)',
    accentBorder: 'rgba(59, 184, 255, 0.32)',
    onAccent: '#041825',
    gradientStart: '#5FC6FF',
    gradientEnd: '#1EAFFF',
    background: '#0E0F16',
    card: '#181A24',
    cardAlt: '#20222F',
    border: 'rgba(255, 255, 255, 0.07)',
    text: '#F4F5F9',
    textSecondary: '#A6ABBD',
    textTertiary: '#6F7488',
    placeholderStart: '#123049',
    placeholderEnd: '#10202F',
    danger: '#FF6369',
    dangerSoft: 'rgba(255, 99, 105, 0.14)',
    barSurface: 'rgba(19, 21, 31, 0.98)',
    dockShadow: '#000000',
    vip: '#F0C065',
    vipSoft: 'rgba(240, 192, 101, 0.14)',
    playerTop: '#0F2940',
    playerBottom: '#0E0F16',
  },
} as const;

export type SchemeName = 'light' | 'dark';

/** Tamagui 严格样式值只接受 hex/rgba 模板字面量,不接受宽泛 string。 */
export type PaletteColor = `#${string}` | `rgba(${string})`;

export type AppPalette = { [K in keyof (typeof Palette)['light']]: PaletteColor };

export const Spacing = {
  half: 2,
  one: 4,
  two: 8,
  three: 16,
  four: 24,
  five: 32,
  six: 64,
} as const;

export const Radius = {
  sm: 12,
  md: 16,
  lg: 20,
  xl: 24,
  xxl: 28,
  pill: 999,
} as const;

export const MaxContentWidth = 800;
export const WideBreakpoint = 680;
