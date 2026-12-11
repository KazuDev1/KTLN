import { modernBankingColors } from '@/theme/tokens';
import { useEffect, useState } from 'react';
import {
ActivityIndicator,
Animated,
Modal,
Pressable,
StyleSheet,
View,
} from 'react-native';
import { BlurView } from 'expo-blur';
import { LogOut, UserRound } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { useResponsive } from '@/hooks/use-responsive';
import { useAppTheme } from '@/theme/theme-provider';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { useEkycStore } from '@/features/ekyc/stores/ekyc.store';
import { useI18n } from '@/i18n/i18n-provider';

export type LogoutConfirmModalProps = {
  visible: boolean;
  onClose: () => void;
  onConfirm: () => void | Promise<void>;
  loading?: boolean;
  title?: string;
  confirmLabel?: string;
  cancelLabel?: string;
  userName?: string;
  phoneNumber?: string;
  statusLabel?: string;
  /** Kept for backwards compatibility */
  message?: string;
};

export function LogoutConfirmModal({
  visible,
  onClose,
  onConfirm,
  loading = false,
  title,
  confirmLabel,
  cancelLabel,
  userName,
  phoneNumber,
  statusLabel,
}: LogoutConfirmModalProps) {
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const insets = useSafeAreaInsets();
  const { modalMaxWidth } = useResponsive();
  const { locale, t } = useI18n();

  const currentUser = useAuthStore((state) => state.currentUser);
  const profile = useEkycStore((state) => state.profile);

  // Resolved user info
  const resolvedName =
    userName ||
    profile?.fullName ||
    currentUser?.fullName ||
    (locale === 'en' ? 'User' : 'Người dùng');
  const displayName = resolvedName.toUpperCase();

  const rawPhone = phoneNumber || currentUser?.phoneNumber || '';
  const displayPhone = rawPhone
    ? rawPhone.startsWith('SĐT:')
      ? rawPhone
      : `SĐT:  ${rawPhone}`
    : 'SĐT:  —';

  const modalTitle = title || t('profile.logoutTitle') || 'Đăng xuất tài khoản';
  const modalCancel = cancelLabel || t('profile.cancel') || 'Hủy';
  const modalConfirm = confirmLabel || t('profile.logout') || 'Đăng xuất';
  const modalStatus =
    statusLabel ||
    (locale === 'en' ? '• Active' : '• Đang dùng');

  const [scaleAnim] = useState(() => new Animated.Value(0.88));
  const [opacityAnim] = useState(() => new Animated.Value(0));
  const [backdropAnim] = useState(() => new Animated.Value(0));

  useEffect(() => {
    if (visible) {
      Animated.parallel([
        Animated.spring(scaleAnim, {
          toValue: 1,
          friction: 8,
          tension: 65,
          useNativeDriver: true,
        }),
        Animated.timing(opacityAnim, {
          toValue: 1,
          duration: 200,
          useNativeDriver: true,
        }),
        Animated.timing(backdropAnim, {
          toValue: 1,
          duration: 220,
          useNativeDriver: true,
        }),
      ]).start();
    } else {
      scaleAnim.setValue(0.88);
      opacityAnim.setValue(0);
      backdropAnim.setValue(0);
    }
  }, [visible, scaleAnim, opacityAnim, backdropAnim]);

  if (!visible) return null;

  return (
    <Modal
      animationType="none"
      navigationBarTranslucent
      onRequestClose={loading ? undefined : onClose}
      statusBarTranslucent
      transparent
      visible={visible}
    >
      <Animated.View style={[styles.backdrop, { opacity: backdropAnim }]}>
        <BlurView intensity={14} tint="dark" style={StyleSheet.absoluteFill} />
        <Pressable
          style={StyleSheet.absoluteFill}
          onPress={loading ? undefined : onClose}
        />
      </Animated.View>

      <View style={styles.centeredContainer}>
        <Animated.View
          style={[
            styles.card,
            {
              backgroundColor: isDark ? '#1E293B' : modernBankingColors.surface,
              borderColor: isDark ? '#334155' : modernBankingColors.border,
              maxWidth: modalMaxWidth,
              opacity: opacityAnim,
              transform: [{ scale: scaleAnim }],
              marginBottom: Math.max(insets.bottom + 12, 16),
            },
          ]}
        >
          {/* Top circular icon with double ring effect */}
          <View
            style={[
              styles.iconOuterRing,
              {
                backgroundColor: isDark ? 'rgba(239, 68, 68, 0.12)' : modernBankingColors.errorBackground,
                borderColor: isDark ? 'rgba(239, 68, 68, 0.28)' : '#FECDD3',
              },
            ]}
          >
            <View
              style={[
                styles.iconInnerCircle,
                {
                  backgroundColor: isDark ? 'rgba(239, 68, 68, 0.22)' : '#FDE8E8',
                },
              ]}
            >
              <LogOut color={modernBankingColors.error} size={15} strokeWidth={2.2} />
            </View>
          </View>

          {/* Title */}
          <AppText
            style={[
              styles.title,
              { color: isDark ? '#F8FAFC' : modernBankingColors.textPrimary },
            ]}
          >
            {modalTitle}
          </AppText>

          {/* User info card */}
          <View
            style={[
              styles.userCard,
              {
                backgroundColor: isDark ? '#0F172A' : modernBankingColors.surface,
                borderColor: isDark ? '#334155' : modernBankingColors.border,
              },
            ]}
          >
            {/* Avatar */}
            <View style={styles.avatar}>
              <UserRound color={modernBankingColors.white} size={16} strokeWidth={2.2} />
            </View>

            {/* User name & phone */}
            <View style={styles.userInfo}>
              <AppText
                numberOfLines={1}
                style={[
                  styles.userName,
                  { color: isDark ? '#F8FAFC' : modernBankingColors.textPrimary },
                ]}
              >
                {displayName}
              </AppText>
              <AppText
                numberOfLines={1}
                style={[
                  styles.userPhone,
                  { color: isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary },
                ]}
              >
                {displayPhone}
              </AppText>
            </View>

            {/* Active status pill */}
            <View
              style={[
                styles.statusBadge,
                {
                  backgroundColor: isDark ? 'rgba(16, 185, 129, 0.15)' : modernBankingColors.successBackground,
                  borderColor: isDark ? 'rgba(16, 185, 129, 0.35)' : modernBankingColors.border,
                },
              ]}
            >
              <AppText style={styles.statusText}>{modalStatus}</AppText>
            </View>
          </View>

          {/* Action buttons */}
          <View style={styles.actionsRow}>
            <Pressable
              accessibilityRole="button"
              accessibilityLabel={modalCancel}
              disabled={loading}
              onPress={onClose}
              style={({ pressed }) => [
                styles.btnCancel,
                {
                  backgroundColor: pressed
                    ? isDark ? '#475569' : modernBankingColors.disabled
                    : isDark ? '#334155' : modernBankingColors.surfaceSecondary,
                },
              ]}
            >
              <AppText
                style={[
                  styles.btnCancelText,
                  { color: isDark ? '#E2E8F0' : '#4B5563' },
                ]}
              >
                {modalCancel}
              </AppText>
            </Pressable>

            <Pressable
              accessibilityRole="button"
              accessibilityLabel={modalConfirm}
              disabled={loading}
              onPress={() => void onConfirm()}
              style={({ pressed }) => [
                styles.btnConfirm,
                {
                  backgroundColor: pressed ? modernBankingColors.error : modernBankingColors.error,
                  opacity: loading ? 0.75 : 1,
                },
              ]}
            >
              {loading ? (
                <ActivityIndicator color={modernBankingColors.white} size="small" />
              ) : (
                <AppText style={styles.btnConfirmText}>{modalConfirm}</AppText>
              )}
            </Pressable>
          </View>
        </Animated.View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: {
    ...StyleSheet.absoluteFill,
    backgroundColor: 'rgba(0, 0, 0, 0.45)',
  },
  centeredContainer: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
    pointerEvents: 'box-none',
  },
  card: {
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: 1,
    elevation: 11,
    maxWidth: 380,
    paddingBottom: 15,
    paddingHorizontal: 15,
    paddingTop: 15,
    shadowColor: '#000000',
    shadowOffset: { width: 0, height: 7 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    width: '100%',
  },
  iconOuterRing: {
    alignItems: 'center',
    borderRadius: 21,
    borderWidth: 1.5,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  iconInnerCircle: {
    alignItems: 'center',
    borderRadius: 15.5,
    height: 31,
    justifyContent: 'center',
    width: 31,
  },
  title: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: 0.1,
    marginBottom: 11,
    marginTop: 9,
    textAlign: 'center',
  },
  userCard: {
    alignItems: 'center',
    borderRadius: 11,
    borderWidth: 1,
    flexDirection: 'row',
    marginBottom: 13,
    paddingHorizontal: 9,
    paddingVertical: 8,
    width: '100%',
  },
  avatar: {
    alignItems: 'center',
    backgroundColor: '#27585F',
    borderRadius: 17.5,
    height: 35,
    justifyContent: 'center',
    width: 35,
  },
  userInfo: {
    flex: 1,
    justifyContent: 'center',
    marginLeft: 9,
    marginRight: 6,
    minWidth: 0,
  },
  userName: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.1,
    textTransform: 'uppercase',
  },
  userPhone: {
    fontSize: 10.5,
    fontWeight: '400',
    marginTop: 1.5,
  },
  statusBadge: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  statusText: {
    color: modernBankingColors.success,
    fontSize: 10,
    fontWeight: '600',
  },
  actionsRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 9,
    width: '100%',
  },
  btnCancel: {
    alignItems: 'center',
    borderRadius: 8,
    flex: 3,
    justifyContent: 'center',
    minHeight: 45,
    minWidth: 0,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  btnCancelText: {
    flexShrink: 1,
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 20,
    textAlign: 'center',
  },
  btnConfirm: {
    alignItems: 'center',
    borderRadius: 8,
    flex: 7,
    justifyContent: 'center',
    minHeight: 45,
    minWidth: 0,
    paddingHorizontal: 10,
    paddingVertical: 10,
  },
  btnConfirmText: {
    color: modernBankingColors.white,
    flexShrink: 1,
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 20,
    textAlign: 'center',
  },
});
