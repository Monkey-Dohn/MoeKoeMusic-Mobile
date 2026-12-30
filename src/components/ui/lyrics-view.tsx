import { LinearGradient } from 'expo-linear-gradient';
import { memo, useCallback, useEffect, useRef, useState, type ComponentProps } from 'react';
import { ScrollView, View, type LayoutChangeEvent } from 'react-native';
import { Spinner, Text, YStack } from 'tamagui';

import { findActiveLyricIndex } from '@/features/player/lyrics';
import { usePlayerProgressSelector } from '@/features/player/store';
import type { LyricLine, LyricsStatus } from '@/features/player/types';
import { usePalette } from '@/hooks/use-palette';

type LyricsViewProps = {
  lines: LyricLine[];
  status: LyricsStatus;
  onSeekLine?: (line: LyricLine) => void;
  onRetry?: () => void;
  activeColor?: ComponentProps<typeof Text>['color'];
  inactiveColor?: ComponentProps<typeof Text>['color'];
  topFadeColor?: string;
  showTranslation?: boolean;
};

const RESUME_AUTO_SCROLL_MS = 3500;

function hexWithAlpha(hex: string, alpha: number): string {
  const normalized = hex.replace('#', '');
  if (normalized.length !== 6) {
    return hex;
  }
  const r = parseInt(normalized.slice(0, 2), 16);
  const g = parseInt(normalized.slice(2, 4), 16);
  const b = parseInt(normalized.slice(4, 6), 16);
  return `rgba(${r}, ${g}, ${b}, ${alpha})`;
}

type LyricRowProps = {
  line: LyricLine;
  index: number;
  active: boolean;
  activeColor: ComponentProps<typeof Text>['color'];
  inactiveColor: ComponentProps<typeof Text>['color'];
  onLayoutLine: (index: number, offset: number) => void;
  onSeekLine?: (line: LyricLine) => void;
  showTranslation: boolean;
};

const LyricRow = memo(function LyricRow({
  line,
  index,
  active,
  activeColor,
  inactiveColor,
  onLayoutLine,
  onSeekLine,
  showTranslation,
}: LyricRowProps) {
  // 优先显示中文翻译；没有翻译时退回音译/罗马音。
  const secondary = showTranslation ? line.translation || line.transliteration : '';

  return (
    <YStack
      onLayout={(event) => onLayoutLine(index, event.nativeEvent.layout.y)}
      onPress={onSeekLine ? () => onSeekLine(line) : undefined}
      alignItems="center"
      paddingVertical={11}
      transform={[{ scale: active ? 1.06 : 1 }]}
      transition="quick">
      <Text
        suppressHighlighting
        textAlign="center"
        color={active ? activeColor : inactiveColor}
        opacity={active ? 1 : 0.58}
        fontSize={16}
        lineHeight={25}
        fontWeight={active ? '700' : '500'}>
        {line.text}
      </Text>
      {secondary ? (
        <Text
          suppressHighlighting
          textAlign="center"
          marginTop={4}
          color={active ? activeColor : inactiveColor}
          opacity={active ? 0.85 : 0.5}
          fontSize={12.5}
          lineHeight={18}
          fontWeight="500">
          {secondary}
        </Text>
      ) : null}
    </YStack>
  );
});

export function LyricsView({
  lines,
  status,
  onSeekLine,
  onRetry,
  activeColor,
  inactiveColor,
  topFadeColor,
  showTranslation = true,
}: LyricsViewProps) {
  const palette = usePalette();
  const resolvedActiveColor = activeColor ?? palette.accent;
  const resolvedInactiveColor = inactiveColor ?? palette.textSecondary;
  const scrollRef = useRef<ScrollView>(null);
  const lineOffsets = useRef<number[]>([]);
  const userScrollUntil = useRef(0);
  const [viewportHeight, setViewportHeight] = useState(0);
  const activeIndex = usePlayerProgressSelector(({ positionMs }) =>
    findActiveLyricIndex(lines, positionMs + 240)
  );
  const activeIndexRef = useRef(activeIndex);
  activeIndexRef.current = activeIndex;

  const scrollToActive = useCallback(
    (animated: boolean) => {
      const index = activeIndexRef.current;
      if (index < 0 || !viewportHeight) {
        return;
      }

      const offset = lineOffsets.current[index];
      if (typeof offset !== 'number') {
        return;
      }

      scrollRef.current?.scrollTo({
        y: Math.max(0, offset - viewportHeight * 0.42),
        animated,
      });
    },
    [viewportHeight]
  );

  const handleLayoutLine = useCallback(
    (index: number, offset: number) => {
      const isFirstMeasure = lineOffsets.current[index] === undefined;
      lineOffsets.current[index] = offset;
      // 进入歌词页时当前行可能已经在中段，首次量到当前行位置后立即对齐。
      if (isFirstMeasure && index === activeIndexRef.current) {
        requestAnimationFrame(() => scrollToActive(false));
      }
    },
    [scrollToActive]
  );

  useEffect(() => {
    lineOffsets.current = [];
  }, [lines]);

  useEffect(() => {
    if (activeIndex < 0 || !viewportHeight || Date.now() < userScrollUntil.current) {
      return;
    }

    scrollToActive(true);
  }, [activeIndex, viewportHeight, scrollToActive]);

  if (status === 'loading' || status === 'idle') {
    return (
      <YStack flex={1} alignItems="center" justifyContent="center" gap={12}>
        <Spinner size="large" color={palette.accent} />
        <Text color={palette.textTertiary} fontSize={13}>
          歌词加载中
        </Text>
      </YStack>
    );
  }

  if (status === 'error') {
    return (
      <YStack
        flex={1}
        alignItems="center"
        justifyContent="center"
        gap={6}
        pressStyle={{ opacity: 0.65 }}
        onPress={onRetry}>
        <Text color={palette.textSecondary} fontSize={16} fontWeight="600">
          歌词加载失败
        </Text>
        <Text color={palette.textTertiary} fontSize={12.5}>
          点击重试
        </Text>
      </YStack>
    );
  }

  if (!lines.length) {
    return (
      <YStack flex={1} alignItems="center" justifyContent="center" gap={6}>
        <Text color={palette.textSecondary} fontSize={16} fontWeight="600">
          暂无歌词
        </Text>
        <Text color={palette.textTertiary} fontSize={12.5}>
          暂未找到匹配歌词
        </Text>
      </YStack>
    );
  }

  return (
    <View style={{ flex: 1 }}>
      <ScrollView
        ref={scrollRef}
        style={{ flex: 1 }}
        showsVerticalScrollIndicator={false}
        onLayout={(event: LayoutChangeEvent) => setViewportHeight(event.nativeEvent.layout.height)}
        onScrollBeginDrag={() => {
          userScrollUntil.current = Date.now() + RESUME_AUTO_SCROLL_MS;
        }}
        contentContainerStyle={{
          paddingVertical: viewportHeight ? viewportHeight * 0.42 : 200,
          paddingHorizontal: 28,
        }}>
        {lines.map((line, index) => (
          <LyricRow
            key={`${line.timeMs}-${index}`}
            line={line}
            index={index}
            active={index === activeIndex}
            activeColor={resolvedActiveColor}
            inactiveColor={resolvedInactiveColor}
            showTranslation={showTranslation}
            onLayoutLine={handleLayoutLine}
            onSeekLine={onSeekLine}
          />
        ))}
      </ScrollView>
      {/* 顶部轻微渐隐，避免歌词直接撞到顶栏；不再用 MaskedView，修复安卓上歌词被裁掉/不显示的问题 */}
      <LinearGradient
        pointerEvents="none"
        colors={[hexWithAlpha(topFadeColor ?? palette.playerTop, 0.95), hexWithAlpha(topFadeColor ?? palette.playerTop, 0)]}
        style={{ position: 'absolute', left: 0, right: 0, top: 0, height: 44 }}
      />
    </View>
  );
}