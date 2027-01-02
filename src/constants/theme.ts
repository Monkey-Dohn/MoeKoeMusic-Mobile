export const Palette = {
  light: {
    accent: '#31C27C',
    accentPressed: '#27A869',
    accentSoft: 'rgba(49, 194, 124, 0.10)',
    accentBorder: 'rgba(49, 194, 124, 0.26)',
    onAccent: '#FFFFFF',
    gradientStart: '#60D79E',
    gradientEnd: '#31C27C',
    background: '#FFFFFF',
    card: '#F5F6F7',
    cardAlt: '#ECEFF1',
    border: 'rgba(17, 24, 39, 0.07)',
    text: '#111214',
    textSecondary: '#686B73',
    textTertiary: '#9A9DA5',
    placeholderStart: '#DDF5E9',
    placeholderEnd: '#E7F4EE',
    danger: '#F04A4F',
    dangerSoft: 'rgba(240, 74, 79, 0.10)',
    barSurface: '#FFFFFF',
    dockShadow: '#0F172A',
    vip: '#B8862D',
    vipSoft: 'rgba(230, 178, 82, 0.18)',
    playerTop: '#F0FAF5',
    playerBottom: '#FFFFFF',
  },
  dark: {
    accent: '#31C27C',
    accentPressed: '#4BD490',
    accentSoft: 'rgba(49, 194, 124, 0.14)',
    accentBorder: 'rgba(49, 194, 124, 0.30)',
    onAccent: '#FFFFFF',
    gradientStart: '#4ED79A',
    gradientEnd: '#27AE6B',
    background: '#0B0B0C',
    card: '#18191B',
    cardAlt: '#232427',
    border: 'rgba(255, 255, 255, 0.08)',
    text: '#F4F4F5',
    textSecondary: '#A4A6AC',
    textTertiary: '#72757B',
    placeholderStart: '#12241C',
    placeholderEnd: '#0E1714',
    danger: '#FF5C5C',
    dangerSoft: 'rgba(255, 92, 92, 0.14)',
    barSurface: '#0B0B0C',
    dockShadow: '#000000',
    vip: '#E7C27E',
    vipSoft: 'rgba(231, 194, 126, 0.16)',
    playerTop: '#0F1B15',
    playerBottom: '#0B0B0C',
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
