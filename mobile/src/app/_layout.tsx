import { QueryClientProvider } from '@tanstack/react-query';
import { DefaultTheme, Stack, ThemeProvider as NavigationThemeProvider } from 'expo-router';
import * as SplashScreen from 'expo-splash-screen';
import * as SystemUI from 'expo-system-ui';
import { StatusBar } from 'expo-status-bar';
import { useEffect } from 'react';
import { Platform } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';

import { AuthGate } from '@/features/auth/components/auth-gate';
import { ErrorBoundary } from '@/components/common/error-boundary';
import { StartupSplash } from '@/components/common/startup-splash';
import { AppAlertHost } from '@/components/ui/app-alert-host';
import { OtaUpdateHost } from '@/components/updates/ota-update-host';
import { I18nProvider } from '@/i18n/i18n-provider';
import { queryClient } from '@/services/query/query-client';
import { ToastProvider } from '@/components/ui/toast';
import { AppThemeProvider, useAppTheme } from '@/theme/theme-provider';

void SplashScreen.preventAutoHideAsync();

export default function RootLayout() {
  return (
    <GestureHandlerRootView style={{ flex: 1 }}>
      <AppThemeProvider>
        <RootContent />
      </AppThemeProvider>
    </GestureHandlerRootView>
  );
}

function RootContent() {
  const { isDark, theme } = useAppTheme();
  useEffect(() => {
    void SystemUI.setBackgroundColorAsync(theme.background);
  }, [theme.background]);
  const navigationTheme = {
    ...DefaultTheme,
    dark: isDark,
    colors: {
      ...DefaultTheme.colors,
      background: theme.background,
      border: theme.border,
      card: theme.surface,
      notification: theme.destructive,
      primary: theme.primary,
      text: theme.foreground,
    },
  };

  return (
    <NavigationThemeProvider value={navigationTheme}>
      <QueryClientProvider client={queryClient}>
        <I18nProvider>
          <ErrorBoundary>
            <ToastProvider>
              <AuthGate>
                <StatusBar style={isDark ? 'light' : 'dark'} />
                <Stack screenOptions={{ animation: Platform.OS === 'ios' ? 'default' : 'slide_from_right', contentStyle: { backgroundColor: theme.background }, fullScreenGestureEnabled: true, gestureEnabled: true, headerShown: false }}>
                  <Stack.Screen name="index" />
                  <Stack.Screen name="(auth)" />
                  <Stack.Screen name="(ekyc)" />
                  <Stack.Screen name="(app)" />
                  <Stack.Screen name="smart-ca-callback" />
                </Stack>
                <OtaUpdateHost />
              </AuthGate>
              <StartupSplash />
              <AppAlertHost />
            </ToastProvider>
          </ErrorBoundary>
        </I18nProvider>
      </QueryClientProvider>
    </NavigationThemeProvider>
  );
}
