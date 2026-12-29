import { Ionicons, MaterialCommunityIcons } from '@expo/vector-icons';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { Sheet, Text, XStack, YStack } from 'tamagui';

import { showToast } from '@/components/ui/toast';
import { SOUND_EFFECT_PRESETS } from '@/constants/soundEffects';
import { playerActions } from '@/features/player/store';
import { useSoundEffectId } from '@/features/settings/store';
import { usePalette } from '@/hooks/use-palette';

type SoundEffectSheetProps = {
  open: boolean;
  onOpenChange: (open: boolean) => void;
};

export function SoundEffectSheet({ open, onOpenChange }: SoundEffectSheetProps) {
  const palette = usePalette();
  const insets = useSafeAreaInsets();
  const selected = useSoundEffectId();
  const bottomPadding = Math.max(insets.bottom, 16) + 10;

  return (
    <Sheet
      modal={false}
      open={open}
      onOpenChange={onOpenChange}
      snapPointsMode="fit"
      dismissOnSnapToBottom
      transition="medium"
      zIndex={100000}>
      <Sheet.Overlay
        transition="quick"
        backgroundColor="rgba(8, 8, 14, 0.42)"
        enterStyle={{ opacity: 0 }}
        exitStyle={{ opacity: 0 }}
      />
      <Sheet.Handle backgroundColor={palette.cardAlt} width={40} alignSelf="center" />
      <Sheet.Frame
        backgroundColor={palette.card}
        borderTopLeftRadius={26}
        borderTopRightRadius={26}
        paddingTop="$3"
        paddingBottom={bottomPadding}>
        <YStack paddingHorizontal="$4" paddingBottom="$3" gap={2}>
          <Text color={palette.text} fontSize={17} fontWeight="700">
            音效
          </Text>
          <Text color={palette.textTertiary} fontSize={12}>
            均衡器 · 低音增强 · 环绕声，实时作用于当前播放
          </Text>
        </YStack>

        <YStack paddingHorizontal="$3" gap={4}>
          {SOUND_EFFECT_PRESETS.map((preset) => {
            const active = preset.id === selected;
            return (
              <XStack
                key={preset.id}
                alignItems="center"
                gap={12}
                paddingHorizontal={12}
                paddingVertical={11}
                borderRadius={16}
                backgroundColor={active ? palette.accentSoft : 'transparent'}
                pressStyle={{ opacity: 0.7, scale: 0.99 }}
                onPress={() => {
                  playerActions.setSoundEffect(preset.id);
                  showToast(`已切换音效：${preset.name}`);
                  onOpenChange(false);
                }}>
                <YStack
                  width={40}
                  height={40}
                  borderRadius={20}
                  alignItems="center"
                  justifyContent="center"
                  backgroundColor={active ? palette.accent : palette.cardAlt}>
                  <MaterialCommunityIcons
                    name={preset.icon as never}
                    size={21}
                    color={active ? palette.onAccent : palette.textSecondary}
                  />
                </YStack>
                <YStack flex={1} gap={1}>
                  <Text
                    color={active ? palette.accent : palette.text}
                    fontSize={15}
                    fontWeight="600">
                    {preset.name}
                  </Text>
                  <Text color={palette.textTertiary} fontSize={12}>
                    {preset.description}
                  </Text>
                </YStack>
                <Ionicons
                  name={active ? 'checkmark-circle' : 'ellipse-outline'}
                  size={22}
                  color={active ? palette.accent : palette.textTertiary}
                />
              </XStack>
            );
          })}
        </YStack>
      </Sheet.Frame>
    </Sheet>
  );
}