import * as SplashScreen from 'expo-splash-screen';
import { useRouter, useSegments } from 'expo-router';
import { ReactNode, useEffect } from 'react';
import { StyleSheet, View } from 'react-native';

import { LoadingIndicator } from '@/components/ui/loading-indicator';
import { authService } from '@/features/auth/services/auth.service';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { ekycService } from '@/features/ekyc/api/ekyc.api';
import { DocumentCaptureSkeleton, EkycStepLayout } from '@/features/ekyc/components/ekyc-ui';
import { useEkycStore } from '@/features/ekyc/stores/ekyc.store';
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
  const isEkycHydrated = useEkycStore((state) => state.isHydrated);
  const ekycProfile = useEkycStore((state) => state.profile);
  const setHydratedEkycProfile = useEkycStore((state) => state.setHydratedProfile);
  const clearEkyc = useEkycStore((state) => state.clear);
  const isAuthRoute = segments[0] === '(auth)';
  const isFrontDocumentRoute = segments[0] === '(ekyc)' && segments[1] === 'document-front';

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

    // Prevent a document preview from a previous account appearing while the
    // new account's eKYC profile is still being fetched.
    if (ekycProfile && ekycProfile.userId !== currentUser.id) {
      clearEkyc();
    }

    ekycService.getEkycStatus(currentUser).then((profile) => {
      if (mounted) setHydratedEkycProfile(profile);
    }).catch(() => {
      if (mounted) setHydratedEkycProfile(null);
    });

    return () => { mounted = false; };
  }, [clearEkyc, currentUser, ekycProfile, isHydrated, setHydratedEkycProfile]);

  useEffect(() => {
    if (!isHydrated || (isAuthenticated && !isEkycHydrated)) {
      return;
    }

    if (!isAuthenticated && !isAuthRoute) {
      router.replace('/login');
    }

    if (isAuthenticated && isAuthRoute) {
      router.replace('/home');
    }

    SplashScreen.hideAsync();
  }, [isAuthenticated, isAuthRoute, isEkycHydrated, isHydrated, router]);

  useEffect(() => {
    if (isAuthenticated && isHydrated && !isEkycHydrated && isFrontDocumentRoute) {
      void SplashScreen.hideAsync();
    }
  }, [isAuthenticated, isEkycHydrated, isFrontDocumentRoute, isHydrated]);

  if (!isHydrated || (isAuthenticated && !isEkycHydrated)) {
    if (isFrontDocumentRoute) {
      return (
        <EkycStepLayout
          step="document-front"
          subtitle="Đang chuẩn bị màn hình chụp CCCD"
          title="Mặt trước CCCD"
        >
          <DocumentCaptureSkeleton />
        </EkycStepLayout>
      );
    }

    return (
      <View style={[styles.loading, { backgroundColor: theme.background }]}>
        <LoadingIndicator label={t('common.loading')} />
      </View>
    );
  }

  const shouldHideWhileRedirecting =
    (!isAuthenticated && !isAuthRoute) ||
    (isAuthenticated && isAuthRoute);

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
