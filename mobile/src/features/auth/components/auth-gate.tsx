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
import { clearPreviousSessionCaptures } from '@/features/ekyc/utils/temporary-capture-files';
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
  const sessionRevision = useAuthStore((state) => state.sessionRevision);
  const setHydratedSession = useAuthStore((state) => state.setHydratedSession);
  const isEkycHydrated = useEkycStore((state) => state.isHydrated);
  const setHydratedEkycProfile = useEkycStore((state) => state.setHydratedProfile);
  const clearEkyc = useEkycStore((state) => state.clear);
  const isAuthRoute = segments[0] === '(auth)';
  const isFrontDocumentRoute = segments[0] === '(ekyc)' && segments[1] === 'document-front';

  useEffect(() => {
    let mounted = true;
    const initialAuth = useAuthStore.getState();
    const isCurrent = () => {
      const auth = useAuthStore.getState();
      return mounted && auth.sessionRevision === initialAuth.sessionRevision && auth.currentUser === initialAuth.currentUser;
    };

    authService
      .restoreSession()
      .then((session) => {
        if (isCurrent()) {
          setHydratedSession(session);
        }
      })
      .catch(() => {
        if (isCurrent()) {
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
    clearPreviousSessionCaptures();
    if (!currentUser) {
      clearEkyc();
      return () => { mounted = false; };
    }

    const isCurrent = () => {
      const auth = useAuthStore.getState();
      return mounted && auth.sessionRevision === sessionRevision && auth.currentUser === currentUser;
    };

    // Prevent a document preview from a previous account appearing while the
    // new account's eKYC profile is still being fetched.
    const profile = useEkycStore.getState().profile;
    if (profile && profile.userId !== currentUser.id) {
      clearEkyc();
    }

    ekycService.getEkycStatus(currentUser).then((profile) => {
      if (isCurrent()) setHydratedEkycProfile(profile);
    }).catch(() => {
      if (isCurrent()) setHydratedEkycProfile(null);
    });

    return () => { mounted = false; };
  }, [clearEkyc, currentUser, isHydrated, sessionRevision, setHydratedEkycProfile]);

  useEffect(() => {
    if (!isHydrated || (isAuthenticated && !isEkycHydrated)) {
      return;
    }

    if (!isAuthenticated && !isAuthRoute) {
      router.replace('/welcome');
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
