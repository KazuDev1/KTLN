import React from 'react';
import {
  LayoutChangeEvent,
  Pressable,
  StyleProp,
  StyleSheet,
  View,
  ViewStyle,
} from 'react-native';
import { ArrowLeft } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { BlurView } from 'expo-blur';
import { LinearGradient } from 'expo-linear-gradient';

import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';

export interface AppHeaderProps {
  /** Title or screen name */
  title?: string;
  /** Subtitle or secondary description */
  subtitle?: string;
  /** Callback when back button is pressed. If undefined, no back button is rendered */
  onBack?: () => void;
  /** Optional icon component to display on the right */
  rightIcon?: any;
  /** Optional icon color to display on the right */
  rightIconColor?: string;
  /** Optional icon size to display on the right */
  rightIconSize?: number;
  /** Callback when right icon is pressed */
  onRightPress?: () => void;
  /** Optional custom right-hand action node */
  rightAction?: React.ReactNode;
  /** Whether the header should be positioned absolutely at the top (default: false) */
  isAbsolute?: boolean;
  /** Optional onLayout event callback (e.g. to measure header height) */
  onLayout?: (event: LayoutChangeEvent) => void;
  /** Custom style overrides */
  style?: StyleProp<ViewStyle>;
}

export function AppHeader({
  title,
  subtitle,
  onBack,
  rightIcon: RightIcon,
  rightIconColor,
  rightIconSize,
  onRightPress,
  rightAction,
  isAbsolute = false,
  onLayout,
  style,
}: AppHeaderProps) {
  const theme = useTheme();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const insets = useSafeAreaInsets();

  return (
    <BlurView
      blurMethod="none"
      intensity={80}
      onLayout={onLayout}
      style={[
        styles.headerBlur,
        {
          borderBottomColor: isDark ? '#374151' : '#CBD5E1',
          borderBottomWidth: 1,
          paddingTop: Math.max(insets.top, 8) + 4,
        },
        isAbsolute && styles.headerAbsolute,
        style,
      ]}
      tint={isDark ? 'dark' : 'light'}
    >
      {/* Nền màu vàng nhạt nhẹ nhàng */}
      <LinearGradient
        colors={
          isDark
            ? ['rgba(245, 158, 11, 0.12)', 'rgba(15, 23, 42, 0.85)']
            : ['rgba(254, 240, 138, 0.35)', 'rgba(255, 251, 235, 0.20)', 'rgba(255, 255, 255, 0.65)']
        }
        end={{ x: 1, y: 1 }}
        pointerEvents="none"
        start={{ x: 0, y: 0 }}
        style={StyleSheet.absoluteFill}
      />

      <View style={styles.headerRow}>
        <View style={styles.leftGroup}>
          {onBack ? (
            <Pressable
              accessibilityLabel="Quay lại"
              accessibilityRole="button"
              onPress={onBack}
              style={({ pressed }) => [
                styles.iconBtn,
                {
                  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 255, 255, 0.85)',
                  borderColor: isDark ? 'rgba(255, 255, 255, 0.25)' : 'rgba(217, 119, 6, 0.35)',
                  borderWidth: 1.2,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <ArrowLeft color={theme.foreground} size={18} />
            </Pressable>
          ) : null}

          <View style={styles.titleColumn}>
            <View style={styles.brandRow}>
              <AppText style={{ color: theme.primary, fontSize: 18, fontWeight: '800', letterSpacing: 0.5 }}>
                LEND<AppText style={{ color: theme.foreground, fontSize: 18, fontWeight: '800' }}>MATE</AppText>
              </AppText>
            </View>

            <AppText
              numberOfLines={1}
              style={[styles.subtitleText, { color: isDark ? '#E2E8F0' : '#475569' }]}
            >
              {subtitle || title || ''}
            </AppText>
          </View>
        </View>

        {rightAction ? (
          rightAction
        ) : RightIcon && onRightPress ? (
          <Pressable
            accessibilityRole="button"
            onPress={onRightPress}
            style={({ pressed }) => [
              styles.iconBtn,
              {
                backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(255, 255, 255, 0.85)',
                borderColor: isDark ? 'rgba(255, 255, 255, 0.25)' : 'rgba(217, 119, 6, 0.35)',
                borderWidth: 1.2,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <RightIcon color={rightIconColor || theme.foreground} size={rightIconSize ?? 18} />
          </Pressable>
        ) : null}
      </View>
    </BlurView>
  );
}

export const GradientHeader = AppHeader;

const styles = StyleSheet.create({
  headerBlur: {
    overflow: 'hidden',
    paddingBottom: 8,
    paddingHorizontal: 16,
    width: '100%',
  },
  headerAbsolute: {
    left: 0,
    position: 'absolute',
    right: 0,
    top: 0,
    zIndex: 10,
  },
  headerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  leftGroup: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: 10,
  },
  titleColumn: {
    flex: 1,
  },
  brandRow: {
    alignItems: 'center',
    flexDirection: 'row',
  },
  subtitleText: {
    fontSize: 11.5,
    fontWeight: '700',
    marginTop: 1.5,
  },
  iconBtn: {
    alignItems: 'center',
    borderRadius: 8,
    justifyContent: 'center',
    padding: 6,
  },
});
