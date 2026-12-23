import { useEffect, useState } from 'react';
import { Animated, Easing, type DimensionValue, type StyleProp, type ViewStyle } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';

import { useAppTheme } from '@/theme/theme-provider';

export interface SkeletonProps {
  width?: DimensionValue;
  height?: DimensionValue;
  borderRadius?: number;
  style?: StyleProp<ViewStyle>;
}

export function Skeleton({
  width,
  height,
  borderRadius = 6,
  style,
}: SkeletonProps) {
  const { isDark, theme } = useAppTheme();
  const reducedMotion = useReducedMotion();
  const [pulseAnim] = useState(() => new Animated.Value(0.45));

  useEffect(() => {
    if (reducedMotion) return;

    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, {
          toValue: 0.85,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulseAnim, {
          toValue: 0.45,
          duration: 750,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ]),
    );

    animation.start();
    return () => animation.stop();
  }, [pulseAnim, reducedMotion]);

  const backgroundColor = isDark ? theme.surfaceSecondary : theme.border;

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no"
      style={[
        {
          backgroundColor,
          borderRadius,
          height,
          opacity: reducedMotion ? 0.6 : pulseAnim,
          width,
        },
        style,
      ]}
    />
  );
}

export default Skeleton;
