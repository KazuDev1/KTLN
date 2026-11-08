import React from 'react';
import { Pressable, StyleSheet, View } from 'react-native';
import { Href, useRouter } from 'expo-router';
import { Bell } from 'lucide-react-native';
import Svg, { Circle, Path } from 'react-native-svg';

import { useAppTheme } from '@/theme/theme-provider';

export function HomeHeaderActions({
  hasUnreadNotifications,
}: {
  hasUnreadNotifications: boolean;
}) {
  const router = useRouter();
  const { theme } = useAppTheme();

  return (
    <View style={styles.actions}>
      <Pressable
        accessibilityLabel="Thông báo"
        accessibilityRole="button"
        onPress={() => router.push('/(app)/notifications' as Href)}
        style={({ pressed }) => [
          styles.iconButton,
          {
            backgroundColor: theme.surface,
            borderColor: theme.border,
            opacity: pressed ? 0.7 : 1,
          },
        ]}
      >
        <Bell color={theme.foreground} size={18} strokeWidth={1.8} />
        {hasUnreadNotifications ? (
          <View
            style={[
              styles.unreadDot,
              { backgroundColor: theme.primary, borderColor: theme.surface },
            ]}
          />
        ) : null}
      </Pressable>

      <Pressable
        accessibilityLabel="Tài khoản"
        accessibilityRole="button"
        onPress={() => router.push('/(app)/(tabs)/profile' as Href)}
        style={({ pressed }) => [
          styles.iconButton,
          styles.accountButton,
          {
            backgroundColor: theme.surfaceSecondary,
            opacity: pressed ? 0.7 : 1,
          },
        ]}
      >
        <Svg height={18} viewBox="0 0 24 24" width={18}>
          <Circle cx="12" cy="7.5" fill={theme.foreground} r="3.5" />
          <Path
            d="M4.5 21c.3-4.6 3.2-7.1 7.5-7.1s7.2 2.5 7.5 7.1H4.5Z"
            fill={theme.foreground}
          />
        </Svg>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  actions: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  iconButton: {
    alignItems: 'center',
    borderRadius: 20,
    borderWidth: 1,
    height: 40,
    justifyContent: 'center',
    position: 'relative',
    width: 40,
  },
  accountButton: {
    borderWidth: 0,
  },
  unreadDot: {
    borderRadius: 5,
    borderWidth: 1.5,
    height: 9,
    position: 'absolute',
    right: 2,
    top: 2,
    width: 9,
  },
});
