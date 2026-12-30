import { useCallback, useState } from 'react';
import type { NativeScrollEvent, NativeSyntheticEvent } from 'react-native';

/**
 * 限制下拉刷新的触发条件：只有本次拖动开始时列表就在顶部才允许刷新，
 * 避免从下面往上滚回顶部时误触刷新。
 */
export function usePullRefreshGate() {
  const [enabled, setEnabled] = useState(true);

  const onScrollBeginDrag = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    setEnabled(event.nativeEvent.contentOffset.y <= 1);
  }, []);

  const onScrollEnd = useCallback((event: NativeSyntheticEvent<NativeScrollEvent>) => {
    setEnabled(event.nativeEvent.contentOffset.y <= 1);
  }, []);

  return {
    enabled,
    scrollProps: {
      onScrollBeginDrag,
      onScrollEndDrag: onScrollEnd,
      onMomentumScrollEnd: onScrollEnd,
    },
  };
}
