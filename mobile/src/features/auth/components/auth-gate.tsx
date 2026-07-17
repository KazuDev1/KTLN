import * as SplashScreen from 'expo-splash-screen';
import { useRouter, useSegments } from 'expo-router';
import { ReactNode, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { LoadingIndicator } from '@/components/ui/loading-indicator';
import { authService } from '@/features/auth/services/auth.service';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { ekycService } from '@/features/ekyc/api/ekyc.api';
import { useEkycStore } from '@/features/ekyc/stores/ekyc.store';
import { getEkycRoute } from '@/features/ekyc/utils/ekyc-route';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';

export function AuthGate({ children }: { children: ReactNode }) {
  const router = useRouter();
  const segments = useSegments();
  const theme = useTheme();
  const { t } = useI18n();
  const isHydrated = useAuthStore((state) => state.isHydrated);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const currentUser = useAuthStore((state) => state.currentUser);
  const setHydratedSession = useAuthStore((state) => state.setHydratedSession);
  const ekycProfile = useEkycStore((state) => state.profile);
  const isEkycHydrated = useEkycStore((state) => state.isHydrated);
  const setHydratedEkycProfile = useEkycStore((state) => state.setHydratedProfile);
  const clearEkyc = useEkycStore((state) => state.clear);
  const isAuthRoute = segments[0] === '(auth)';
  const isAppRoute = segments[0] === '(app)';
  const isEkycRoute = segments[0] === '(ekyc)';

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
    let mounted = true;

    if (!isHydrated) return () => { mounted = false; };
    if (!currentUser) {
      clearEkyc();
      return () => { mounted = false; };
    }

    ekycService.getEkycStatus(currentUser).then((profile) => {
      if (mounted) setHydratedEkycProfile(profile);
    }).catch(() => {
      if (mounted) setHydratedEkycProfile(null);
    });

    return () => { mounted = false; };
  }, [clearEkyc, currentUser, isHydrated, setHydratedEkycProfile]);

  useEffect(() => {
    if (!isHydrated || (isAuthenticated && !isEkycHydrated)) {
      return;
    }

    if (!isAuthenticated && !isAuthRoute) {
      router.replace('/login');
    }

    if (isAuthenticated) {
      const expectedRoute = getEkycRoute(ekycProfile);
      const currentEkycRoute = String(segments[1] ?? 'index');
      const isApproved = ekycProfile?.status === 'approved';

      if (isAuthRoute || (isAppRoute && !isApproved)) {
        router.replace(expectedRoute);
      } else if (isEkycRoute && ((isApproved && !['approved', 'pending'].includes(currentEkycRoute)) || (!isApproved && !String(expectedRoute).endsWith(`/${currentEkycRoute}`)))) {
        router.replace(isApproved ? '/home' : expectedRoute);
      }
    }

    SplashScreen.hideAsync();
  }, [ekycProfile, isAppRoute, isAuthenticated, isAuthRoute, isEkycHydrated, isEkycRoute, isHydrated, router, segments]);

  if (!isHydrated || (isAuthenticated && !isEkycHydrated)) {
    return (
      <View style={[styles.loading, { backgroundColor: theme.background }]}>
        <LoadingIndicator label={t('common.loading')} />
      </View>
    );
  }

  const isApproved = ekycProfile?.status === 'approved';
  const currentEkycRoute = String(segments[1] ?? 'index');
  const expectedRoute = getEkycRoute(ekycProfile);
  const shouldHideWhileRedirecting =
    (!isAuthenticated && !isAuthRoute) ||
    (isAuthenticated && isAuthRoute) ||
    (isAuthenticated && isAppRoute && !isApproved) ||
    (isAuthenticated && isEkycRoute && ((isApproved && !['approved', 'pending'].includes(currentEkycRoute)) || (!isApproved && !String(expectedRoute).endsWith(`/${currentEkycRoute}`))));

  if (shouldHideWhileRedirecting) {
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
