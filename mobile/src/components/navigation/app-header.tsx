import React from 'react';
import { Platform, Pressable, StatusBar as RNStatusBar, StyleSheet, View, type LayoutChangeEvent, type StyleProp, type ViewStyle } from 'react-native';
import { X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { BrandTitle } from '@/components/common/app-logo';
import { useResponsive } from '@/hooks/use-responsive';
import { useTheme } from '@/hooks/use-theme';

export interface AppHeaderProps {
  /** Title or screen name */
  title: string;
  /** @deprecated Headers display only the screen title. Put contextual data in the screen body. */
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
  const insets = useSafeAreaInsets();
  const { contentMaxWidth, horizontalPadding } = useResponsive();
  const topInset = Math.max(
    insets.top,
    Platform.OS === 'android' ? ((RNStatusBar.currentHeight || 38) + 8) : 16,
  );

  return (
    <View
      onLayout={onLayout}
      style={[
        styles.header,
        {
          backgroundColor: theme.background,
          paddingLeft: Math.max(horizontalPadding, insets.left),
          paddingRight: Math.max(horizontalPadding, insets.right),
          paddingTop: topInset + 2,
        },
        isAbsolute && styles.headerAbsolute,
        style,
      ]}
    >
      <View style={[styles.headerRow, { alignSelf: 'center', maxWidth: contentMaxWidth, width: '100%' }]}>
        <View style={styles.leftGroup}>
          <BrandTitle title={title} />
        </View>

        {rightAction || (RightIcon && onRightPress) || onBack ? (
          <View style={styles.rightGroup}>
            {rightAction ? (
              rightAction
            ) : RightIcon && onRightPress ? (
              <Pressable
                accessibilityRole="button"
                onPress={onRightPress}
                style={({ pressed }) => [
                  styles.iconBtn,
                  {
                    backgroundColor: theme.surfaceSecondary,
                    borderColor: theme.border,
                    borderWidth: 1,
                    opacity: pressed ? 0.7 : 1,
                  },
                ]}
              >
                <RightIcon color={rightIconColor || theme.foreground} size={rightIconSize ?? 18} strokeWidth={1.8} />
              </Pressable>
            ) : null}

            {onBack && RightIcon !== X ? (
              <Pressable
                accessibilityLabel="Quay lại"
                accessibilityRole="button"
                onPress={onBack}
                style={({ pressed }) => [
                  styles.iconBtn,
                  {
                    backgroundColor: theme.surfaceSecondary,
                    borderColor: theme.border,
                    borderWidth: 1,
                    opacity: pressed ? 0.7 : 1,
                  },
                ]}
              >
                <X color={theme.foreground} size={19} strokeWidth={1.9} />
              </Pressable>
            ) : null}
          </View>
        ) : null}
      </View>
    </View>
  );
}

export const GradientHeader = AppHeader;

const styles = StyleSheet.create({
  header: {
    paddingBottom: 4,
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
    minWidth: 0,
    paddingRight: 8,
  },
  rightGroup: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 0,
    gap: 6,
  },
  iconBtn: {
    alignItems: 'center',
    borderRadius: 17,
    height: 34,
    justifyContent: 'center',
    width: 34,
  },
});
