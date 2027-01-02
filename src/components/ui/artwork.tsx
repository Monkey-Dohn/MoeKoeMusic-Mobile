import { Ionicons } from '@expo/vector-icons';
import { Image } from 'expo-image';
import { LinearGradient } from 'expo-linear-gradient';
import { useEffect, useState } from 'react';
import { StyleSheet, View } from 'react-native';

import { usePalette } from '@/hooks/use-palette';

type ArtworkProps = {
  uri: string | null | undefined;
  /** 固定边长；不传则铺满父容器（正方形）。 */
  size?: number;
  radius?: number;
  circle?: boolean;
};

export function Artwork({ uri, size, radius = 14, circle = false }: ArtworkProps) {
  const palette = usePalette();
  const [layers, setLayers] = useState<string[]>(() => (uri ? [uri] : []));
  const [failedUri, setFailedUri] = useState<string | null>(null);
  const frameStyle = size
    ? { width: size, height: size, borderRadius: circle ? size / 2 : radius }
    : { width: '100%' as const, aspectRatio: 1, borderRadius: radius };

  useEffect(() => {
    if (!uri) {
      setLayers([]);
      setFailedUri(null);
      return;
    }
    if (uri === failedUri) {
      return;
    }
    if (failedUri) {
      setFailedUri(null);
    }
    // 保留上一张封面垫在下面，新封面加载完成后再铺上去；
    // 这样切歌瞬间不会出现空框，也不会闪一下再出现。
    setLayers((current) => {
      if (current[current.length - 1] === uri) {
        return current;
      }
      const previous = current[current.length - 1];
      return previous ? [previous, uri] : [uri];
    });
  }, [uri, failedUri]);

  const iconSize = size ? Math.max(16, Math.round(size * 0.38)) : 34;
  const failed = Boolean(uri && failedUri === uri);
  const placeholder = (
    <LinearGradient
      colors={[palette.placeholderStart, palette.placeholderEnd]}
      start={{ x: 0, y: 0 }}
      end={{ x: 1, y: 1 }}
      style={[StyleSheet.absoluteFill, styles.placeholder]}>
      <Ionicons name="musical-notes" size={iconSize} color={palette.textTertiary} />
    </LinearGradient>
  );

  // 没有封面或封面加载失败时，始终保留音符占位图标，避免出现空白方框/空白圆形。
  if (!uri || failed) {
    return <View style={[styles.frame, frameStyle]}>{placeholder}</View>;
  }

  return (
    <View style={[styles.frame, frameStyle, { backgroundColor: palette.cardAlt }]}>
      {placeholder}
      {layers.map((layerUri) => (
        <Image
          key={layerUri}
          source={{ uri: layerUri }}
          style={StyleSheet.absoluteFill}
          contentFit="cover"
          transition={layerUri === uri ? 200 : 0}
          onLoad={() => {
            // 新图已真正显示出来，再把垫在下面的旧图移除，避免旧图在上层闪回。
            setLayers((current) =>
              current.length > 1 && current[current.length - 1] === layerUri
                ? [layerUri]
                : current
            );
          }}
          onError={() => {
            setFailedUri(layerUri);
            setLayers((current) =>
              current.length > 1 && current[current.length - 1] === layerUri
                ? current.slice(0, -1)
                : current
            );
          }}
        />
      ))}
    </View>
  );
}

const styles = StyleSheet.create({
  frame: {
    overflow: 'hidden',
  },
  placeholder: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
  },
});
