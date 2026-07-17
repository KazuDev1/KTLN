import * as SplashScreen from 'expo-splash-screen';
import { useRouter, useSegments } from 'expo-router';
import { ReactNode, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { LoadingIndicator } from '@/components/ui/loading-indicator';
import { authService } from '@/features/auth/services/auth.service';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';

export function AuthGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const segments = useSegments();
  const theme = useTheme();
  const { t } = useI18n();
  const isHydrated = useAuthStore((state) => state.isHydrated);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const setHydratedSession = useAuthStore((state) => state.setHydratedSession);
  const isAuthRoute = segments[0] === '(auth)';
  const isIdentityRoute = isAuthRoute && String(segments[1]).startsWith('identity');
  const isAppRoute = segments[0] === '(app)';

  useEffect(() => {
    let mounted = true;

    authService
      .restoreSession()
      .then((session) => {
        if (mounted) {
          setHydratedSession(session);
        }
      })
      .catch(() => {
        if (mounted) {
          setHydratedSession(null);
        }
      });

    return () => {
      mounted = false;
    };
  }, [setHydratedSession]);

  useEffect(() => {
    if (!isHydrated) {
      return;
    }

    if (!isAuthenticated && !isAuthRoute) {
      router.replace('/login');
    }

    if (isAuthenticated && isAuthRoute && !isIdentityRoute) {
      router.replace('/home');
    }

    SplashScreen.hideAsync();
  }, [isAuthenticated, isAuthRoute, isHydrated, isIdentityRoute, router, segments]);

  if (!isHydrated) {
    return (
      <View style={[styles.loading, { backgroundColor: theme.background }]}>
        <LoadingIndicator label={t('common.loading')} />
      </View>
    );
  }

  // Do not render protected screens while the redirect to Login is pending.
  if ((!isAuthenticated && isAppRoute) || (isAuthenticated && isAuthRoute && !isIdentityRoute)) {
    return (
      <View style={[styles.loading, { backgroundColor: theme.background }]}>
        <LoadingIndicator label={t('common.loading')} />
      </View>
    );
  }

  return children;
}

const styles = StyleSheet.create({
  loading: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
});
