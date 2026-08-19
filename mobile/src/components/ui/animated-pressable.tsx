import { ReactNode } from 'react';
import { Pressable, PressableProps, StyleProp, ViewStyle } from 'react-native';
import Animated, { Easing, useAnimatedStyle, useSharedValue, withTiming } from 'react-native-reanimated';

type AnimatedPressableProps = Omit<PressableProps, 'children' | 'style'> & {
  children: ReactNode;
  style?: StyleProp<ViewStyle>;
  containerStyle?: StyleProp<ViewStyle>;
  pressedOpacity?: number;
  scaleTo?: number;
};

/** Keeps press feedback on the UI thread when JavaScript is busy. */
export function AnimatedPressable({
  children,
  disabled,
  onPressIn,
  onPressOut,
  pressedOpacity = 0.82,
  scaleTo = 0.985,
  style,
  containerStyle,
  ...props
}: AnimatedPressableProps) {
  const pressed = useSharedValue(0);
  const animatedStyle = useAnimatedStyle(() => ({
    opacity: 1 - (1 - pressedOpacity) * pressed.value,
    transform: [{ scale: 1 - (1 - scaleTo) * pressed.value }],
  }));

  return (
    <Animated.View style={[{ width: '100%' }, containerStyle, animatedStyle]}>
      <Pressable
        {...props}
        disabled={disabled}
        onPressIn={(event) => {
          if (!disabled) {
            pressed.value = withTiming(1, { duration: 100, easing: Easing.out(Easing.quad) });
          }
          onPressIn?.(event);
        }}
        onPressOut={(event) => {
          pressed.value = withTiming(0, { duration: 160, easing: Easing.out(Easing.cubic) });
          onPressOut?.(event);
        }}
        style={style}>
        {children}
      </Pressable>
    </Animated.View>
  );
}
