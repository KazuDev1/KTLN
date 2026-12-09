import { Stack } from 'expo-router';
import { Platform } from 'react-native';

import { useAppTheme } from '@/theme/theme-provider';

export default function AppLayout() {
  const { theme } = useAppTheme();

  return (
    <Stack
      screenOptions={{
        animation: Platform.OS === 'ios' ? 'default' : 'slide_from_right',
        contentStyle: { backgroundColor: theme.background },
        fullScreenGestureEnabled: true,
        gestureEnabled: true,
        headerShown: false,
      }}
    />
  );
}
