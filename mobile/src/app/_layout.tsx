import { QueryClientProvider } from '@tanstack/react-query';
import { DarkTheme, ThemeProvider } from '@react-navigation/native';
import { Stack } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AuthGate } from '@/features/auth/components/auth-gate';
import { I18nProvider } from '@/i18n/i18n-provider';
import { queryClient } from '@/services/query/query-client';
import { ToastProvider } from '@/components/ui/toast';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <ThemeProvider value={DarkTheme}>
      <QueryClientProvider client={queryClient}>
        <I18nProvider>
          <ToastProvider>
            <AuthGate>
              <StatusBar style="light" />
              <Stack screenOptions={{ animation: 'fade_from_bottom', animationDuration: 220, freezeOnBlur: true, gestureEnabled: true, headerShown: false }}>
                <Stack.Screen name="index" />
                <Stack.Screen name="(auth)" />
                <Stack.Screen name="(ekyc)" />
                <Stack.Screen name="(app)" />
              </Stack>
            </AuthGate>
          </ToastProvider>
        </I18nProvider>
      </QueryClientProvider>
      </ThemeProvider>
    </GestureHandlerRootView>
  );
}
