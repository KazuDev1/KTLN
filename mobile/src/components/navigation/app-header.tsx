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

import { AppText } from '@/components/ui/app-text';
import { useResponsive } from '@/hooks/use-responsive';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';

export interface AppHeaderProps {
  /** Title or screen name */
  title?: string;
  /** Subtitle or secondary description */
  subtitle?: string;
  showBrand?: boolean;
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
  showBrand = true,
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
  const { contentMaxWidth, horizontalPadding } = useResponsive();

  return (
    <BlurView
      blurMethod="none"
      intensity={80}
      onLayout={onLayout}
      style={[
        styles.headerBlur,
        {
          backgroundColor: theme.surface,
          borderBottomColor: theme.border,
          borderBottomWidth: StyleSheet.hairlineWidth,
          paddingLeft: Math.max(horizontalPadding, insets.left),
          paddingRight: Math.max(horizontalPadding, insets.right),
          paddingTop: Math.max(insets.top, 8) + 4,
        },
        isAbsolute && styles.headerAbsolute,
        style,
      ]}
      tint={isDark ? 'dark' : 'light'}
    >
      <View style={[styles.headerRow, { alignSelf: 'center', maxWidth: contentMaxWidth, width: '100%' }]}>
        <View style={styles.leftGroup}>
          {onBack ? (
            <Pressable
              accessibilityLabel="Quay lại"
              accessibilityRole="button"
              onPress={onBack}
              style={({ pressed }) => [
                styles.iconBtn,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                  borderWidth: 1,
                  opacity: pressed ? 0.7 : 1,
                },
              ]}
            >
              <ArrowLeft color={theme.foreground} size={18} />
            </Pressable>
          ) : null}

          <View style={styles.titleColumn}>
            {showBrand ? (
              <View style={styles.brandRow}>
                <AppText style={{ color: theme.primary, fontSize: 18, fontWeight: '800', letterSpacing: 0.5, lineHeight: 24 }}>
                  PERA
                </AppText>
              </View>
            ) : null}

            <AppText
              numberOfLines={2}
              style={[styles.subtitleText, { color: theme.foreground }, !showBrand && { fontWeight: '700' }]}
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
                backgroundColor: theme.surface,
                borderColor: theme.border,
                borderWidth: 1,
                opacity: pressed ? 0.7 : 1,
              },
            ]}
          >
            <RightIcon color={rightIconColor || theme.foreground} size={rightIconSize ?? 18} strokeWidth={1.5} />
          </Pressable>
        ) : null}
      </View>
    </BlurView>
  );
}

export const GradientHeader = AppHeader;

const styles = StyleSheet.create({
  headerBlur: {
    paddingBottom: 10,
    paddingHorizontal: 12,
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
    gap: 8,
  },
  titleColumn: {
    flex: 1,
    minWidth: 0,
  },
  brandRow: {
    alignItems: 'center',
    flexDirection: 'row',
  },
  subtitleText: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '500',
    lineHeight: 21,
    marginTop: 2,
  },
  iconBtn: {
    alignItems: 'center',
    borderRadius: 10,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
});
