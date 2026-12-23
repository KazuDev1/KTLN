import { useEffect, useState, type ReactNode } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { AppText } from '@/components/ui/app-text';
import { useResponsive } from '@/hooks/use-responsive';
import { useAppTheme } from '@/theme/theme-provider';

type Props = {
  isFocused: boolean;
  onPress: () => void;
  onLongPress: () => void;
  label: string;
  icon: (props: { color: string; focused: boolean; size: number }) => ReactNode;
};

export function RegularTabButton({ isFocused, onPress, onLongPress, label, icon }: Props) {
  const { theme } = useAppTheme();
  const { isCompact } = useResponsive();
  const reducedMotion = useReducedMotion();
  const color = isFocused ? theme.primary : theme.mutedForeground;

  const [anims] = useState(() => {
    const pressScale = new Animated.Value(1);
    const activeAnim = new Animated.Value(isFocused ? 1 : 0);
    return {
      pressScale,
      activeAnim,
      pillScaleX: activeAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [0.7, 1],
      }),
      iconScale: activeAnim.interpolate({
        inputRange: [0, 1],
        outputRange: [1, 1.08],
      }),
    };
  });

  useEffect(() => {
    const target = isFocused ? 1 : 0;
    if (reducedMotion) {
      anims.activeAnim.setValue(target);
      return;
    }
    const anim = Animated.spring(anims.activeAnim, {
      toValue: target,
      damping: 16,
      stiffness: 220,
      mass: 0.7,
      useNativeDriver: true,
    });
    anim.start();
    return () => anim.stop();
  }, [anims.activeAnim, isFocused, reducedMotion]);

  const handlePressIn = () => {
    if (reducedMotion) return;
    Animated.timing(anims.pressScale, {
      toValue: 0.88,
      duration: 90,
      useNativeDriver: true,
    }).start();
  };

  const handlePressOut = () => {
    if (reducedMotion) {
      anims.pressScale.setValue(1);
      return;
    }
    Animated.spring(anims.pressScale, {
      toValue: 1,
      damping: 14,
      stiffness: 260,
      useNativeDriver: true,
    }).start();
  };

  return (
    <Pressable
      accessibilityRole="tab"
      accessibilityState={{ selected: isFocused }}
      accessibilityLabel={label}
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={({ pressed }) => [styles.tab, pressed && { opacity: 0.8 }]}
    >
      <Animated.View style={[styles.inner, { transform: [{ scale: anims.pressScale }] }]}>
        <View style={styles.icon}>
          <Animated.View
            style={[
              styles.activePill,
              {
                backgroundColor: `${theme.primary}18`,
                opacity: anims.activeAnim,
                transform: [{ scaleX: anims.pillScaleX }],
              },
            ]}
          />
          <Animated.View style={{ transform: [{ scale: anims.iconScale }] }}>
            {icon({ color, focused: isFocused, size: isCompact ? 22 : 24 })}
          </Animated.View>
        </View>
        <AppText
          adjustsFontSizeToFit
          minimumFontScale={0.8}
          numberOfLines={1}
          style={[styles.label, { color, fontSize: isCompact ? 11.5 : 12.5, fontWeight: isFocused ? '700' : '500' }]}
        >
          {label}
        </AppText>
      </Animated.View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tab: { flex: 1, height: '100%' },
  inner: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 4, width: '100%' },
  icon: { height: 30, alignItems: 'center', justifyContent: 'center', position: 'relative', width: '100%' },
  activePill: { borderRadius: 15, height: 30, position: 'absolute', width: 48 },
  label: { lineHeight: 17, paddingHorizontal: 2, textAlign: 'center', width: '100%' },
});
