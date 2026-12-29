import { Ionicons } from '@expo/vector-icons';
import {
  getRecordingPermissionsAsync,
  requestRecordingPermissionsAsync,
  setAudioModeAsync,
  useAudioStream,
} from 'expo-audio';
import { LinearGradient } from 'expo-linear-gradient';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import {
  Animated,
  AppState,
  Easing,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  View as RNView,
  useWindowDimensions,
} from 'react-native';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Spinner, Text, View, XStack, YStack } from 'tamagui';

import RecognizeMedia from '../../modules/recognize-media';
import { Artwork } from '@/components/ui/artwork';
import { MINI_PLAYER_HEIGHT, MiniPlayer } from '@/components/ui/mini-player';
import { SongListItem } from '@/components/ui/song-list-item';
import { showToast } from '@/components/ui/toast';
import { TrackActionsSheet } from '@/components/ui/track-actions-sheet';
import { MaxContentWidth } from '@/constants/theme';
import { playerActions, useHasTrack, usePlayer } from '@/features/player/store';
import type { PlayerTrack } from '@/features/player/types';
import {
  buildRecognizePcm,
  loadRecognizeChart,
  recognizeAudio,
  recognizeFile,
  recognizeHumAudio,
  RECOGNIZE_HUM_MAX_SECONDS,
  RECOGNIZE_LIVE_WINDOW_SECONDS,
  RECOGNIZE_MAX_SECONDS,
  RECOGNIZE_SAMPLE_RATE,
  type PcmChunk,
  type RecognizeChart,
  type RecognizeMatch,
  type RecognizeMode,
} from '@/features/recognize/recognize-api';
import { usePalette } from '@/hooks/use-palette';

type Status = 'idle' | 'recording' | 'picking' | 'recognizing' | 'success' | 'failed';

type ModeConfig = {
  key: RecognizeMode;
  label: string;
  icon: keyof typeof Ionicons.glyphMap;
  idleTitle: string;
  footer: string;
  maxSeconds: number;
};

const MODES: ModeConfig[] = [
  {
    key: 'hum',
    label: '哼唱识别',
    icon: 'mic-outline',
    idleTitle: '哼唱歌曲的旋律，12 秒以上识别更准',
    footer: '对着手机哼唱，保持环境安静',
    maxSeconds: RECOGNIZE_HUM_MAX_SECONDS,
  },
  {
    key: 'video',
    label: '视频识曲',
    icon: 'film-outline',
    idleTitle: '视频背景音乐也可用',
    footer: '选择手机里的视频，自动提取音轨识别',
    maxSeconds: RECOGNIZE_MAX_SECONDS,
  },
  {
    key: 'local',
    label: '本地识曲',
    icon: 'folder-open-outline',
    idleTitle: '选择本地音频文件，帮你识别歌曲',
    footer: '支持 MP3、FLAC、M4A、WAV 等常见格式',
    maxSeconds: RECOGNIZE_MAX_SECONDS,
  },
  {
    key: 'live',
    label: 'live识别',
    icon: 'radio-outline',
    idleTitle: '现场 / Live 识别，持续聆听自动找歌',
    footer: '适合演唱会、现场音乐，点击停止结束',
    maxSeconds: RECOGNIZE_LIVE_WINDOW_SECONDS,
  },
];

/** 与 player/store 的全局播放配置保持一致，录音结束后恢复。 */
const PLAYBACK_AUDIO_MODE = {
  allowsRecording: false,
  playsInSilentMode: true,
  shouldPlayInBackground: true,
  interruptionMode: 'mixWithOthers',
} as const;

const RECORDING_AUDIO_MODE = {
  ...PLAYBACK_AUDIO_MODE,
  allowsRecording: true,
} as const;

const CARD_GAP = 14;

export default function RecognizeScreen() {
  const palette = usePalette();
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const hasTrack = useHasTrack();
  const { track } = usePlayer();
  const params = useLocalSearchParams<{ auto?: string; mode?: string }>();
  const { width: windowWidth } = useWindowDimensions();

  const [mode, setMode] = useState<RecognizeMode>('standard');
  const modeRef = useRef<RecognizeMode>('standard');
  const [status, setStatus] = useState<Status>('idle');
  const [seconds, setSeconds] = useState(0);
  const [errorMsg, setErrorMsg] = useState('');
  const [matches, setMatches] = useState<RecognizeMatch[]>([]);
  const [selectedIndex, setSelectedIndex] = useState(0);
  const [actionTrack, setActionTrack] = useState<PlayerTrack | null>(null);
  const [overlayOn, setOverlayOn] = useState(false);
  const [chart, setChart] = useState<RecognizeChart | null>(null);
  const [chartOpen, setChartOpen] = useState(false);
  const [chartLoading, setChartLoading] = useState(false);

  const chunksRef = useRef<PcmChunk[]>([]);
  const capturingRef = useRef(false);
  const recordingModeRef = useRef<RecognizeMode>('standard');
  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const secondsRef = useRef(0);
  const recognizeSeqRef = useRef(0);
  const liveRunningRef = useRef(false);
  const liveRestartTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingOverlayRef = useRef(false);
  const autoStartedRef = useRef(false);

  const { stream } = useAudioStream({
    sampleRate: RECOGNIZE_SAMPLE_RATE,
    channels: 1,
    encoding: 'int16',
    onBuffer: (buffer) => {
      if (capturingRef.current) {
        chunksRef.current.push({
          data: buffer.data,
          sampleRate: buffer.sampleRate,
          channels: buffer.channels,
        });
      }
    },
  });
  const streamRef = useRef(stream);
  streamRef.current = stream;

  const pulse = useRef(new Animated.Value(0)).current;
  const ripple = useRef(new Animated.Value(0)).current;

  const recording = status === 'recording';
  const busy = status === 'recording' || status === 'picking' || status === 'recognizing';
  const activeConfig = MODES.find((item) => item.key === mode) ?? null;

  useEffect(() => {
    if (!recording) {
      pulse.setValue(0);
      ripple.setValue(0);
      return;
    }

    const pulseLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: 700,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: 700,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: true,
        }),
      ])
    );
    const rippleLoop = Animated.loop(
      Animated.timing(ripple, {
        toValue: 1,
        duration: 1600,
        easing: Easing.out(Easing.quad),
        useNativeDriver: true,
      })
    );
    pulseLoop.start();
    rippleLoop.start();
    return () => {
      pulseLoop.stop();
      rippleLoop.stop();
    };
  }, [recording, pulse, ripple]);

  useEffect(() => {
    void RecognizeMedia.isOverlayShown()
      .then(setOverlayOn)
      .catch(() => undefined);
    void loadRecognizeChart()
      .then(setChart)
      .catch(() => undefined);

    const subscription = AppState.addEventListener('change', (nextState) => {
      if (nextState !== 'active' || !pendingOverlayRef.current) {
        return;
      }
      pendingOverlayRef.current = false;
      void RecognizeMedia.hasOverlayPermission().then(async (granted) => {
        if (!granted) {
          setOverlayOn(false);
          showToast('未授予悬浮窗权限');
          return;
        }
        try {
          const shown = await RecognizeMedia.showOverlay();
          setOverlayOn(shown);
          if (!shown) {
            showToast('悬浮窗开启失败');
          }
        } catch {
          setOverlayOn(false);
          showToast('悬浮窗开启失败');
        }
      });
    });

    return () => subscription.remove();
  }, []);

  useEffect(() => {
    if (params.auto !== '1' || autoStartedRef.current) {
      return;
    }
    autoStartedRef.current = true;
    const nextMode: RecognizeMode =
      params.mode === 'hum' || params.mode === 'video' || params.mode === 'local'
        ? params.mode
        : 'live';
    modeRef.current = nextMode;
    setMode(nextMode);
    if (nextMode === 'live') {
      liveRunningRef.current = true;
      const timer = setTimeout(() => {
        void startRecording('live');
      }, 350);
      return () => clearTimeout(timer);
    }
    return undefined;
  }, [params.auto, params.mode]);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearInterval(timerRef.current);
      }
      if (liveRestartTimerRef.current) {
        clearTimeout(liveRestartTimerRef.current);
      }
      liveRunningRef.current = false;
      capturingRef.current = false;
      try {
        streamRef.current.stop();
      } catch {
        // 未开始录音时 stop 可能抛错，忽略
      }
      void setAudioModeAsync(PLAYBACK_AUDIO_MODE).catch(() => undefined);
    };
  }, []);

  function clearTimer() {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
  }

  function clearLiveRestart() {
    if (liveRestartTimerRef.current) {
      clearTimeout(liveRestartTimerRef.current);
      liveRestartTimerRef.current = null;
    }
  }

  async function startRecording(targetMode: RecognizeMode) {
    if (busy && targetMode !== 'live') {
      return;
    }
    if (targetMode === 'live' && status === 'recording') {
      return;
    }

    try {
      let permission = await getRecordingPermissionsAsync();
      if (!permission.granted) {
        permission = await requestRecordingPermissionsAsync();
      }
      if (!permission.granted) {
        liveRunningRef.current = false;
        setStatus('failed');
        setErrorMsg('需要麦克风权限才能识曲，请在系统设置中允许');
        return;
      }
    } catch {
      liveRunningRef.current = false;
      setStatus('failed');
      setErrorMsg('无法获取麦克风权限');
      return;
    }

    // 录音时暂停自家播放，避免识别到正在播的歌
    playerActions.pause();

    chunksRef.current = [];
    setMatches([]);
    setSelectedIndex(0);
    setErrorMsg('');
    setSeconds(0);
    secondsRef.current = 0;
    recordingModeRef.current = targetMode;

    try {
      await setAudioModeAsync(RECORDING_AUDIO_MODE);
      await stream.start();
    } catch (error) {
      void setAudioModeAsync(PLAYBACK_AUDIO_MODE).catch(() => undefined);
      liveRunningRef.current = false;
      setStatus('failed');
      setErrorMsg(error instanceof Error ? error.message : '无法启动录音');
      return;
    }

    capturingRef.current = true;
    setStatus('recording');
    clearTimer();
    const maxSeconds =
      targetMode === 'hum'
        ? RECOGNIZE_HUM_MAX_SECONDS
        : targetMode === 'live'
          ? RECOGNIZE_LIVE_WINDOW_SECONDS
          : RECOGNIZE_MAX_SECONDS;
    timerRef.current = setInterval(() => {
      secondsRef.current += 1;
      setSeconds(secondsRef.current);
      if (secondsRef.current >= maxSeconds) {
        stopRecording();
      }
    }, 1000);
  }

  function stopRecording() {
    if (!capturingRef.current) {
      return;
    }

    clearTimer();
    capturingRef.current = false;
    try {
      stream.stop();
    } catch {
      // 忽略重复 stop
    }
    void setAudioModeAsync(PLAYBACK_AUDIO_MODE).catch(() => undefined);
    void runRecognize(recordingModeRef.current);
  }

  async function runRecognize(targetMode: RecognizeMode) {
    const pcm = buildRecognizePcm(chunksRef.current);
    const seq = ++recognizeSeqRef.current;

    if (targetMode === 'live' && liveRunningRef.current) {
      if (pcm.byteLength < RECOGNIZE_SAMPLE_RATE * 2 * 4) {
        setStatus('idle');
        setErrorMsg('');
        setSeconds(0);
        liveRestartTimerRef.current = setTimeout(() => {
          if (liveRunningRef.current) {
            void startRecording('live');
          }
        }, 400);
        return;
      }
    } else if (pcm.byteLength < RECOGNIZE_SAMPLE_RATE * 2) {
      setStatus('failed');
      setErrorMsg('没有录到足够的声音，请靠近音源重试');
      return;
    }

    setStatus('recognizing');
    try {
      let result = targetMode === 'hum' ? await recognizeHumAudio(pcm) : await recognizeAudio(pcm);
      if (!result.length) {
        result = await recognizeAudio(pcm);
      }
      if (seq !== recognizeSeqRef.current) {
        return;
      }

      if (result.length) {
        liveRunningRef.current = false;
        clearLiveRestart();
        setMatches(result);
        setSelectedIndex(0);
        setStatus('success');
        return;
      }

      if (targetMode === 'live' && liveRunningRef.current) {
        setStatus('idle');
        setSeconds(0);
        setErrorMsg('');
        liveRestartTimerRef.current = setTimeout(() => {
          if (liveRunningRef.current) {
            void startRecording('live');
          }
        }, 500);
        return;
      }

      liveRunningRef.current = false;
      setStatus('failed');
      setErrorMsg('未识别到歌曲，请靠近音源重试');
    } catch {
      if (seq !== recognizeSeqRef.current) {
        return;
      }
      if (targetMode === 'live' && liveRunningRef.current) {
        setStatus('idle');
        setSeconds(0);
        liveRestartTimerRef.current = setTimeout(() => {
          if (liveRunningRef.current) {
            void startRecording('live');
          }
        }, 1200);
        return;
      }
      liveRunningRef.current = false;
      setStatus('failed');
      setErrorMsg('识别过程出错，请检查网络后重试');
    }
  }

  async function pickAndRecognize(targetMode: 'audio' | 'video') {
    if (busy) {
      return;
    }
    clearLiveRestart();
    liveRunningRef.current = false;
    playerActions.pause();
    setMatches([]);
    setSelectedIndex(0);
    setErrorMsg('');
    setStatus('picking');
    try {
      const picked = await recognizeFile(targetMode);
      if (!picked) {
        setStatus('idle');
        return;
      }
      if (picked.matches.length) {
        setMatches(picked.matches);
        setSelectedIndex(0);
        setStatus('success');
      } else {
        setStatus('failed');
        setErrorMsg('未识别到歌曲，换个文件或片段再试试');
      }
    } catch (error) {
      setStatus('failed');
      setErrorMsg(error instanceof Error ? error.message : '文件读取失败，请重试');
    }
  }

  function toggleRecording() {
    if (status === 'recording') {
      if (mode === 'live') {
        liveRunningRef.current = false;
      }
      stopRecording();
      return;
    }
    if (mode === 'video') {
      void pickAndRecognize('video');
      return;
    }
    if (mode === 'local') {
      void pickAndRecognize('audio');
      return;
    }
    clearLiveRestart();
    if (mode === 'live') {
      liveRunningRef.current = true;
    }
    void startRecording(mode);
  }

  function reset() {
    clearTimer();
    clearLiveRestart();
    liveRunningRef.current = false;
    capturingRef.current = false;
    secondsRef.current = 0;
    recognizeSeqRef.current += 1;
    setStatus('idle');
    setMatches([]);
    setSelectedIndex(0);
    setErrorMsg('');
    setSeconds(0);
  }

  function selectMode(nextMode: RecognizeMode) {
    if (busy) {
      return;
    }
    // 再次点击当前模式回到普通听歌识曲（顶部四个入口与酷狗一致，普通识曲用大麦克风按钮）
    if (mode === nextMode) {
      reset();
      modeRef.current = 'standard';
      setMode('standard');
      showToast('已切回普通识曲');
      return;
    }
    reset();
    modeRef.current = nextMode;
    setMode(nextMode);
  }

  async function toggleOverlay(next: boolean) {
    if (!next) {
      pendingOverlayRef.current = false;
      try {
        await RecognizeMedia.hideOverlay();
      } catch {
        // 忽略
      }
      setOverlayOn(false);
      return;
    }
    try {
      const granted = await RecognizeMedia.hasOverlayPermission();
      if (!granted) {
        pendingOverlayRef.current = true;
        await RecognizeMedia.requestOverlayPermission();
        showToast('请允许显示在其他应用上层，返回后自动开启');
        return;
      }
      const shown = await RecognizeMedia.showOverlay();
      setOverlayOn(shown);
      if (shown) {
        showToast('悬浮窗已开启，切到其他应用也能使用');
      } else {
        showToast('悬浮窗开启失败');
      }
    } catch {
      setOverlayOn(false);
      showToast('悬浮窗开启失败');
    }
  }

  function openChart() {
    setChartOpen(true);
    if (!chart && !chartLoading) {
      setChartLoading(true);
      void loadRecognizeChart()
        .then(setChart)
        .catch(() => showToast('榜单加载失败，请稍后重试'))
        .finally(() => setChartLoading(false));
    }
  }

  function searchMatch(item: PlayerTrack) {
    router.push({ pathname: '/search', params: { q: `${item.title} ${item.artist}` } });
  }

  const statusText =
    status === 'picking'
      ? '正在读取文件…'
      : status === 'recognizing'
        ? '识别中，请稍候…'
        : status === 'recording'
          ? mode === 'live'
            ? `正在现场聆听 ${seconds}s`
            : `正在聆听 ${seconds}s`
          : status === 'failed'
            ? errorMsg || '未识别到歌曲'
            : (activeConfig?.idleTitle ?? '帮你识别周围播放的歌曲');

  const hintText =
    status === 'recording'
      ? mode === 'live'
        ? `每 ${RECOGNIZE_LIVE_WINDOW_SECONDS} 秒自动识别一次，点击停止`
        : mode === 'hum'
          ? `最长录制 ${RECOGNIZE_HUM_MAX_SECONDS} 秒，哼唱 12 秒以上更准`
          : `最长录制 ${RECOGNIZE_MAX_SECONDS} 秒，可点击提前结束`
      : status === 'failed'
        ? '可以点击上方按钮重新识别'
        : (activeConfig?.footer ?? '靠近音源，点击按钮开始识别，支持外放歌曲');

  const contentWidth = Math.min(windowWidth, MaxContentWidth);
  const cardWidth = Math.min(contentWidth - 104, 300);
  const sidePadding = Math.max(0, (windowWidth - cardWidth) / 2);

  const rippleScale = ripple.interpolate({ inputRange: [0, 1], outputRange: [1, 1.85] });
  const rippleOpacity = ripple.interpolate({ inputRange: [0, 0.15, 1], outputRange: [0, 0.35, 0] });
  const pulseScale = pulse.interpolate({ inputRange: [0, 1], outputRange: [1, 1.07] });

  function handleCarouselScroll(event: NativeSyntheticEvent<NativeScrollEvent>) {
    const offsetX = event.nativeEvent.contentOffset.x;
    const index = Math.round(offsetX / (cardWidth + CARD_GAP));
    setSelectedIndex(Math.max(0, Math.min(matches.length - 1, index)));
  }

  const bigButtonIcon = recording
    ? 'stop'
    : mode === 'video'
      ? 'videocam'
      : mode === 'local'
        ? 'folder-open'
        : 'mic';

  const bottomReserve = hasTrack
    ? MINI_PLAYER_HEIGHT + insets.bottom + 28
    : insets.bottom + 12;
  const previewSong = chart?.songs?.[0];

  return (
    <View flex={1} backgroundColor={palette.background}>
      <LinearGradient colors={[palette.accentSoft, 'transparent']} style={styles.headerGlow} />

      <YStack flex={1} paddingTop={insets.top + 8}>
        <XStack
          alignSelf="center"
          width="100%"
          maxWidth={MaxContentWidth}
          alignItems="center"
          gap={12}
          paddingHorizontal={16}>
          <XStack
            width={38}
            height={38}
            borderRadius={19}
            alignItems="center"
            justifyContent="center"
            backgroundColor={palette.card}
            borderWidth={StyleSheet.hairlineWidth}
            borderColor={palette.border}
            transition="quickest"
            pressStyle={{ opacity: 0.6, scale: 0.94 }}
            onPress={() => router.back()}>
            <Ionicons name="chevron-back" size={20} color={palette.text} />
          </XStack>
          <Text flex={1} color={palette.text} fontSize={19} fontWeight="800" textAlign="center">
            听歌识曲
          </Text>
          <RNView style={{ width: 38 }} />
        </XStack>

        <XStack
          alignSelf="center"
          width="100%"
          maxWidth={MaxContentWidth}
          justifyContent="space-between"
          paddingHorizontal={24}
          marginTop={14}>
          {MODES.map((item) => {
            const active = item.key === mode;
            return (
              <YStack
                key={item.key}
                alignItems="center"
                gap={7}
                width={72}
                opacity={active ? 1 : busy ? 0.45 : 0.78}
                transition="quickest"
                pressStyle={{ opacity: 0.65, scale: 0.96 }}
                onPress={() => selectMode(item.key)}>
                <XStack
                  width={54}
                  height={54}
                  borderRadius={27}
                  alignItems="center"
                  justifyContent="center"
                  overflow="hidden"
                  borderWidth={active ? 2 : 0}
                  borderColor={active ? '#FFFFFF' : 'transparent'}>
                  <LinearGradient
                    colors={[palette.gradientStart, palette.gradientEnd]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 1 }}
                    style={StyleSheet.absoluteFill}
                  />
                  <Ionicons name={item.icon} size={25} color="#FFFFFF" />
                </XStack>
                <Text
                  color={active ? palette.text : palette.textSecondary}
                  fontSize={12.5}
                  fontWeight={active ? '800' : '600'}
                  numberOfLines={1}>
                  {item.label}
                </Text>
              </YStack>
            );
          })}
        </XStack>

        <ScrollView
          showsVerticalScrollIndicator={false}
          contentContainerStyle={{ flexGrow: 1, paddingBottom: bottomReserve }}>
          {status === 'success' && matches.length ? (
            <YStack flexGrow={1} justifyContent="center" gap={22} paddingTop={22}>
              <YStack alignItems="center" gap={4}>
                <Text color={palette.text} fontSize={16} fontWeight="700">
                  为你找到 {matches.length} 个结果
                </Text>
                <Text color={palette.textTertiary} fontSize={12.5}>
                  左右滑动查看其他匹配
                </Text>
              </YStack>

              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                snapToInterval={cardWidth + CARD_GAP}
                decelerationRate="fast"
                onMomentumScrollEnd={handleCarouselScroll}
                contentContainerStyle={{
                  paddingHorizontal: sidePadding,
                  gap: CARD_GAP,
                  alignItems: 'center',
                }}
                style={{ flexGrow: 0 }}>
                {matches.map((match, index) => (
                  <YStack
                    key={`${match.track.hash}-${index}`}
                    width={cardWidth}
                    borderRadius={26}
                    overflow="hidden"
                    backgroundColor={palette.card}
                    borderWidth={StyleSheet.hairlineWidth}
                    borderColor={palette.border}>
                    <RNView>
                      <Artwork uri={match.track.coverUrl} radius={0} />
                      {match.confidence > 0 ? (
                        <XStack
                          position="absolute"
                          top={10}
                          right={10}
                          paddingHorizontal={9}
                          paddingVertical={4}
                          borderRadius={999}
                          backgroundColor="rgba(0, 0, 0, 0.45)">
                          <Text color="#FFFFFF" fontSize={11} fontWeight="700">
                            匹配度 {Math.round(match.confidence * 100)}%
                          </Text>
                        </XStack>
                      ) : null}
                    </RNView>

                    <YStack paddingHorizontal={16} paddingVertical={14} gap={3} alignItems="center">
                      <Text
                        color={palette.text}
                        fontSize={16.5}
                        fontWeight="800"
                        numberOfLines={1}
                        textAlign="center">
                        {match.track.title}
                      </Text>
                      <Text color={palette.textSecondary} fontSize={13} numberOfLines={1}>
                        {match.track.artist}
                      </Text>
                      {match.track.album ? (
                        <Text color={palette.textTertiary} fontSize={12} numberOfLines={1}>
                          {match.track.album}
                        </Text>
                      ) : null}

                      <XStack marginTop={12} alignItems="center" gap={10} alignSelf="stretch">
                        <XStack
                          flex={1}
                          height={40}
                          borderRadius={20}
                          alignItems="center"
                          justifyContent="center"
                          gap={6}
                          backgroundColor={palette.accent}
                          transition="quickest"
                          pressStyle={{ opacity: 0.85, scale: 0.97 }}
                          onPress={() => void playerActions.playTrackNow(match.track)}>
                          <Ionicons name="play" size={14} color={palette.onAccent} />
                          <Text color={palette.onAccent} fontSize={13.5} fontWeight="700">
                            播放
                          </Text>
                        </XStack>
                        <XStack
                          width={40}
                          height={40}
                          borderRadius={20}
                          alignItems="center"
                          justifyContent="center"
                          backgroundColor={palette.cardAlt}
                          transition="quickest"
                          pressStyle={{ opacity: 0.7, scale: 0.94 }}
                          onPress={() => setActionTrack(match.track)}>
                          <Ionicons name="add" size={19} color={palette.text} />
                        </XStack>
                        <XStack
                          width={40}
                          height={40}
                          borderRadius={20}
                          alignItems="center"
                          justifyContent="center"
                          backgroundColor={palette.cardAlt}
                          transition="quickest"
                          pressStyle={{ opacity: 0.7, scale: 0.94 }}
                          onPress={() => searchMatch(match.track)}>
                          <Ionicons name="search" size={16} color={palette.text} />
                        </XStack>
                      </XStack>
                    </YStack>
                  </YStack>
                ))}
              </ScrollView>

              {matches.length > 1 ? (
                <XStack justifyContent="center" gap={7}>
                  {matches.map((match, index) => (
                    <View
                      key={`${match.track.hash}-dot-${index}`}
                      width={index === selectedIndex ? 16 : 6}
                      height={6}
                      borderRadius={3}
                      transition="quickest"
                      backgroundColor={index === selectedIndex ? palette.accent : palette.cardAlt}
                    />
                  ))}
                </XStack>
              ) : null}

              <XStack justifyContent="center" alignItems="center" gap={18}>
                <Text
                  color={palette.accent}
                  fontSize={13.5}
                  fontWeight="700"
                  pressStyle={{ opacity: 0.6 }}
                  onPress={reset}
                  suppressHighlighting>
                  重新识别
                </Text>
                {mode === 'live' ? (
                  <Text
                    color={palette.textSecondary}
                    fontSize={13.5}
                    fontWeight="600"
                    pressStyle={{ opacity: 0.6 }}
                    onPress={() => {
                      reset();
                      liveRunningRef.current = true;
                      void startRecording('live');
                    }}
                    suppressHighlighting>
                    继续识别
                  </Text>
                ) : null}
              </XStack>
            </YStack>
          ) : (
            <YStack flexGrow={1} alignItems="center" justifyContent="center" gap={28} paddingHorizontal={32}>
              <YStack alignItems="center" gap={7} paddingHorizontal={8}>
                <Text
                  color={status === 'failed' ? palette.danger : palette.textSecondary}
                  fontSize={14.5}
                  fontWeight="600"
                  textAlign="center"
                  lineHeight={21}>
                  {statusText}
                </Text>
                {status === 'recording' ? (
                  <Text color={palette.accent} fontSize={13} fontWeight="700">
                    {seconds}s
                  </Text>
                ) : null}
              </YStack>

              <RNView style={styles.buttonStage}>
                <Animated.View
                  pointerEvents="none"
                  style={[
                    styles.ripple,
                    {
                      backgroundColor: recording ? '#F0424B' : palette.accent,
                      opacity: rippleOpacity,
                      transform: [{ scale: rippleScale }],
                    },
                  ]}
                />
                <Animated.View style={{ transform: [{ scale: pulseScale }] }}>
                  <XStack
                    width={136}
                    height={136}
                    borderRadius={68}
                    overflow="hidden"
                    alignItems="center"
                    justifyContent="center"
                    opacity={busy && !recording ? 0.65 : 1}
                    transition="quickest"
                    pressStyle={{ scale: 0.96 }}
                    onPress={busy ? undefined : toggleRecording}>
                    <LinearGradient
                      colors={
                        recording
                          ? ['#FF7A59', '#F0424B']
                          : [palette.gradientStart, palette.gradientEnd]
                      }
                      start={{ x: 0, y: 0 }}
                      end={{ x: 1, y: 1 }}
                      style={StyleSheet.absoluteFill}
                    />
                    {busy && !recording ? (
                      <Spinner size="large" color="#FFFFFF" />
                    ) : (
                      <Ionicons name={bigButtonIcon} size={46} color="#FFFFFF" />
                    )}
                  </XStack>
                </Animated.View>
              </RNView>

              <YStack alignItems="center" gap={10} paddingHorizontal={12}>
                <Text color={palette.textTertiary} fontSize={12.5} textAlign="center" lineHeight={19}>
                  {hintText}
                </Text>
                {status === 'failed' ? (
                  <Text
                    color={palette.accent}
                    fontSize={14}
                    fontWeight="700"
                    pressStyle={{ opacity: 0.6 }}
                    onPress={toggleRecording}
                    suppressHighlighting>
                    重新识别
                  </Text>
                ) : null}
              </YStack>
            </YStack>
          )}

          <YStack paddingHorizontal={16} gap={10} marginTop={16}>
            <XStack
              alignItems="center"
              gap={10}
              paddingHorizontal={16}
              height={50}
              borderRadius={18}
              backgroundColor={palette.card}
              borderWidth={StyleSheet.hairlineWidth}
              borderColor={palette.border}>
              <Ionicons name="phone-portrait-outline" size={17} color={palette.textSecondary} />
              <Text flex={1} color={palette.textSecondary} fontSize={13}>
                开启悬浮窗，边刷视频边识曲
              </Text>
              <Switch
                value={overlayOn}
                onValueChange={(value) => void toggleOverlay(value)}
                trackColor={{ false: 'rgba(120, 124, 140, 0.45)', true: palette.accent }}
                thumbColor="#FFFFFF"
              />
            </XStack>

            <XStack
              alignItems="center"
              gap={8}
              paddingHorizontal={16}
              height={50}
              borderRadius={18}
              backgroundColor={palette.card}
              borderWidth={StyleSheet.hairlineWidth}
              borderColor={palette.border}
              transition="quickest"
              pressStyle={{ opacity: 0.7, scale: 0.99 }}
              onPress={openChart}>
              <Text color={palette.text} fontSize={13.5} fontWeight="800">
                听歌识曲榜
              </Text>
              <RNView style={{ width: 1, height: 12, backgroundColor: palette.border }} />
              <Text flex={1} color={palette.textSecondary} fontSize={13} numberOfLines={1}>
                {previewSong
                  ? `${previewSong.title} - ${previewSong.artist}`
                  : '看看大家最近都在听什么'}
              </Text>
              <Ionicons name="chevron-forward" size={16} color={palette.textTertiary} />
            </XStack>
          </YStack>
        </ScrollView>
      </YStack>

      <TrackActionsSheet
        open={Boolean(actionTrack)}
        onOpenChange={(open) => {
          if (!open) {
            setActionTrack(null);
          }
        }}
        track={actionTrack}
      />

      <Modal
        visible={chartOpen}
        transparent
        animationType="slide"
        onRequestClose={() => setChartOpen(false)}>
        <RNView style={styles.modalBackdrop}>
          <Pressable style={StyleSheet.absoluteFill} onPress={() => setChartOpen(false)} />
          <YStack
            height="72%"
            backgroundColor={palette.background}
            borderTopLeftRadius={26}
            borderTopRightRadius={26}
            overflow="hidden">
            <XStack alignItems="center" paddingHorizontal={18} paddingTop={16} paddingBottom={10} gap={10}>
              <YStack flex={1} gap={2}>
                <Text color={palette.text} fontSize={18} fontWeight="800">
                  {chart?.title ?? '听歌识曲榜'}
                </Text>
                <Text color={palette.textTertiary} fontSize={12}>
                  飙升榜热歌 · 大家最近都在识别和收听
                </Text>
              </YStack>
              <XStack
                width={34}
                height={34}
                borderRadius={17}
                alignItems="center"
                justifyContent="center"
                backgroundColor={palette.cardAlt}
                pressStyle={{ opacity: 0.65 }}
                onPress={() => setChartOpen(false)}>
                <Ionicons name="close" size={18} color={palette.text} />
              </XStack>
            </XStack>
            {chartLoading && !chart ? (
              <YStack flex={1} alignItems="center" justifyContent="center" gap={10}>
                <Spinner size="large" color={palette.accent} />
                <Text color={palette.textTertiary} fontSize={12.5}>
                  正在加载榜单…
                </Text>
              </YStack>
            ) : chart?.songs?.length ? (
              <ScrollView
                showsVerticalScrollIndicator={false}
                contentContainerStyle={{ paddingHorizontal: 8, paddingBottom: insets.bottom + 24 }}>
                {chart.songs.map((song, index) => (
                  <SongListItem
                    key={`${song.hash}-${index}`}
                    track={song}
                    rank={index + 1}
                    active={song.hash === track?.hash}
                    onPress={() => {
                      setChartOpen(false);
                      void playerActions.playTracks(chart.songs, index);
                    }}
                    onMore={() => setActionTrack(song)}
                  />
                ))}
              </ScrollView>
            ) : (
              <YStack flex={1} alignItems="center" justifyContent="center" gap={8}>
                <Ionicons name="cloud-offline-outline" size={30} color={palette.textTertiary} />
                <Text color={palette.textTertiary} fontSize={13}>
                  榜单暂时加载不出来
                </Text>
              </YStack>
            )}
          </YStack>
        </RNView>
      </Modal>

      {hasTrack ? (
        <RNView
          pointerEvents="box-none"
          style={[styles.miniDock, { bottom: Math.max(insets.bottom, 12) }]}>
          <RNView pointerEvents="box-none" style={styles.miniDockInner}>
            <MiniPlayer />
          </RNView>
        </RNView>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  headerGlow: {
    position: 'absolute',
    top: 0,
    left: 0,
    right: 0,
    height: 300,
  },
  buttonStage: {
    width: 220,
    height: 220,
    alignItems: 'center',
    justifyContent: 'center',
  },
  ripple: {
    position: 'absolute',
    width: 136,
    height: 136,
    borderRadius: 68,
  },
  miniDock: {
    position: 'absolute',
    left: 16,
    right: 16,
    alignItems: 'center',
  },
  miniDockInner: {
    width: '100%',
    maxWidth: 680,
  },
  modalBackdrop: {
    flex: 1,
    justifyContent: 'flex-end',
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
});
