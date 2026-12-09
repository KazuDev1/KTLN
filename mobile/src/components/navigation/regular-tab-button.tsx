import React,{ useState } from 'react';
import { Animated, Pressable, StyleSheet, View } from 'react-native';
import { AppText } from '@/components/ui/app-text';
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
  const [pressAnim] = useState(() => new Animated.Value(0));

  const handlePressIn = () => {
    Animated.timing(pressAnim, { toValue: 1, duration: 100, useNativeDriver: true }).start();
  };
  const handlePressOut = () => {
    Animated.timing(pressAnim, { toValue: 0, duration: 140, useNativeDriver: true }).start();
  };

  const pressScale = pressAnim.interpolate({ inputRange: [0, 1], outputRange: [1.0, 0.94] });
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
          <View style={styles.iconWrap}>
            {isFocused ? (
              <View
                style={[
                  styles.activeCircle,
                  {
                    backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : theme.primaryLight,
                  },
                ]}
              />
            ) : null}
            {icon({ color: iconColor, focused: isFocused, size: 22 })}
          </View>
          <AppText
            ellipsizeMode="tail"
            numberOfLines={1}
            style={[
              styles.tabLabel,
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
