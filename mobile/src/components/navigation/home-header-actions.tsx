import { Href, useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import Svg, { Path } from 'react-native-svg';

import { useAppTheme } from '@/theme/theme-provider';

function NotificationsOutlineIcon({ color }: { color: string }) {
  return (
    <Svg height={22} viewBox="0 0 512 512" width={22}>
      <Path
        d="M427.68 351.43C402 320 383.87 304 383.87 217.35 383.87 138 343.35 109.73 310 96c-4.43-1.82-8.6-6-9.95-10.55C294.2 65.54 277.8 48 256 48s-38.21 17.55-44 37.47c-1.35 4.6-5.52 8.71-9.95 10.53-33.39 13.75-73.87 41.92-73.87 121.35C128.13 304 110 320 84.32 351.43 73.68 364.45 83 384 101.61 384h308.88c18.51 0 27.77-19.61 17.19-32.57z"
        fill="none"
        stroke={color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={32}
      />
      <Path
        d="M320 384v16a64 64 0 01-128 0v-16"
        fill="none"
        stroke={color}
        strokeLinecap="round"
        strokeLinejoin="round"
        strokeWidth={32}
      />
    </Svg>
  );
}

function PersonCircleOutlineIcon({ color }: { color: string }) {
  return (
    <Svg height={22} viewBox="0 0 512 512" width={22}>
      <Path
        d="M258.9 48C141.92 46.42 46.42 141.92 48 258.9c1.56 112.19 92.91 203.54 205.1 205.1 117 1.6 212.48-93.9 210.88-210.88C462.44 140.91 371.09 49.56 258.9 48zm126.42 327.25a4 4 0 01-6.14-.32 124.27 124.27 0 00-32.35-29.59C321.37 329 289.11 320 256 320s-65.37 9-90.83 25.34a124.24 124.24 0 00-32.35 29.58 4 4 0 01-6.14.32A175.32 175.32 0 0180 259c-1.63-97.31 78.22-178.76 175.57-179S432 158.81 432 256a175.32 175.32 0 01-46.68 119.25z"
        fill={color}
      />
      <Path
        d="M256 144c-19.72 0-37.55 7.39-50.22 20.82s-19 32-17.57 51.93C191.11 256 221.52 288 256 288s64.83-32 67.79-71.24c1.48-19.74-4.8-38.14-17.68-51.82C293.39 151.44 275.59 144 256 144z"
        fill={color}
      />
    </Svg>
  );
}

export function HomeHeaderActions({
  hasUnreadNotifications,
}: {
  hasUnreadNotifications: boolean;
}) {
  const router = useRouter();
  const { theme, isDark } = useAppTheme();
  const reducedMotion = useReducedMotion();

  const [anims] = useState(() => {
    const bellRotation = new Animated.Value(0);
    const bellRipple = new Animated.Value(0);
    return {
      bellRotation,
      bellRipple,
      bellSpin: bellRotation.interpolate({
        inputRange: [-1, 0, 1],
        outputRange: ['-15deg', '0deg', '15deg'],
      }),
      rippleScale: bellRipple.interpolate({
        inputRange: [0, 1],
        outputRange: [0.65, 1.9],
      }),
      rippleOpacity: bellRipple.interpolate({
        inputRange: [0, 1],
        outputRange: [0.4, 0],
      }),
    };
  });

  useEffect(() => {
    if (reducedMotion) {
      anims.bellRotation.setValue(0);
      anims.bellRipple.setValue(0);
      return;
    }

    let isMounted = true;
    let timer: ReturnType<typeof setTimeout> | undefined;

    const shakeBell = () => {
      if (!isMounted) return;
      anims.bellRipple.setValue(0);
      Animated.timing(anims.bellRipple, {
        toValue: 1,
        duration: 900,
        useNativeDriver: true,
      }).start();

      Animated.sequence([
        Animated.timing(anims.bellRotation, { toValue: -1, duration: 85, useNativeDriver: true }),
        Animated.timing(anims.bellRotation, { toValue: 1, duration: 100, useNativeDriver: true }),
        Animated.timing(anims.bellRotation, { toValue: -0.65, duration: 85, useNativeDriver: true }),
        Animated.timing(anims.bellRotation, { toValue: 0.55, duration: 75, useNativeDriver: true }),
        Animated.timing(anims.bellRotation, { toValue: -0.25, duration: 65, useNativeDriver: true }),
        Animated.timing(anims.bellRotation, { toValue: 0, duration: 60, useNativeDriver: true }),
      ]).start(() => {
        if (isMounted) {
          timer = setTimeout(shakeBell, 3800);
        }
      });
    };

    timer = setTimeout(shakeBell, 1200);

    return () => {
      isMounted = false;
      if (timer) clearTimeout(timer);
      anims.bellRotation.stopAnimation();
      anims.bellRipple.stopAnimation();
    };
  }, [anims.bellRipple, anims.bellRotation, reducedMotion]);

  return (
    <View style={styles.actions}>
      <Pressable
        accessibilityLabel="Thông báo"
        accessibilityRole="button"
        hitSlop={8}
        onPress={() => router.push('/(app)/notifications' as Href)}
        style={({ pressed }) => [
          styles.iconButton,
          { opacity: pressed ? 0.65 : 1 },
        ]}
      >
        <Animated.View
          pointerEvents="none"
          style={[
            styles.rippleWrap,
            {
              opacity: anims.rippleOpacity,
              transform: [{ scale: anims.rippleScale }],
            },
          ]}
        >
          <View style={[styles.rippleCircle, { borderColor: isDark ? '#60A5FA' : '#3B82F6' }]} />
        </Animated.View>

        <Animated.View style={{ transform: [{ rotate: anims.bellSpin }] }}>
          <NotificationsOutlineIcon color={theme.foreground} />
        </Animated.View>

        {hasUnreadNotifications ? (
          <View
            style={[
              styles.unreadDot,
              {
                backgroundColor: isDark ? '#EF4444' : '#DC2626',
                borderColor: theme.background,
              },
            ]}
          />
        ) : null}
      </Pressable>

      <Pressable
        accessibilityLabel="Tài khoản"
        accessibilityRole="button"
        hitSlop={8}
        onPress={() => router.push('/(app)/(tabs)/profile' as Href)}
        style={({ pressed }) => [
          styles.iconButton,
          { opacity: pressed ? 0.65 : 1 },
        ]}
      >
        <PersonCircleOutlineIcon color={theme.foreground} />
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  actions: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
  },
  iconButton: {
    alignItems: 'center',
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    position: 'relative',
    width: 36,
  },
  rippleWrap: {
    alignItems: 'center',
    height: 36,
    justifyContent: 'center',
    position: 'absolute',
    width: 36,
  },
  rippleCircle: {
    borderRadius: 13,
    borderWidth: 1.5,
    height: 26,
    width: 26,
  },
  unreadDot: {
    borderRadius: 4,
    borderWidth: 1.5,
    height: 8,
    position: 'absolute',
    right: 3,
    top: 3,
    width: 8,
  },
});
