import { requireNativeModule } from 'expo-modules-core';

export type PickedAudioResult = {
  base64: string;
  filename: string;
  durationMs: number;
  sampleRate: number;
};

export type RecognizeMediaModule = {
  pickAndDecode(mode: 'audio' | 'video', maxSeconds: number): Promise<PickedAudioResult>;
  hasOverlayPermission(): Promise<boolean>;
  requestOverlayPermission(): Promise<void>;
  showOverlay(): Promise<boolean>;
  hideOverlay(): Promise<void>;
  isOverlayShown(): Promise<boolean>;
};

export default requireNativeModule<RecognizeMediaModule>('RecognizeMedia');
