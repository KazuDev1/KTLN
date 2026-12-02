import Constants, { ExecutionEnvironment } from 'expo-constants';
import { useNavigationContainerRef, useSegments } from 'expo-router';
import * as Updates from 'expo-updates';
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { ActivityIndicator, AppState, Modal, Platform, StyleSheet, TouchableOpacity, View } from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { getPendingOtaRequests, subscribeToOtaActivity } from '@/services/updates/ota-activity';
import {
  createOtaController,
  isOtaSafeNavigation,
  isOtaSafeRoute,
  OTA_CHECK_INTERVAL_MS,
  OTA_SAFE_IDLE_MS,
} from '@/services/updates/ota-controller';
import { useAppTheme } from '@/theme/theme-provider';
import { modernBankingColors } from '@/theme/tokens';
import { OtaUpdateIcon } from './ota-update-icon';

export const isOtaSupported = () => (
  Platform.OS !== 'web'
  && Constants.executionEnvironment !== ExecutionEnvironment.StoreClient
  && Updates.isEnabled
  && !!Updates.channel
  && !!Updates.runtimeVersion
);

/** Global OTA update prompt mounted inside AuthGate so updates only prompt on safe tab routes. */
export function OtaUpdateHost() {
  const isHydrated = useAuthStore((state) => state.isHydrated);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const { isDark, theme } = useAppTheme();
  const updatesInfo = Updates.useUpdates();
  const segments = useSegments();
  const navigation = useNavigationContainerRef();

  const navigationSafe = useSyncExternalStore(
    useCallback((listener) => {
      const state = navigation.addListener('state', listener);
      const ready = navigation.addListener('ready', listener);
      return () => {
        state();
        ready();
      };
    }, [navigation]),
    useCallback(() => navigation.isReady() && isOtaSafeNavigation(navigation.getRootState()), [navigation]),
    () => false,
  );

  const routeSafe = isHydrated && isAuthenticated && isOtaSafeRoute(segments) && navigationSafe;
  const routeSafeRef = useRef(routeSafe);
  routeSafeRef.current = routeSafe;

  const safeSince = useRef(Infinity);
  const [eligible, setEligible] = useState(false);

  const controllerRef = useRef<ReturnType<typeof createOtaController> | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = createOtaController({
      supported: isOtaSupported,
      isActive: () => AppState.currentState === 'active',
      isSafe: () => (
        routeSafeRef.current
        && AppState.currentState === 'active'
        && navigation.isReady()
        && isOtaSafeNavigation(navigation.getRootState())
        && getPendingOtaRequests() === 0
        && Date.now() - safeSince.current >= OTA_SAFE_IDLE_MS
      ),
      check: Updates.checkForUpdateAsync,
      fetch: Updates.fetchUpdateAsync,
      reload: Updates.reloadAsync,
    });
  }
  const controller = controllerRef.current;
  const snapshot = useSyncExternalStore(controller.subscribe, controller.getSnapshot, controller.getSnapshot);

  useEffect(() => {
    const check = () => {
      void controller.check();
    };
    const appState = AppState.addEventListener('change', check);
    const interval = setInterval(check, OTA_CHECK_INTERVAL_MS);
    check();
    return () => {
      appState.remove();
      clearInterval(interval);
    };
  }, [controller]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => {
      clearTimeout(timer);
      safeSince.current = Infinity;
      setEligible(false);
      if (!routeSafeRef.current || AppState.currentState !== 'active' || getPendingOtaRequests() > 0) return;
      safeSince.current = Date.now();
      timer = setTimeout(() => {
        setEligible(true);
        void controller.reloadWhenSafe();
      }, OTA_SAFE_IDLE_MS);
    };

    const activity = subscribeToOtaActivity(refresh);
    const appState = AppState.addEventListener('change', refresh);
    refresh();
    return () => {
      clearTimeout(timer);
      activity();
      appState.remove();
    };
  }, [controller, routeSafe]);

  useEffect(() => {
    if (snapshot.status !== 'ready') return;
    const timer = setTimeout(() => {
      void controller.reloadWhenSafe();
    }, OTA_SAFE_IDLE_MS);
    return () => clearTimeout(timer);
  }, [controller, snapshot.status]);

  const busy = snapshot.status === 'downloading' || snapshot.status === 'ready';
  const downloadProgressPercent = typeof updatesInfo.downloadProgress === 'number'
    && Number.isFinite(updatesInfo.downloadProgress)
    ? Math.round(Math.min(1, Math.max(0, updatesInfo.downloadProgress)) * 100)
    : null;

  const visible = isOtaSupported()
    && eligible
    && routeSafe
    && (['available', 'downloading', 'ready'].includes(snapshot.status)
      || (snapshot.status === 'error' && snapshot.error !== 'check'));

  const dismiss = () => {
    if (!busy) controller.defer();
  };
  const accept = () => {
    void controller.accept();
  };

  const softAccentBg = isDark ? 'rgba(59, 130, 246, 0.14)' : `${theme.primary}14`;
  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.10)' : theme.border;

  const message = snapshot.status === 'error'
    ? snapshot.error === 'reload'
      ? 'Đã tải bản cập nhật nhưng chưa thể khởi động lại. Bạn có thể thử lại hoặc để sau.'
      : 'Chưa thể tải bản cập nhật. Vui lòng kiểm tra kết nối mạng và thử lại hoặc để sau.'
    : snapshot.status === 'downloading'
      ? 'Bản cập nhật PERA đang được tải về...'
      : snapshot.status === 'ready'
        ? 'Đã tải xong bản cập nhật. Ứng dụng sẽ khởi động lại ngay.'
        : 'Đã có phiên bản mới của PERA với nhiều cải tiến. Bạn có muốn cập nhật ngay không?';

  return (
    <Modal
      animationType="fade"
      navigationBarTranslucent
      onRequestClose={dismiss}
      statusBarTranslucent
      transparent
      visible={visible}
    >
      <View style={styles.backdrop}>
        <SafeAreaView edges={['top', 'bottom', 'left', 'right']} style={styles.safeContent}>
          <View style={[styles.dialog, { backgroundColor: theme.surface, borderColor: dividerColor }]}>
            <OtaUpdateIcon
              accentColor={theme.primary}
              backgroundColor={softAccentBg}
              cloudFillColor={theme.surface}
              size={52}
            />

            <View style={[styles.badge, { backgroundColor: softAccentBg }]}>
              <AppText style={[styles.badgeText, { color: theme.primary }]}>
                BẢN CẬP NHẬT MỚI
              </AppText>
            </View>

            <AppText
              accessibilityLiveRegion="polite"
              style={[styles.message, { color: theme.mutedForeground }]}
            >
              {message}
            </AppText>

            {snapshot.status === 'downloading' ? (
              <View
                accessibilityRole="progressbar"
                accessibilityValue={{ min: 0, max: 100, now: downloadProgressPercent ?? undefined }}
                style={styles.progressSection}
              >
                <View style={styles.progressHeader}>
                  <AppText style={[styles.progressLabel, { color: theme.mutedForeground }]}>
                    Tiến độ tải
                  </AppText>
                  {downloadProgressPercent === null ? (
                    <ActivityIndicator color={theme.primary} size="small" />
                  ) : (
                    <AppText style={[styles.progressValue, { color: theme.primary }]}>
                      {downloadProgressPercent}%
                    </AppText>
                  )}
                </View>
                <View style={[styles.progressTrack, { backgroundColor: softAccentBg }]}>
                  <View
                    style={[
                      styles.progressFill,
                      { width: `${downloadProgressPercent ?? 0}%`, backgroundColor: theme.primary },
                    ]}
                  />
                </View>
              </View>
            ) : null}

            <View style={styles.actions}>
              {!busy ? (
                <TouchableOpacity
                  accessibilityLabel="Để sau"
                  accessibilityRole="button"
                  activeOpacity={0.75}
                  onPress={dismiss}
                  style={[styles.actionButton, styles.secondaryAction, { borderColor: dividerColor }]}
                >
                  <AppText
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                    numberOfLines={1}
                    style={[styles.secondaryActionText, { color: theme.foreground }]}
                  >
                    Để sau
                  </AppText>
                </TouchableOpacity>
              ) : null}

              <TouchableOpacity
                accessibilityLabel={snapshot.status === 'error' ? 'Thử lại cập nhật' : 'Cập nhật ngay'}
                accessibilityRole="button"
                activeOpacity={0.85}
                disabled={busy}
                onPress={accept}
                style={[styles.actionButton, styles.primaryAction, { backgroundColor: theme.primary }]}
              >
                {busy ? (
                  <ActivityIndicator color={modernBankingColors.white} size="small" />
                ) : (
                  <AppText
                    adjustsFontSizeToFit
                    minimumFontScale={0.85}
                    numberOfLines={1}
                    style={styles.primaryActionText}
                  >
                    {snapshot.status === 'error' ? 'Thử lại' : 'Cập nhật'}
                  </AppText>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </SafeAreaView>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
  },
  safeContent: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingHorizontal: 20,
  },
  dialog: {
    width: '100%',
    maxWidth: 320,
    borderRadius: 12,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 18,
    paddingTop: 18,
    paddingBottom: 16,
    alignItems: 'center',
    elevation: 8,
    shadowColor: '#0F172A',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.14,
    shadowRadius: 16,
  },
  badge: {
    marginTop: 10,
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 6,
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.3,
  },
  message: {
    fontSize: 13.5,
    lineHeight: 19,
    textAlign: 'center',
    marginTop: 10,
  },
  progressSection: {
    width: '100%',
    marginTop: 14,
  },
  progressHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  progressLabel: {
    fontSize: 12.5,
  },
  progressValue: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  progressTrack: {
    height: 5,
    borderRadius: 2.5,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    borderRadius: 2.5,
  },
  actions: {
    flexDirection: 'row',
    gap: 8,
    width: '100%',
    marginTop: 16,
  },
  actionButton: {
    flex: 1,
    minWidth: 0,
    minHeight: 42,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 12,
  },
  secondaryAction: {
    borderWidth: StyleSheet.hairlineWidth,
  },
  secondaryActionText: {
    fontSize: 14,
    fontWeight: '700',
    includeFontPadding: false,
  },
  primaryAction: {},
  primaryActionText: {
    color: modernBankingColors.white,
    fontSize: 14,
    fontWeight: '700',
    includeFontPadding: false,
  },
});
