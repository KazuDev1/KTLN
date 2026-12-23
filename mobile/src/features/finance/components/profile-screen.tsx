import { ChevronRight, IdCard, Link2, Languages, LockKeyhole, LogOut, Moon, ShieldCheck, Sun, X, type LucideIcon } from 'lucide-react-native';
import { useFocusEffect, useRouter } from 'expo-router';
import { useCallback, useState, type ReactNode } from 'react';
import { BrandTitle } from '@/components/common/app-logo';
import { Platform, Pressable, ScrollView, StatusBar as RNStatusBar, StyleSheet, Text, View } from 'react-native';
import { FONT_OPTIONS } from '@/theme/fonts';
import { financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { StatusBar } from 'expo-status-bar';
import { AppText } from '@/components/ui/app-text';
import { FontPicker } from '@/components/ui/font-picker';

import { authService } from '@/features/auth/services/auth.service';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { useEkycStore } from '@/features/ekyc/stores/ekyc.store';
import { useResponsive } from '@/hooks/use-responsive';
import { useAppTheme } from '@/theme/theme-provider';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';
import { LogoutConfirmModal } from '@/components/ui/logout-confirm-modal';

export function ProfileScreen() {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
  const { mode, setMode, font } = useAppTheme();
  const { locale, setLocale, t } = useI18n();
  const currentUser = useAuthStore((state) => state.currentUser);
  const isAuthHydrated = useAuthStore((state) => state.isHydrated);
  const clearSession = useAuthStore((state) => state.clearSession);
  const profile = useEkycStore((state) => state.profile);
  const isEkycHydrated = useEkycStore((state) => state.isHydrated);

  const isDark = mode === 'dark';
  const [showLogoutModal, setShowLogoutModal] = useState(false);
  const [isLoggingOut, setIsLoggingOut] = useState(false);

  async function performLogout() {
    setIsLoggingOut(true);
    try {
      const logout = authService.logout();
      clearSession();
      router.replace('/welcome');
      await logout;
    } finally {
      setIsLoggingOut(false);
      setShowLogoutModal(false);
    }
  }

  function handleLogout() {
    setShowLogoutModal(true);
  }

  const isApproved = profile?.status === 'approved';
  const ekycStatusText = isApproved ? t('profile.verified') : t('profile.unverified');

  const { data, reload, error } = useFinanceResource(useCallback(() => financeApi.bankAccounts(), []), { autoLoad: false });
  useFocusEffect(useCallback(() => {
    if (isAuthHydrated && currentUser) return reload();
  }, [isAuthHydrated, currentUser, reload]));

  const [available, setAvailable] = useState(0);
  const [content, setContent] = useState(0);
  const { contentMaxWidth, horizontalPadding } = useResponsive();
  const topInset = Math.max(
    insets.top,
    Platform.OS === 'android' ? ((RNStatusBar.currentHeight || 38) + 8) : 16,
  );
  const compact = available > 0 && available - insets.top < 610;
  const vi = locale === 'vi';
  const muted = theme.mutedForeground;
  const good = theme.success;
  const card = [s.card, { backgroundColor: theme.surface, borderColor: theme.border }];
  const name = profile?.fullName || currentUser?.fullName;
  const linked = !!data?.accounts.length;
  const fontName = FONT_OPTIONS.find(o => o.id === font)?.label ?? (vi ? 'Hệ thống' : 'System');
  const accent = theme.primary;
  const danger = theme.destructive;
  const line = { borderBottomColor: theme.divider, borderBottomWidth: StyleSheet.hairlineWidth };
  const arrow = <ChevronRight size={18} color={muted} />;
  function row(Icon: LucideIcon | null, label: string, action: () => void, value?: ReactNode, success = false) {
    const logout = Icon === LogOut;
    const color = logout ? danger : theme.foreground;
    return (
      <Pressable accessibilityRole="button" onPress={action}
        style={({ pressed }) => [s.row, compact && { minHeight: 45, paddingVertical: 4 }, !logout && line, pressed && s.pressed]}>
        {Icon ? <Icon size={19} strokeWidth={1.65} color={color} /> : <AppText style={{ fontSize: 16 }}>Aa</AppText>}
        <AppText style={[s.label, { color }]}>{label}</AppText>
        {typeof value === 'string' ? <AppText style={[s.value, { color: success ? good : muted }]}>{value}</AppText> : value}
        {!logout && (value == null || typeof value === 'string') ? arrow : null}
      </Pressable>
    );
  }

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <ScrollView
        bounces={false}
        overScrollMode="never"
        scrollEnabled={available > 0 && content > available + 1}
        onLayout={event => setAvailable(event.nativeEvent.layout.height)}
        onContentSizeChange={(_, height) => setContent(height)}
        showsVerticalScrollIndicator={false}
        contentContainerStyle={{
          alignItems: 'center', paddingTop: topInset + 2, paddingHorizontal: horizontalPadding, paddingBottom: Math.max(insets.bottom, 16) + 8,
        }}>
        <View style={{ width: '100%', maxWidth: contentMaxWidth, gap: 8 }}>
          <View style={s.headerRow}>
            <BrandTitle title={vi ? 'Tài khoản & Cài đặt' : 'Account & Settings'} />
            <Pressable
              accessibilityLabel={vi ? 'Đóng' : 'Close'}
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => (router.canGoBack() ? router.back() : router.replace('/(app)/(tabs)/home'))}
              style={({ pressed }) => [
                s.closeBtn,
                { backgroundColor: theme.surfaceSecondary, borderColor: theme.border },
                pressed && s.pressed,
              ]}
            >
              <X color={theme.foreground} size={19} strokeWidth={1.9} />
            </Pressable>
          </View>
          <View style={card}>
            <Pressable accessibilityRole="button" accessibilityHint={t('profile.personalInfoTitle')}
              onPress={() => router.push('/profile/personal-info')} style={({ pressed }) => [s.greeting, compact && { minHeight: 66, paddingVertical: 8 }, pressed && s.pressed]}>
              <View style={[s.badge, { backgroundColor: theme.primaryLight }]}>
                <IdCard color={accent} size={27} strokeWidth={1.6} />
              </View>
              <View style={{ flex: 1, gap: 3 }}>
                <AppText style={{ color: accent, fontSize: 16, fontWeight: '600' }}>
                  {name ? (vi ? 'Xin chào, ' : 'Hello, ') + name : t('profile.personalInfoTitle')}
                </AppText>
                <AppText style={{ color: muted, fontSize: 14 }}>{t('profile.personalInfoSubtitle')}</AppText>
              </View>
              {arrow}
            </Pressable>
          </View>
          <View style={card}>
            <AppText style={{ color: muted, fontWeight: '600', fontSize: 14, marginTop: 13, marginBottom: 4 }}>
              {vi ? 'Cài đặt & Tiện ích' : 'Settings & tools'}
            </AppText>
            {row(ShieldCheck, vi ? 'Định danh cá nhân' : 'Identity verification', () => router.push('/(app)/ekyc'),
              isEkycHydrated ? ekycStatusText : '…', isApproved)}
            {row(Link2, vi ? 'Tài khoản ngân hàng' : 'Bank accounts', () => router.push('/wallet'),
              error || !data ? undefined : t(linked ? 'profile.linked' : 'profile.notLinked'), linked)}
            <View style={[s.row, compact && { minHeight: 45, paddingVertical: 4 }, line]}>
              <Languages size={19} strokeWidth={1.65} color={theme.foreground} />
              <AppText style={[s.label, { color: theme.foreground }]}>
                {vi ? 'Ngôn ngữ' : 'Language'}
              </AppText>
              <View style={[s.segmented, { backgroundColor: theme.surfaceSecondary, borderColor: theme.border }]}>
                <Pressable
                  accessibilityLabel="Tiếng Việt"
                  accessibilityRole="button"
                  accessibilityState={{ selected: vi }}
                  onPress={() => void setLocale('vi')}
                  style={[
                    s.segmentBtn,
                    vi && [
                      s.segmentBtnActive,
                      {
                        backgroundColor: isDark ? theme.primaryLight : theme.surface,
                        borderColor: isDark ? theme.primary : theme.border,
                      },
                    ],
                  ]}
                >
                  <Text style={s.segmentFlag}>🇻🇳</Text>
                  <AppText style={[s.segmentText, { color: vi ? accent : muted, fontWeight: vi ? '700' : '500' }]}>
                    VI
                  </AppText>
                </Pressable>
                <Pressable
                  accessibilityLabel="English"
                  accessibilityRole="button"
                  accessibilityState={{ selected: !vi }}
                  onPress={() => void setLocale('en')}
                  style={[
                    s.segmentBtn,
                    !vi && [
                      s.segmentBtnActive,
                      {
                        backgroundColor: isDark ? theme.primaryLight : theme.surface,
                        borderColor: isDark ? theme.primary : theme.border,
                      },
                    ],
                  ]}
                >
                  <Text style={s.segmentFlag}>🇬🇧</Text>
                  <AppText style={[s.segmentText, { color: !vi ? accent : muted, fontWeight: !vi ? '700' : '500' }]}>
                    EN
                  </AppText>
                </Pressable>
              </View>
            </View>
            <View style={[s.row, compact && { minHeight: 45, paddingVertical: 4 }, line]}>
              {isDark ? (
                <Moon size={19} strokeWidth={1.65} color={theme.foreground} />
              ) : (
                <Sun size={19} strokeWidth={1.65} color={theme.foreground} />
              )}
              <AppText style={[s.label, { color: theme.foreground }]}>
                {vi ? 'Giao diện' : 'Appearance'}
              </AppText>
              <View style={[s.segmented, { backgroundColor: theme.surfaceSecondary, borderColor: theme.border }]}>
                <Pressable
                  accessibilityLabel={vi ? 'Giao diện sáng' : 'Light mode'}
                  accessibilityRole="button"
                  accessibilityState={{ selected: !isDark }}
                  onPress={() => setMode('light')}
                  style={[
                    s.segmentBtn,
                    !isDark && [
                      s.segmentBtnActive,
                      {
                        backgroundColor: theme.surface,
                        borderColor: theme.border,
                      },
                    ],
                  ]}
                >
                  <Sun size={14} color={!isDark ? '#F59E0B' : muted} strokeWidth={2.1} />
                  <AppText style={[s.segmentText, { color: !isDark ? theme.foreground : muted, fontWeight: !isDark ? '700' : '500' }]}>
                    {vi ? 'Sáng' : 'Light'}
                  </AppText>
                </Pressable>
                <Pressable
                  accessibilityLabel={vi ? 'Giao diện tối' : 'Dark mode'}
                  accessibilityRole="button"
                  accessibilityState={{ selected: isDark }}
                  onPress={() => setMode('dark')}
                  style={[
                    s.segmentBtn,
                    isDark && [
                      s.segmentBtnActive,
                      {
                        backgroundColor: theme.primaryLight,
                        borderColor: theme.primary,
                      },
                    ],
                  ]}
                >
                  <Moon size={14} color={isDark ? '#93C5FD' : muted} fill={isDark ? '#93C5FD' : 'transparent'} strokeWidth={2.1} />
                  <AppText style={[s.segmentText, { color: isDark ? accent : muted, fontWeight: isDark ? '700' : '500' }]}>
                    {vi ? 'Tối' : 'Dark'}
                  </AppText>
                </Pressable>
              </View>
            </View>
            <View style={[s.fontSection, line]}>
              <View style={s.fontHeaderRow}>
                <AppText style={{ fontSize: 16 }}>Aa</AppText>
                <AppText style={[s.label, { color: theme.foreground }]}>{vi ? 'Phông chữ' : 'Font'}</AppText>
                <AppText style={[s.value, { color: muted }]}>{fontName}</AppText>
              </View>
              <FontPicker showTitle={false} />
            </View>
            {row(LockKeyhole, t('profile.securitySettings'), () => router.push('/settings/security'))}
            {row(LogOut, t('profile.logout'), handleLogout)}
          </View>
          <AppText style={{ textAlign: 'center', color: muted, fontSize: 13, marginTop: 8 }}>
            {vi ? 'Bảo mật tài khoản cùng ' : 'Account security by '}<AppText style={{ fontSize: 13, color: accent, fontWeight: '700' }}>PERA</AppText>
          </AppText>
        </View>
      </ScrollView>
      <LogoutConfirmModal
        visible={showLogoutModal}
        onClose={() => setShowLogoutModal(false)}
        onConfirm={performLogout}
        loading={isLoggingOut}
        title={t('profile.logoutTitle')}
        confirmLabel={t('profile.logout')}
        cancelLabel={t('profile.cancel')}
        userName={profile?.fullName || currentUser?.fullName}
        phoneNumber={currentUser?.phoneNumber}
      />
    </View>
  );
}

const s = StyleSheet.create({
  headerRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', gap: 10 },
  closeBtn: { width: 34, height: 34, borderRadius: 17, borderWidth: 1, alignItems: 'center', justifyContent: 'center' },
  card: { borderRadius: 12, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: 14 },
  greeting: { flexDirection: 'row', alignItems: 'center', gap: 10, minHeight: 80, paddingVertical: 14 },
  badge: { width: 40, height: 40, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, minHeight: 50, paddingVertical: 8 },
  fontSection: { gap: 8, paddingVertical: 10 },
  fontHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  label: { fontSize: 14.5, fontWeight: '500', flex: 1 },
  value: { fontSize: 13, fontWeight: '600', textAlign: 'right', maxWidth: '40%' },
  segmented: { flexDirection: 'row', alignItems: 'center', borderRadius: 999, borderWidth: StyleSheet.hairlineWidth, padding: 3, gap: 2 },
  segmentBtn: { flexDirection: 'row', alignItems: 'center', justifyContent: 'center', height: 30, minWidth: 58, borderRadius: 999, paddingHorizontal: 10, gap: 4, borderWidth: StyleSheet.hairlineWidth, borderColor: 'transparent' },
  segmentBtnActive: { shadowColor: '#000', shadowOffset: { width: 0, height: 1 }, shadowOpacity: 0.08, shadowRadius: 2, elevation: 1 },
  segmentFlag: { fontSize: 14, lineHeight: 17 },
  segmentText: { fontSize: 12.5, lineHeight: 16 },
  pressed: { opacity: 0.6 },
});
