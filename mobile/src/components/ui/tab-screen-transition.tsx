import React, { useEffect, useRef } from 'react';
import { AccessibilityInfo, Animated, Easing, StyleSheet, ViewProps } from 'react-native';
import { useIsFocused } from '@react-navigation/native';

let isReducedMotionGlobal = false;
AccessibilityInfo.isReduceMotionEnabled()
  .then((enabled) => {
    isReducedMotionGlobal = enabled;
  })
  .catch(() => {});

export function TabScreenTransition({ children, style, ...props }: ViewProps) {
  const isFocused = useIsFocused();
  const fadeAnim = useRef(new Animated.Value(0)).current;
  const translateYAnim = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (isFocused) {
      const initialY = isReducedMotionGlobal ? 0 : 8;
      fadeAnim.setValue(0);
      translateYAnim.setValue(initialY);

      const animation = Animated.parallel([
        Animated.timing(fadeAnim, {
          toValue: 1,
          duration: 200,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
        Animated.timing(translateYAnim, {
          toValue: 0,
          duration: 200,
          easing: Easing.out(Easing.quad),
          useNativeDriver: true,
        }),
      ]);

      animation.start();

      return () => {
        animation.stop();
      };
    }
  }, [isFocused, fadeAnim, translateYAnim]);

  return (
    <Animated.View
      {...props}
      style={[
        styles.container,
        style,
        {
          opacity: fadeAnim,
          transform: [{ translateY: translateYAnim }],
        },
      ]}
    >
      {children}
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
});
