import React, { useEffect, useRef, useState } from 'react';
import { Animated, Easing, Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui/app-text';
import { useResponsive } from '@/hooks/use-responsive';
import { useAppTheme } from '@/theme/theme-provider';

export function RegularTabButton({
  isFocused,
  onPress,
  onLongPress,
  label,
  icon,
}: {
  isFocused: boolean;
  onPress: () => void;
  onLongPress?: () => void;
  label: string;
  icon: (props: { color: string; focused: boolean; size: number }) => React.ReactNode;
}) {
  const { isDark, theme } = useAppTheme();
  const { isCompact, isShortHeight } = useResponsive();
  const [pressAnim] = useState(() => new Animated.Value(0));
  const [activeAnim] = useState(() => new Animated.Value(isFocused ? 1 : 0));
  const [bounceAnim] = useState(() => new Animated.Value(1));
  const prevFocusedRef = useRef(isFocused);

  useEffect(() => {
    Animated.timing(activeAnim, {
      toValue: isFocused ? 1 : 0,
      duration: 200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: true,
    }).start();

    if (!prevFocusedRef.current && isFocused) {
      bounceAnim.setValue(0);
      Animated.timing(bounceAnim, {
        toValue: 1,
        duration: 360,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }).start();
    }

    prevFocusedRef.current = isFocused;
  }, [activeAnim, bounceAnim, isFocused]);

  const handlePressIn = () => {
    Animated.timing(pressAnim, { toValue: 1, duration: 100, useNativeDriver: true }).start();
  };
  const handlePressOut = () => {
    Animated.timing(pressAnim, { toValue: 0, duration: 140, useNativeDriver: true }).start();
  };

  const pressScale = pressAnim.interpolate({ inputRange: [0, 1], outputRange: [1.0, 0.94] });
  const bounceScale = bounceAnim.interpolate({
    inputRange: [0, 0.45, 0.78, 1],
    outputRange: [0.92, 1.13, 0.98, 1],
  });
  const bounceTranslateY = bounceAnim.interpolate({
    inputRange: [0, 0.45, 0.78, 1],
    outputRange: [0, -2.5, 0.5, 0],
  });
  const iconColor = isFocused ? theme.primary : theme.mutedForeground;

  return (
    <Pressable
      onPress={onPress}
      onLongPress={onLongPress}
      onPressIn={handlePressIn}
      onPressOut={handlePressOut}
      style={styles.tabPressable}
      android_ripple={null}
    >
      <View style={styles.tabInner}>
        <Animated.View
          style={[
            styles.childrenWrap,
            { transform: [{ scale: pressScale }] },
          ]}
        >
          <View style={[styles.iconWrap, isShortHeight && { height: 26 }]}>
            <Animated.View
              pointerEvents="none"
              style={[
                styles.activeCircle,
                {
                  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : theme.primaryLight,
                  opacity: activeAnim,
                },
              ]}
            />
            <Animated.View
              style={{
                transform: [{ scale: bounceScale }, { translateY: bounceTranslateY }],
              }}
            >
              {icon({ color: iconColor, focused: isFocused, size: isCompact || isShortHeight ? 20 : 22 })}
            </Animated.View>
          </View>
          <AppText
            adjustsFontSizeToFit
            ellipsizeMode="tail"
            minimumFontScale={0.85}
            numberOfLines={1}
            style={[
              styles.tabLabel,
              isCompact && { fontSize: 10, lineHeight: 14, paddingHorizontal: 1 },
              { color: isFocused ? theme.primary : theme.mutedForeground },
              isFocused && { fontWeight: '700' },
            ]}
          >
            {label}
          </AppText>
        </Animated.View>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  tabPressable: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: '100%',
  },
  tabInner: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    width: '100%',
    flex: 1,
  },
  childrenWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 0,
    width: '100%',
  },
  iconWrap: {
    width: 34,
    height: 30,
    alignItems: 'center',
    justifyContent: 'center',
  },
  activeCircle: {
    position: 'absolute',
    width: 34,
    height: 34,
    borderRadius: 17,
  },
  tabLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    lineHeight: 16,
    paddingHorizontal: 2,
    textAlign: 'center',
    width: '100%',
  },
});
