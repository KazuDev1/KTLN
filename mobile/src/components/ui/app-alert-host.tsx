import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Modal, Pressable, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { useI18n } from '@/i18n/i18n-provider';
import { useAppTheme } from '@/theme/theme-provider';

export type AppAlertTone = 'info' | 'success' | 'warning' | 'danger';

export interface AppAlertOptions {
  title: string;
  message?: string;
  tone?: AppAlertTone;
  confirmText?: string;
  cancelText?: string;
  showCancel?: boolean;
}

type InternalAlertState = AppAlertOptions & {
  resolve: (confirmed: boolean) => void;
};

type AlertListener = (next: InternalAlertState | null) => void;

const listeners = new Set<AlertListener>();
let activeAlert: InternalAlertState | null = null;

function publishAlert(next: InternalAlertState | null) {
  if (activeAlert && next && activeAlert !== next) {
    activeAlert.resolve(false);
  }
  activeAlert = next;
  for (const listener of listeners) {
    listener(next);
  }
}

export const appAlert = {
  show(options: AppAlertOptions): Promise<boolean> {
    return new Promise((resolve) => {
      publishAlert({
        ...options,
        showCancel: options.showCancel ?? false,
        resolve,
      });
    });
  },
  confirm(options: AppAlertOptions): Promise<boolean> {
    return new Promise((resolve) => {
      publishAlert({
        ...options,
        showCancel: options.showCancel ?? true,
        resolve,
      });
    });
  },
  dismiss() {
    if (!activeAlert) return;
    const pending = activeAlert;
    publishAlert(null);
    pending.resolve(false);
  },
};

function toneIcon(tone: AppAlertTone, color: string) {
  switch (tone) {
    case 'success':
      return <CheckCircle2 color={color} size={26} strokeWidth={2} />;
    case 'warning':
      return <AlertTriangle color={color} size={26} strokeWidth={2} />;
    case 'danger':
      return <ShieldAlert color={color} size={26} strokeWidth={2} />;
    default:
      return <Info color={color} size={26} strokeWidth={2} />;
  }
}

export function AppAlertHost() {
  const { theme, isDark } = useAppTheme();
  const { locale } = useI18n();
  const isEn = locale === 'en';
  const [alertState, setAlertState] = useState<InternalAlertState | null>(() => activeAlert);

  useEffect(() => {
    listeners.add(setAlertState);
    return () => {
      listeners.delete(setAlertState);
    };
  }, []);

  if (!alertState) return null;

  const tone: AppAlertTone = alertState.tone ?? 'info';
  const toneColor =
    tone === 'success'
      ? theme.success
      : tone === 'warning'
        ? theme.warning
        : tone === 'danger'
          ? theme.destructive
          : theme.primary;
  const confirmBg = tone === 'danger' ? theme.destructive : theme.primaryButton;
  const confirmFg = theme.primaryForeground;
  const badgeBg =
    tone === 'danger'
      ? isDark
        ? 'rgba(239, 68, 68, 0.16)'
        : '#FEF2F2'
      : tone === 'warning'
        ? isDark
          ? 'rgba(245, 158, 11, 0.16)'
          : '#FFFBEB'
        : tone === 'success'
          ? isDark
            ? 'rgba(16, 185, 129, 0.16)'
            : '#ECFDF5'
          : isDark
            ? 'rgba(59, 130, 246, 0.16)'
            : '#EFF6FF';

  const handleClose = (confirmed: boolean) => {
    const current = alertState;
    publishAlert(null);
    current.resolve(confirmed);
  };

  const showCancel = Boolean(alertState.showCancel);
  const confirmLabel = alertState.confirmText ?? (isEn ? 'Confirm' : 'Xác nhận');
  const cancelLabel = alertState.cancelText ?? (isEn ? 'Cancel' : 'Hủy');

  return (
    <Modal
      animationType="fade"
      onRequestClose={() => handleClose(false)}
      statusBarTranslucent
      transparent
      visible
    >
      <View style={styles.backdrop}>
        <Pressable
          accessibilityElementsHidden
          onPress={() => handleClose(false)}
          style={StyleSheet.absoluteFill}
        />
        <View
          accessibilityRole="alert"
          style={[
            styles.card,
            {
              backgroundColor: theme.surfaceElevated,
              borderColor: theme.border,
            },
          ]}
        >
          <View style={[styles.iconBadge, { backgroundColor: badgeBg }]}>
            {toneIcon(tone, toneColor)}
          </View>

          <AppText style={[styles.title, { color: theme.foreground }]}>
            {alertState.title}
          </AppText>

          {alertState.message ? (
            <AppText color="mutedForeground" style={styles.message}>
              {alertState.message}
            </AppText>
          ) : null}

          <View style={styles.actions}>
            {showCancel ? (
              <Pressable
                accessibilityLabel={cancelLabel}
                accessibilityRole="button"
                onPress={() => handleClose(false)}
                style={({ pressed }) => [
                  styles.button,
                  styles.cancelButton,
                  {
                    backgroundColor: theme.surfaceSecondary,
                    borderColor: theme.border,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                <AppText style={[styles.cancelText, { color: theme.foreground }]}>
                  {cancelLabel}
                </AppText>
              </Pressable>
            ) : null}

            <Pressable
              accessibilityLabel={confirmLabel}
              accessibilityRole="button"
              onPress={() => handleClose(true)}
              style={({ pressed }) => [
                styles.button,
                {
                  backgroundColor: confirmBg,
                  opacity: pressed ? 0.85 : 1,
                },
              ]}
            >
              <AppText style={[styles.confirmText, { color: confirmFg }]}>
                {confirmLabel}
              </AppText>
            </Pressable>
          </View>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    alignItems: 'center',
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 24,
  },
  card: {
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: 360,
    padding: 20,
    width: '100%',
  },
  iconBadge: {
    alignItems: 'center',
    borderRadius: 26,
    height: 52,
    justifyContent: 'center',
    marginBottom: 14,
    width: 52,
  },
  title: {
    fontSize: 17,
    fontWeight: '700',
    marginBottom: 6,
    textAlign: 'center',
  },
  message: {
    fontSize: 13.5,
    lineHeight: 20,
    marginBottom: 20,
    textAlign: 'center',
  },
  actions: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 4,
    width: '100%',
  },
  button: {
    alignItems: 'center',
    borderRadius: 10,
    flex: 1,
    height: 44,
    justifyContent: 'center',
    paddingHorizontal: 14,
  },
  cancelButton: {
    borderWidth: 1,
  },
  cancelText: {
    fontSize: 14,
    fontWeight: '600',
  },
  confirmText: {
    fontSize: 14,
    fontWeight: '700',
  },
});
