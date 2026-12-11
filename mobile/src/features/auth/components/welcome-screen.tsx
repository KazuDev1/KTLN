import { useFocusEffect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ArrowLeft, Fingerprint, Phone, UserPlus } from 'lucide-react-native';
import { useCallback, useState } from 'react';
import { ActivityIndicator, Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { AuthLegalModal, type AuthLegalTab } from '@/features/auth/components/auth-legal-modal';
import { RegistrationRoleModal } from '@/features/auth/components/registration-role-modal';
import { biometricAuth } from '@/features/auth/services/biometric-auth';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { useI18n } from '@/i18n/i18n-provider';
import { useResponsive } from '@/hooks/use-responsive';
import { useAppTheme } from '@/theme/theme-provider';
import { modernBankingColors } from '@/theme/tokens';

export function WelcomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme, isDark } = useAppTheme();
  const { formMaxWidth, horizontalPadding, isShortHeight } = useResponsive();
  const { t } = useI18n();
  const setAuthenticatedSession = useAuthStore((state) => state.setAuthenticatedSession);

  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricLoading, setBiometricLoading] = useState(false);
  const [biometricError, setBiometricError] = useState<string | null>(null);
  const [roleModalVisible, setRoleModalVisible] = useState(false);
  const [legalTab, setLegalTab] = useState<AuthLegalTab | null>(null);

  useFocusEffect(
    useCallback(() => {
      let active = true;
      setBiometricError(null);
      biometricAuth
        .getStatus()
        .then((status) => {
          if (active) setBiometricAvailable(status.enabled);
        })
        .catch(() => {
          if (active) setBiometricAvailable(false);
        });
      return () => {
        active = false;
      };
    }, []),
  );

  const canGoBack = router.canGoBack();
  const secondaryActionBg = isDark ? theme.input : '#F2F3F5';
  const secondaryActionBorder = isDark ? theme.border : 'transparent';

  async function handleBiometricLogin() {
    if (biometricLoading) return;
    setBiometricError(null);
    setBiometricLoading(true);
    try {
      const session = await biometricAuth.login();
      if (!session) {
        setBiometricError(t('ui.auth.biometricLoginFailed'));
        return;
      }
      setAuthenticatedSession(session);
      router.replace('/home');
    } catch {
      setBiometricError(t('ui.auth.biometricLoginFailed'));
    } finally {
      setBiometricLoading(false);
    }
  }

  return (
    <View style={[styles.root, { backgroundColor: theme.surface, paddingTop: insets.top }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <View style={styles.topBar}>
        {canGoBack ? (
          <Pressable
            accessibilityLabel="Quay lại"
            accessibilityRole="button"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            onPress={() => router.back()}
            style={({ pressed }) => [styles.backButton, { opacity: pressed ? 0.65 : 1 }]}
          >
            <ArrowLeft color={theme.foreground} size={22} strokeWidth={2} />
          </Pressable>
        ) : null}
      </View>

      <ScrollView
        bounces={false}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingBottom: isShortHeight ? 24 : 48,
            paddingHorizontal: Math.max(horizontalPadding + 8, insets.left + 12, insets.right + 12),
          },
        ]}
        showsVerticalScrollIndicator={false}
        style={styles.scroll}
      >
        <View style={[styles.centerWrap, { maxWidth: formMaxWidth }]}>
          <View style={styles.brandZone}>
            <Image
              accessibilityLabel="PERA P2P Lending"
              resizeMode="contain"
              source={require('../../../../assets/branding/pera-login-logo.png')}
              style={[styles.logo, isShortHeight && { height: 54, maxWidth: 180 }]}
            />
            <AppText style={[styles.title, { color: theme.foreground }, isShortHeight && { marginTop: 10 }]}>
              Chào mừng bạn đến với PERA
            </AppText>
            <AppText style={[styles.subtitle, { color: theme.mutedForeground }]}>
              Đăng nhập với
            </AppText>
          </View>

          <View style={styles.actionsZone}>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/login')}
              style={({ pressed }) => [
                styles.optionButton,
                {
                  backgroundColor: secondaryActionBg,
                  borderColor: secondaryActionBorder,
                  borderWidth: isDark ? 1 : 0,
                  opacity: pressed ? 0.8 : 1,
                },
              ]}
            >
              <View style={styles.buttonIconLeft}>
                <Phone color={theme.foreground} size={19} strokeWidth={1.9} />
              </View>
              <AppText style={[styles.optionButtonText, { color: theme.foreground }]}>
                Tiếp tục với Số điện thoại
              </AppText>
            </Pressable>

            <View style={styles.dividerRow}>
              <View style={[styles.dividerLine, { backgroundColor: theme.divider }]} />
              <AppText style={[styles.dividerText, { color: theme.mutedForeground }]}>
                hoặc
              </AppText>
              <View style={[styles.dividerLine, { backgroundColor: theme.divider }]} />
            </View>

            {biometricAvailable ? (
              <Pressable
                accessibilityRole="button"
                disabled={biometricLoading}
                onPress={handleBiometricLogin}
                style={({ pressed }) => [
                  styles.optionButton,
                  {
                    backgroundColor: secondaryActionBg,
                    borderColor: secondaryActionBorder,
                    borderWidth: isDark ? 1 : 0,
                    opacity: pressed || biometricLoading ? 0.8 : 1,
                  },
                ]}
              >
                <View style={styles.buttonIconLeft}>
                  {biometricLoading ? (
                    <ActivityIndicator color={theme.primary} size="small" />
                  ) : (
                    <Fingerprint color={theme.foreground} size={19} strokeWidth={1.9} />
                  )}
                </View>
                <AppText style={[styles.optionButtonText, { color: theme.foreground }]}>
                  {t('ui.auth.biometricLogin')}
                </AppText>
              </Pressable>
            ) : (
              <Pressable
                accessibilityRole="button"
                onPress={() => setRoleModalVisible(true)}
                style={({ pressed }) => [
                  styles.optionButton,
                  {
                    backgroundColor: secondaryActionBg,
                    borderColor: secondaryActionBorder,
                    borderWidth: isDark ? 1 : 0,
                    opacity: pressed ? 0.8 : 1,
                  },
                ]}
              >
                <View style={styles.buttonIconLeft}>
                  <UserPlus color={theme.foreground} size={19} strokeWidth={1.9} />
                </View>
                <AppText style={[styles.optionButtonText, { color: theme.foreground }]}>
                  Tạo tài khoản mới
                </AppText>
              </Pressable>
            )}

            {biometricError ? (
              <AppText style={styles.errorText}>{biometricError}</AppText>
            ) : null}

            <AppText style={[styles.legalText, { color: theme.mutedForeground }]}>
              Bằng việc tiếp tục, bạn đồng ý với{'\n'}
              <AppText
                onPress={() => setLegalTab('terms')}
                style={[styles.legalLink, { color: theme.primary }]}
              >
                Điều khoản sử dụng
              </AppText>
              {' và '}
              <AppText
                onPress={() => setLegalTab('privacy')}
                style={[styles.legalLink, { color: theme.primary }]}
              >
                Chính sách bảo mật
              </AppText>
            </AppText>
          </View>
        </View>
      </ScrollView>

      <View
        style={[
          styles.footer,
          {
            borderTopColor: theme.divider,
            paddingBottom: Math.max(insets.bottom, 16) + 4,
          },
        ]}
      >
        <AppText style={[styles.footerText, { color: theme.mutedForeground }]}>
          Chưa có tài khoản?{' '}
        </AppText>
        <Pressable
          accessibilityRole="button"
          hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
          onPress={() => setRoleModalVisible(true)}
          style={({ pressed }) => ({ opacity: pressed ? 0.7 : 1 })}
        >
          <AppText style={[styles.footerLink, { color: theme.primary }]}>Đăng ký</AppText>
        </Pressable>
      </View>

      <RegistrationRoleModal
        onClose={() => setRoleModalVisible(false)}
        onSelectRole={(selectedRole, customerType) => {
          setRoleModalVisible(false);
          const baseRoute = selectedRole === 'BORROWER' ? '/register/borrower' : '/register/investor';
          router.push(`${baseRoute}?customerType=${customerType}`);
        }}
        visible={roleModalVisible}
      />

      <AuthLegalModal
        onClose={() => setLegalTab(null)}
        tab={legalTab ?? 'terms'}
        visible={legalTab !== null}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  root: {
    flex: 1,
  },
  topBar: {
    alignItems: 'flex-start',
    justifyContent: 'center',
    minHeight: 44,
    paddingHorizontal: 12,
  },
  backButton: {
    alignItems: 'center',
    borderRadius: 20,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingBottom: 48,
    paddingHorizontal: 20,
    paddingTop: 8,
  },
  centerWrap: {
    alignSelf: 'center',
    maxWidth: 440,
    width: '100%',
  },
  brandZone: {
    alignItems: 'center',
  },
  logo: {
    height: 74,
    maxWidth: 220,
    width: '62%',
  },
  title: {
    fontSize: 20,
    fontWeight: '700',
    letterSpacing: -0.3,
    lineHeight: 28,
    marginTop: 18,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13.5,
    fontWeight: '400',
    lineHeight: 20,
    marginTop: 14,
    textAlign: 'center',
  },
  actionsZone: {
    marginTop: 16,
    width: '100%',
  },
  optionButton: {
    alignItems: 'center',
    borderRadius: 10,
    flexDirection: 'row',
    justifyContent: 'center',
    minHeight: 50,
    paddingHorizontal: 46,
    paddingVertical: 12,
    position: 'relative',
    width: '100%',
  },
  buttonIconLeft: {
    alignItems: 'center',
    justifyContent: 'center',
    left: 16,
    position: 'absolute',
  },
  optionButtonText: {
    flexShrink: 1,
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.1,
    lineHeight: 21,
    textAlign: 'center',
  },
  dividerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    marginVertical: 16,
  },
  dividerLine: {
    flex: 1,
    height: StyleSheet.hairlineWidth,
  },
  dividerText: {
    fontSize: 12.5,
    fontWeight: '400',
    lineHeight: 18,
  },
  errorText: {
    color: modernBankingColors.error,
    fontSize: 12.5,
    lineHeight: 18,
    marginTop: 10,
    textAlign: 'center',
  },
  legalText: {
    fontSize: 12.5,
    fontWeight: '400',
    lineHeight: 19,
    marginTop: 22,
    paddingHorizontal: 8,
    textAlign: 'center',
  },
  legalLink: {
    fontSize: 12.5,
    fontWeight: '600',
    lineHeight: 19,
  },
  footer: {
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 4,
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingTop: 18,
  },
  footerText: {
    fontSize: 14,
    fontWeight: '400',
    lineHeight: 20,
  },
  footerLink: {
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 20,
  },
});
