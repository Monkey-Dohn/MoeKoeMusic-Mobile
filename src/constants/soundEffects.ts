export type SoundEffectId = 'off' | 'vivid' | 'bass' | 'vocal' | 'live' | 'soft';

export type SoundEffectPreset = {
  id: SoundEffectId;
  /** 传给原生 expo-audio 补丁的预设序号。 */
  nativeIndex: number;
  name: string;
  description: string;
  icon: string;
};

export const SOUND_EFFECT_PRESETS: SoundEffectPreset[] = [
  {
    id: 'off',
    nativeIndex: 0,
    name: '原声',
    description: '关闭音效，保持原始声音',
    icon: 'music-note-off-outline',
  },
  {
    id: 'vivid',
    nativeIndex: 1,
    name: '3D丽音',
    description: '环绕立体声，声场更开阔',
    icon: 'surround-sound',
  },
  {
    id: 'bass',
    nativeIndex: 2,
    name: '超重低音',
    description: '低频更有力，鼓点更带感',
    icon: 'speaker',
  },
  {
    id: 'vocal',
    nativeIndex: 3,
    name: '纯净人声',
    description: '突出人声，歌声更清澈',
    icon: 'account-voice',
  },
  {
    id: 'live',
    nativeIndex: 4,
    name: '现场全景',
    description: '音乐厅般的现场包围感',
    icon: 'theater',
  },
  {
    id: 'soft',
    nativeIndex: 5,
    name: '柔和',
    description: '削弱刺耳高频，听感更柔和',
    icon: 'weather-night',
  },
];

const SOUND_EFFECT_IDS = new Set<string>(SOUND_EFFECT_PRESETS.map((preset) => preset.id));

export function isSoundEffectId(value: unknown): value is SoundEffectId {
  return typeof value === 'string' && SOUND_EFFECT_IDS.has(value);
}

export function getSoundEffectPreset(id: SoundEffectId): SoundEffectPreset {
  return SOUND_EFFECT_PRESETS.find((preset) => preset.id === id) ?? SOUND_EFFECT_PRESETS[0];
}
