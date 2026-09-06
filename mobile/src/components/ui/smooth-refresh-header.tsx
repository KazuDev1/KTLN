import React, { useEffect, useMemo } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  View,
} from 'react-native';
import { Loader } from 'lucide-react-native';

import { useTheme } from '@/hooks/use-theme';

export interface IosSpokesSpinnerProps {
  color?: string;
  size?: number;
  duration?: number;
}

/**
 * Component spinner cánh hoa dạng bánh xe 8 cánh chuẩn phong cách iOS.
 * Mặc định xoay êm dịu, từ từ (1000ms/vòng).
 */
export function IosSpokesSpinner({
  color,
  size = 28,
  duration = 1000,
}: IosSpokesSpinnerProps) {
  const theme = useTheme();
  const spinnerColor = color || theme.primary;
  const rotateAnim = useMemo(() => new Animated.Value(0), []);

  useEffect(() => {
    const animation = Animated.loop(
      Animated.timing(rotateAnim, {
        toValue: 1,
        duration,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );
    animation.start();
    return () => animation.stop();
  }, [duration, rotateAnim]);

  const spin = rotateAnim.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <View style={{ width: size, height: size, alignItems: 'center', justifyContent: 'center' }}>
      <Animated.View
        style={{
          width: size,
          height: size,
          alignItems: 'center',
          justifyContent: 'center',
          transform: [{ rotate: spin }],
        }}
      >
        <Loader color={spinnerColor} size={size} strokeWidth={2.8} />
      </Animated.View>
    </View>
  );
}

export interface SmoothRefreshHeaderProps {
  refreshing: boolean;
  color?: string;
  size?: number;
  height?: number;
}

/**
 * Header loading kéo thả (Pull-to-refresh) mượt mà cho ScrollView/FlatList.
 * Tự động mở rộng êm ái khi refreshing=true và thu gọn về 0px khi refreshing=false,
 * hoàn toàn không gây khựng giật hay đẩy layout đột ngột.
 */
export function SmoothRefreshHeader({
  refreshing,
  color,
  size = 28,
  height = 52,
}: SmoothRefreshHeaderProps) {
  const theme = useTheme();
  const spinnerColor = color || theme.primary;

  const heightAnim = useMemo(() => new Animated.Value(0), []);
  const opacityAnim = useMemo(() => new Animated.Value(0), []);

  useEffect(() => {
    if (refreshing) {
      Animated.parallel([
        Animated.timing(heightAnim, {
          toValue: height,
          duration: 200,
          easing: Easing.out(Easing.cubic),
          useNativeDriver: false,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 180,
          easing: Easing.out(Easing.quad),
          useNativeDriver: false,
        }),
      ]).start();
    } else {
      Animated.parallel([
        Animated.timing(heightAnim, {
          toValue: 0,
          duration: 220,
          easing: Easing.inOut(Easing.cubic),
          useNativeDriver: false,
        }),
        Animated.timing(opacityAnim, {
          toValue: 0,
          duration: 160,
          easing: Easing.inOut(Easing.quad),
          useNativeDriver: false,
        }),
      ]).start();
    }
  }, [refreshing, height, heightAnim, opacityAnim]);

  return (
    <Animated.View
      style={[
        styles.outer,
        {
          height: heightAnim,
          opacity: opacityAnim,
        },
      ]}
    >
      <View style={[styles.inner, { height }]}>
        <IosSpokesSpinner color={spinnerColor} size={size} />
      </View>
    </Animated.View>
  );
}

/**
 * Các thuộc tính ScrollView chuẩn để tối ưu độ nhạy và quán tính lướt 60-120fps trên màn hình điện thoại
 */
export const SMOOTH_SCROLL_PROPS = {
  scrollEventThrottle: 16,
  decelerationRate: 'normal' as const,
  bounces: true,
  alwaysBounceVertical: true,
  showsVerticalScrollIndicator: false,
  keyboardShouldPersistTaps: 'handled' as const,
  keyboardDismissMode: 'on-drag' as const,
  canCancelContentTouches: true,
};

const styles = StyleSheet.create({
  outer: {
    width: '100%',
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center',
  },
  inner: {
    width: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
});
