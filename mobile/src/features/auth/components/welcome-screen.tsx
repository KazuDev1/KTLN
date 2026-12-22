import { useFocusEffect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ArrowLeft, Fingerprint, Smartphone, Sun, UserPlus } from 'lucide-react-native';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  ActivityIndicator,
  type LayoutChangeEvent,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import Svg, { Circle, ClipPath, Defs, G, Path, Rect } from 'react-native-svg';

import { AppLogo } from '@/components/common/app-logo';
import { AppText } from '@/components/ui/app-text';
import { AuthLegalModal, type AuthLegalTab } from '@/features/auth/components/auth-legal-modal';
import { RegistrationRoleModal } from '@/features/auth/components/registration-role-modal';
import { biometricAuth } from '@/features/auth/services/biometric-auth';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { useResponsive } from '@/hooks/use-responsive';
import { useI18n } from '@/i18n/i18n-provider';
import type { Locale } from '@/i18n/types';
import { useAppTheme } from '@/theme/theme-provider';
import { modernBankingColors } from '@/theme/tokens';

const OVERFLOW_TOLERANCE_PX = 2;
const VI_STAR_PATH =
  'M12 5.4L13.55 10.17H18.56L14.51 13.11L16.06 17.88L12 14.94L7.94 17.88L9.49 13.11L5.44 10.17H10.45L12 5.4Z';

function LanguageFlagIcon({ locale, size = 18 }: { locale: Locale; size?: number }) {
  if (locale === 'vi') {
    return (
      <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden>
        <Circle cx={12} cy={12} r={12} fill="#DA251D" />
        <Path d={VI_STAR_PATH} fill="#FFCD00" />
      </Svg>
    );
  }

  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden>
      <Defs>
        <ClipPath id="us-flag-circle">
          <Circle cx={12} cy={12} r={12} />
        </ClipPath>
      </Defs>
      <G clipPath="url(#us-flag-circle)">
        <Rect x={0} y={0} width={24} height={24} fill="#FFFFFF" />
        <Rect x={0} y={0} width={24} height={2.4} fill="#B22234" />
        <Rect x={0} y={4.8} width={24} height={2.4} fill="#B22234" />
        <Rect x={0} y={9.6} width={24} height={2.4} fill="#B22234" />
        <Rect x={0} y={14.4} width={24} height={2.4} fill="#B22234" />
        <Rect x={0} y={19.2} width={24} height={2.4} fill="#B22234" />
        <Rect x={0} y={0} width={11.5} height={12} fill="#3C3B6E" />
        <Circle cx={2.4} cy={2.4} r={0.75} fill="#FFFFFF" />
        <Circle cx={5.75} cy={2.4} r={0.75} fill="#FFFFFF" />
        <Circle cx={9.1} cy={2.4} r={0.75} fill="#FFFFFF" />
        <Circle cx={4.1} cy={4.6} r={0.75} fill="#FFFFFF" />
        <Circle cx={7.4} cy={4.6} r={0.75} fill="#FFFFFF" />
        <Circle cx={2.4} cy={6.8} r={0.75} fill="#FFFFFF" />
        <Circle cx={5.75} cy={6.8} r={0.75} fill="#FFFFFF" />
        <Circle cx={9.1} cy={6.8} r={0.75} fill="#FFFFFF" />
        <Circle cx={4.1} cy={9.0} r={0.75} fill="#FFFFFF" />
        <Circle cx={7.4} cy={9.0} r={0.75} fill="#FFFFFF" />
      </G>
      <Circle cx={12} cy={12} r={11.75} fill="none" stroke="rgba(15, 23, 42, 0.12)" strokeWidth={0.5} />
    </Svg>
  );
}

function CrescentMoonIcon({ color = '#3B82F6', size = 18 }: { color?: string; size?: number }) {
  return (
    <Svg width={size} height={size} viewBox="0 0 24 24" accessibilityElementsHidden>
      <Path
        d="M19.5 14.5A7.5 7.5 0 0 1 9.5 4.5a7.5 7.5 0 1 0 10 10Z"
        fill={color}
      />
      <Path
        d="M17.5 3.5l.7 2.3 2.3.7-2.3.7-.7 2.3-.7-2.3-2.3-.7 2.3-.7.7-2.3Z"
        fill={color}
      />
    </Svg>
  );
}

export function WelcomeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme, isDark, setMode } = useAppTheme();
  const { formMaxWidth, isShortHeight } = useResponsive();
  const { locale, setLocale, t } = useI18n();
  const setAuthenticatedSession = useAuthStore((state) => state.setAuthenticatedSession);
  const isEn = locale === 'en';

  const scrollRef = useRef<ScrollView | null>(null);
  const [viewportHeight, setViewportHeight] = useState(0);
  const [contentHeight, setContentHeight] = useState(0);

  const [biometricAvailable, setBiometricAvailable] = useState(false);
  const [biometricLoading, setBiometricLoading] = useState(false);
  const [biometricError, setBiometricError] = useState<string | null>(null);
  const [roleModalVisible, setRoleModalVisible] = useState(false);
  const [legalTab, setLegalTab] = useState<AuthLegalTab | null>(null);

  const onViewportLayout = useCallback((event: LayoutChangeEvent) => {
    const nextHeight = Math.round(event.nativeEvent.layout.height);
    setViewportHeight((prev) => (prev === nextHeight ? prev : nextHeight));
  }, []);

  const onContentLayout = useCallback((event: LayoutChangeEvent) => {
    const nextHeight = Math.round(event.nativeEvent.layout.height);
    setContentHeight((prev) => (prev === nextHeight ? prev : nextHeight));
  }, []);

  const scrollEnabled = viewportHeight > 0 && contentHeight > viewportHeight + OVERFLOW_TOLERANCE_PX;

  useEffect(() => {
    if (!scrollEnabled) {
      scrollRef.current?.scrollTo({ y: 0, animated: false });
    }
  }, [scrollEnabled]);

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
  const neutralButtonBg = isDark ? theme.surfaceSecondary : theme.border;
  const dividerColor = isDark ? theme.divider : theme.border;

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
            accessibilityLabel={isEn ? 'Back' : 'Quay lại'}
            accessibilityRole="button"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            onPress={() => router.back()}
            style={({ pressed }) => [styles.backButton, { opacity: pressed ? 0.65 : 1 }]}
          >
            <ArrowLeft color={theme.foreground} size={22} strokeWidth={1.9} />
          </Pressable>
        ) : (
          <View style={styles.backButton} />
        )}

        <View style={styles.topBarActions}>
          <Pressable
            accessibilityLabel={isEn ? 'Toggle theme' : 'Chuyển giao diện sáng tối'}
            accessibilityRole="button"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            onPress={() => setMode(isDark ? 'light' : 'dark')}
            style={({ pressed }) => [
              styles.themeButton,
              {
                backgroundColor: neutralButtonBg,
                borderColor: theme.border,
                opacity: pressed ? 0.65 : 1,
              },
            ]}
          >
            {isDark ? (
              <Sun color="#FBBF24" size={18} strokeWidth={2} />
            ) : (
              <CrescentMoonIcon color="#3B82F6" size={18} />
            )}
          </Pressable>

          <Pressable
            accessibilityLabel={isEn ? 'Switch language' : 'Chuyển ngôn ngữ'}
            accessibilityRole="button"
            hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
            onPress={() => setLocale(isEn ? 'vi' : 'en')}
            style={({ pressed }) => [
              styles.languageButton,
              {
                backgroundColor: neutralButtonBg,
                borderColor: theme.border,
                opacity: pressed ? 0.65 : 1,
              },
            ]}
          >
            <LanguageFlagIcon locale={locale} size={18} />
            <AppText style={[styles.languageText, { color: theme.foreground }]}>
              {isEn ? 'EN' : 'VI'}
            </AppText>
          </Pressable>
        </View>
      </View>

      <ScrollView
        ref={scrollRef}
        alwaysBounceVertical={false}
        bounces={false}
        contentContainerStyle={[
          styles.scrollContent,
          {
            paddingHorizontal: Math.max(20, insets.left + 12, insets.right + 12),
          },
        ]}
        onLayout={onViewportLayout}
        overScrollMode="never"
        scrollEnabled={scrollEnabled}
        showsVerticalScrollIndicator={false}
        style={styles.scroll}
      >
        <View
          onLayout={onContentLayout}
          style={[
            styles.centerWrap,
            {
              maxWidth: formMaxWidth,
              paddingBottom: isShortHeight ? 28 : 64,
            },
          ]}
        >
          <View style={styles.brandZone}>
            <AppLogo width={172} />
            <AppText
              adjustsFontSizeToFit
              numberOfLines={1}
              style={[styles.title, { color: theme.foreground }, isShortHeight && { marginTop: 12 }]}
            >
              {isEn ? 'Welcome to PERA' : 'Chào mừng bạn đến với PERA'}
            </AppText>
            <AppText
              style={[
                styles.subtitle,
                { color: theme.mutedForeground },
                isShortHeight && { marginTop: 12 },
              ]}
            >
              {isEn ? 'Sign in with' : 'Đăng nhập với'}
            </AppText>
          </View>

          <View style={styles.actionsZone}>
            <Pressable
              accessibilityRole="button"
              onPress={() => router.push('/login')}
              style={({ pressed }) => [
                styles.optionButton,
                {
                  backgroundColor: neutralButtonBg,
                  opacity: pressed ? 0.78 : 1,
                },
              ]}
            >
              <View style={styles.buttonIconLeft}>
                <Smartphone color={theme.foreground} size={19} strokeWidth={1.9} />
              </View>
              <AppText style={[styles.optionButtonText, { color: theme.foreground }]}>
                {isEn ? 'Continue with Phone' : 'Tiếp tục với Số điện thoại'}
              </AppText>
            </Pressable>

            <View style={styles.dividerRow}>
              <View style={[styles.dividerLine, { backgroundColor: dividerColor }]} />
              <AppText style={[styles.dividerText, { color: theme.mutedForeground }]}>
                {isEn ? 'or' : 'hoặc'}
              </AppText>
              <View style={[styles.dividerLine, { backgroundColor: dividerColor }]} />
            </View>

            {biometricAvailable ? (
              <Pressable
                accessibilityRole="button"
                disabled={biometricLoading}
                onPress={handleBiometricLogin}
                style={({ pressed }) => [
                  styles.optionButton,
                  {
                    backgroundColor: neutralButtonBg,
                    opacity: pressed || biometricLoading ? 0.85 : 1,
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
                    backgroundColor: neutralButtonBg,
                    opacity: pressed ? 0.85 : 1,
                  },
                ]}
              >
                <View style={styles.buttonIconLeft}>
                  <UserPlus color={theme.foreground} size={19} strokeWidth={1.9} />
                </View>
                <AppText style={[styles.optionButtonText, { color: theme.foreground }]}>
                  {isEn ? 'Create new account' : 'Tạo tài khoản mới'}
                </AppText>
              </Pressable>
            )}

            {biometricError ? (
              <AppText style={styles.errorText}>{biometricError}</AppText>
            ) : null}

            <AppText style={[styles.legalText, { color: theme.mutedForeground }]}>
              {isEn ? 'By continuing, you agree to our' : 'Bằng việc tiếp tục, bạn đồng ý với'}
              {'\n'}
              <AppText
                onPress={() => setLegalTab('terms')}
                style={[styles.legalLink, { color: theme.primary }]}
              >
                {isEn ? 'Terms of Use' : 'Điều khoản sử dụng'}
              </AppText>
              {isEn ? ' and ' : ' và '}
              <AppText
                onPress={() => setLegalTab('privacy')}
                style={[styles.legalLink, { color: theme.primary }]}
              >
                {isEn ? 'Privacy Policy' : 'Chính sách bảo mật'}
              </AppText>
            </AppText>
          </View>
        </View>
      </ScrollView>

      <View
        style={[
          styles.footer,
          {
            borderTopColor: dividerColor,
            paddingBottom: Math.max(insets.bottom, 16) + 4,
          },
        ]}
      >
        <AppText style={[styles.footerText, { color: theme.mutedForeground }]}>
          {isEn ? "Don't have an account? " : 'Chưa có tài khoản? '}
        </AppText>
        <Pressable
          accessibilityRole="button"
          hitSlop={{ top: 10, bottom: 10, left: 8, right: 8 }}
          onPress={() => setRoleModalVisible(true)}
          style={({ pressed }) => [styles.footerLinkButton, { opacity: pressed ? 0.7 : 1 }]}
        >
          <AppText style={[styles.footerLink, { color: theme.primary }]}>
            {isEn ? 'Sign up' : 'Đăng ký'}
          </AppText>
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
    alignItems: 'center',
    flexDirection: 'row',
    height: 44,
    justifyContent: 'space-between',
    paddingHorizontal: 12,
  },
  backButton: {
    alignItems: 'center',
    borderRadius: 20,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  topBarActions: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
  },
  themeButton: {
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  languageButton: {
    alignItems: 'center',
    borderRadius: 18,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 4,
    height: 36,
    paddingHorizontal: 10,
  },
  languageText: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  scroll: {
    flex: 1,
  },
  scrollContent: {
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  centerWrap: {
    alignSelf: 'center',
    maxWidth: 440,
    paddingBottom: 64,
    paddingTop: 8,
    width: '100%',
  },
  brandZone: {
    alignItems: 'center',
  },
  title: {
    fontSize: 19.5,
    fontWeight: '600',
    letterSpacing: -0.3,
    lineHeight: 26,
    marginTop: 18,
    textAlign: 'center',
  },
  subtitle: {
    fontSize: 13.5,
    fontWeight: '400',
    lineHeight: 19,
    marginTop: 18,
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
    minHeight: 48,
    paddingHorizontal: 48,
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
    fontWeight: '500',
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
    fontSize: 12,
    fontWeight: '400',
    lineHeight: 18,
    marginTop: 20,
    paddingHorizontal: 8,
    textAlign: 'center',
  },
  legalLink: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 18,
  },
  footer: {
    alignItems: 'center',
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'center',
    paddingHorizontal: 20,
    paddingTop: 18,
  },
  footerText: {
    fontSize: 14,
    fontWeight: '400',
  },
  footerLinkButton: {
    flexShrink: 0,
    paddingHorizontal: 2,
  },
  footerLink: {
    fontSize: 14,
    fontWeight: '500',
  },
});
