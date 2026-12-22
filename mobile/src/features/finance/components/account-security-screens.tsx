import { cardLayout, modernBankingColors, typography } from '@/theme/tokens';
import { ChevronRight, Eye, EyeOff, Fingerprint, KeyRound, LockKeyhole, ShieldCheck, Smartphone } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useEffect, useState } from 'react';
import { Alert, Pressable, ScrollView, StyleSheet, Switch, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { AppButton } from '@/components/ui/app-button';
import { AppInput } from '@/components/ui/app-input';
import { AppText } from '@/components/ui/app-text';
import { GradientHeader } from '@/components/navigation/app-header';
import { ErrorMessage } from '@/components/ui/error-message';
import { accountSecurityApi } from '@/features/auth/api/account-security.api';
import { useAppTheme } from '@/theme/theme-provider';
import { useTheme } from '@/hooks/use-theme';
import { FontPicker } from '@/components/ui/font-picker';
import { useI18n } from '@/i18n/i18n-provider';
import { BiometricPromptModal } from '@/components/ui/biometric-prompt-modal';
import { biometricAuth } from '@/features/auth/services/biometric-auth';
import { getCurrentDeviceInfo } from '@/features/auth/utils/device-info';

export function SecurityScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { mode } = useAppTheme();
  const { t } = useI18n();
  const isDark = mode === 'dark';
  const dashedBorderColor = isDark ? '#4B5563' : '#9CA3AF';

  const currentDevice = getCurrentDeviceInfo({
    android: t('settings.security.devices.fallbackAndroid'),
    ios: t('settings.security.devices.fallbackIos'),
    unknown: t('settings.security.devices.fallbackUnknown'),
  });
  const [isBiometricLoginEnabled, setIsBiometricLoginEnabled] = useState(false);
  const [isBiometricAvailable, setIsBiometricAvailable] = useState(false);
  const [biometricTx, setBiometricTx] = useState(false);

  useEffect(() => {
    biometricAuth.getStatus().then((status) => {
      setIsBiometricAvailable(status.available);
      setIsBiometricLoginEnabled(status.enabled);
    });
  }, []);

  const [biometricModalVisible, setBiometricModalVisible] = useState(false);
  const [biometricEnrolling, setBiometricEnrolling] = useState(false);

  const toggleBiometricLogin = async (value: boolean) => {
    if (!isBiometricAvailable) {
      Alert.alert(
        'Không hỗ trợ',
        'Thiết bị không hỗ trợ hoặc chưa cài đặt sinh trắc học.',
      );
      return;
    }

    if (value) {
      setBiometricModalVisible(true);
    } else {
      await biometricAuth.revoke();
      setIsBiometricLoginEnabled(false);
    }
  };

  const handleConfirmBiometricEnroll = async () => {
    setBiometricEnrolling(true);
    try {
      const success = await biometricAuth.enroll();
      if (success) {
        setIsBiometricLoginEnabled(true);
      }
    } finally {
      setBiometricEnrolling(false);
      setBiometricModalVisible(false);
    }
  };

  const securityPasswordRows = [
    {
      icon: <LockKeyhole color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={16} />,
      label: t('settings.security.passwordAndPin.changePassword'),
      onPress: () => router.push('/settings/change-password'),
    },
    {
      icon: <KeyRound color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={16} />,
      label: t('settings.security.passwordAndPin.transactionPin'),
      onPress: () => router.push('/settings/transaction-pin'),
    },
    {
      icon: <ShieldCheck color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={16} />,
      label: 'Smart OTP',
      onPress: () => router.push('/settings/smart-otp'),
    },
  ];

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings'))}
        subtitle={t('settings.security.subtitle')}
        title={t('settings.security.title')}
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: cardLayout.gutter,
          paddingTop: 6,
          paddingBottom: 20,
          alignItems: 'center',
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: 520 }}>
          {/* Section 1: Mật khẩu & Mã PIN */}
          <View style={{ width: '100%', backgroundColor: theme.surface, borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth, borderRadius: cardLayout.radius, paddingHorizontal: cardLayout.inset, paddingVertical: 11 }}>
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 5,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: isDark ? 'rgba(59, 130, 246, 0.15)' : modernBankingColors.primaryLight,
                    borderRadius: 8,
                    height: 36,
                    justifyContent: 'center',
                    marginRight: 9,
                    width: 36,
                  }}
                >
                  <LockKeyhole color={isDark ? '#60A5FA' : modernBankingColors.primary} size={16} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 15.5, fontWeight: '600' }} variant="bodyStrong">
                    Mật khẩu & Mã PIN
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 2 }} variant="caption">
                    Quản lý thông tin bảo vệ tài khoản
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 2 }} />

            {securityPasswordRows.map((row, index) => (
              <View key={index}>
                <Pressable
                  accessibilityRole="button"
                  onPress={row.onPress}
                  style={({ pressed }) => ({
                    alignItems: 'center',
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    minHeight: 42,
                    paddingVertical: 5.5,
                    opacity: pressed ? 0.75 : 1,
                  })}
                >
                  <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8 }}>
                    {row.icon}
                    <AppText color="foreground" style={{ fontSize: 14.5, flexShrink: 1 }} variant="body">
                      {row.label}
                    </AppText>
                  </View>
                  <ChevronRight color={modernBankingColors.textMuted} size={16} />
                </Pressable>
                {index < securityPasswordRows.length - 1 ? (
                  <View
                    style={{
                      borderBottomColor: dashedBorderColor,
                      borderBottomWidth: 1,
                      borderStyle: 'dashed',
                    }}
                  />
                ) : null}
              </View>
            ))}
          </View>

          {/* Section 2: Sinh trắc học & Xác thực */}
          <View style={{ marginTop: 8, width: '100%', backgroundColor: theme.surface, borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth, borderRadius: cardLayout.radius, paddingHorizontal: cardLayout.inset, paddingVertical: 11 }}>
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 5,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: isDark ? 'rgba(13, 148, 136, 0.15)' : '#CCFBF1',
                    borderRadius: 8,
                    height: 36,
                    justifyContent: 'center',
                    marginRight: 9,
                    width: 36,
                  }}
                >
                  <Fingerprint color={isDark ? '#2DD4BF' : '#0D9488'} size={16} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 15.5, fontWeight: '600' }} variant="bodyStrong">
                    {t('settings.security.biometrics.title')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 2 }} variant="caption">
                    {t('settings.security.biometrics.subtitle')}
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 2 }} />

            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                minHeight: 42,
                paddingVertical: 4,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8, flex: 1 }}>
                <Fingerprint color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={16} />
                <AppText color="foreground" style={{ fontSize: 14.5, flexShrink: 1 }} variant="body">
                  {t('settings.security.biometrics.login')}
                </AppText>
              </View>
              <Switch
                trackColor={{ false: theme.border, true: theme.primary }}
                thumbColor={modernBankingColors.white}
                onValueChange={toggleBiometricLogin}
                value={isBiometricLoginEnabled}
              />
            </View>

            <View
              style={{
                borderBottomColor: dashedBorderColor,
                borderBottomWidth: 1,
                borderStyle: 'dashed',
              }}
            />

            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                minHeight: 42,
                paddingVertical: 4,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 8, flex: 1 }}>
                <ShieldCheck color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={16} />
                <AppText color="foreground" style={{ fontSize: 14.5, flexShrink: 1 }} variant="body">
                  {t('settings.security.biometrics.transaction')}
                </AppText>
              </View>
              <Switch
                trackColor={{ false: theme.border, true: theme.primary }}
                thumbColor={modernBankingColors.white}
                onValueChange={setBiometricTx}
                value={biometricTx}
              />
            </View>
          </View>

          {/* Section 3: Thiết bị & Đăng nhập */}
          <View style={{ marginTop: 8, width: '100%', backgroundColor: theme.surface, borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth, borderRadius: cardLayout.radius, paddingHorizontal: cardLayout.inset, paddingVertical: 11 }}>
            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                marginBottom: 5,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    alignItems: 'center',
                    backgroundColor: isDark ? 'rgba(99, 102, 241, 0.15)' : '#EEF2FF',
                    borderRadius: 8,
                    height: 36,
                    justifyContent: 'center',
                    marginRight: 9,
                    width: 36,
                  }}
                >
                  <Smartphone color={isDark ? '#818CF8' : '#4F46E5'} size={16} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 15.5, fontWeight: '600' }} variant="bodyStrong">
                    {t('settings.security.devices.title')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 2 }} variant="caption">
                    {t('settings.security.devices.subtitle')}
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 2 }} />

            <View
              style={{
                alignItems: 'center',
                flexDirection: 'row',
                justifyContent: 'space-between',
                minHeight: 36,
                paddingVertical: 5.5,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1, gap: 8 }}>
                <Smartphone color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={16} />
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 13.5, fontWeight: '600' }} variant="bodyStrong">
                    {currentDevice.displayName}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                    {[currentDevice.osName, currentDevice.osVersion].filter(Boolean).join(' ')} • {t('settings.security.devices.thisDevice')}
                  </AppText>
                </View>
              </View>
              <View
                style={{
                  backgroundColor: `${theme.success}18`,
                  borderColor: theme.success,
                  borderRadius: 12,
                  borderWidth: 1,
                  paddingHorizontal: 8,
                  paddingVertical: 2.5,
                }}
              >
                <AppText style={{ color: theme.success, fontSize: 12, fontWeight: '600' }} variant="caption">
                  {t('settings.security.devices.active')}
                </AppText>
              </View>
            </View>
          </View>

          <View style={{ marginTop: 8, width: '100%', backgroundColor: theme.surface, borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth, borderRadius: cardLayout.radius, paddingHorizontal: cardLayout.inset, paddingBottom: 11 }}>
            <FontPicker />
          </View>
        </View>
      </ScrollView>

      <BiometricPromptModal
        loading={biometricEnrolling}
        onClose={() => setBiometricModalVisible(false)}
        onConfirm={handleConfirmBiometricEnroll}
        visible={biometricModalVisible}
      />
    </View>
  );
}

export function ChangePasswordScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const { t } = useI18n();
  const [currentPassword, setCurrentPassword] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const [showCurrent, setShowCurrent] = useState(false);
  const [showNew, setShowNew] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);

  const renderToggle = (visible: boolean, setVisible: (v: boolean) => void) => {
    const Icon = visible ? EyeOff : Eye;
    return (
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={t(visible ? 'settings.security.changePassword.hidePassword' : 'settings.security.changePassword.showPassword')} onPress={() => setVisible(!visible)} hitSlop={8} style={{ padding: 8 }}>
        <Icon color={theme.mutedForeground} size={20} />
      </TouchableOpacity>
    );
  };

  const submit = async () => {
    if (newPassword.length < 12) return setError(t('settings.security.changePassword.errorLength'));
    if (newPassword !== confirmPassword) return setError(t('settings.security.changePassword.errorMismatch'));
    setSaving(true);
    setError(undefined);
    try {
      await accountSecurityApi.changePassword({ confirmPassword, currentPassword, newPassword });
      router.back();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('settings.security.changePassword.errorSubmit'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings/security'))}
        title={t('settings.security.changePassword.title')}
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: cardLayout.gutter,
          paddingTop: 6,
          paddingBottom: 20,
          alignItems: 'center',
        }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: 520, backgroundColor: theme.surface, borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth, borderRadius: cardLayout.radius, paddingHorizontal: cardLayout.inset, paddingVertical: 11 }}>
          <View
            style={{
              alignItems: 'center',
              flexDirection: 'row',
              justifyContent: 'space-between',
              marginBottom: 5,
            }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
              <View
                style={{
                  alignItems: 'center',
                  backgroundColor: isDark ? 'rgba(59, 130, 246, 0.15)' : modernBankingColors.primaryLight,
                  borderRadius: 10,
                  height: 36,
                  justifyContent: 'center',
                  marginRight: 9,
                  width: 36,
                }}
              >
                <LockKeyhole color={isDark ? '#60A5FA' : modernBankingColors.primary} size={18} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={{ fontSize: 15.5, fontWeight: '600' }} variant="bodyStrong">
                  {t('settings.security.changePassword.cardTitle')}
                </AppText>
                <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 2 }} variant="caption">
                  {t('settings.security.changePassword.cardSubtitle')}
                </AppText>
              </View>
            </View>
          </View>

          <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 14 }} />

          <View style={{ gap: 12 }}>
            <AppInput
              autoCapitalize="none"
              autoCorrect={false}
              editable={!saving}
              label={t('settings.security.changePassword.currentPassword')}
              onChangeText={setCurrentPassword}
              placeholder={t('settings.security.changePassword.currentPasswordPlaceholder')}
              secureTextEntry={!showCurrent}
              rightAccessory={renderToggle(showCurrent, setShowCurrent)}
              style={{ fontSize: typography.fontSize.base }}
              value={currentPassword}
            />
            <AppInput
              autoCapitalize="none"
              autoCorrect={false}
              editable={!saving}
              label={t('settings.security.changePassword.newPassword')}
              onChangeText={setNewPassword}
              placeholder={t('settings.security.changePassword.newPasswordPlaceholder')}
              secureTextEntry={!showNew}
              rightAccessory={renderToggle(showNew, setShowNew)}
              style={{ fontSize: typography.fontSize.base }}
              value={newPassword}
            />
            <AppInput
              autoCapitalize="none"
              autoCorrect={false}
              editable={!saving}
              label={t('settings.security.changePassword.confirmPassword')}
              onChangeText={setConfirmPassword}
              placeholder={t('settings.security.changePassword.confirmPasswordPlaceholder')}
              secureTextEntry={!showConfirm}
              rightAccessory={renderToggle(showConfirm, setShowConfirm)}
              style={{ fontSize: typography.fontSize.base }}
              value={confirmPassword}
            />

            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: theme.primaryLight, borderRadius: 8, padding: 12 }}>
              <ShieldCheck color={theme.primary} size={17} />
              <AppText color="mutedForeground" style={{ flex: 1, fontSize: 13, lineHeight: 19 }}>
                {t('settings.security.changePassword.safetyHint')}
              </AppText>
            </View>
            <ErrorMessage message={error} />

            <AppButton
              disabled={saving || !currentPassword || !newPassword || !confirmPassword}
              loading={saving}
              onPress={() => void submit()}
              style={{ marginTop: 8 }}
            >
              {t('settings.security.changePassword.submit')}
            </AppButton>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

export function TransactionPinScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const { t } = useI18n();
  const [currentPassword, setCurrentPassword] = useState('');
  const [pin, setPin] = useState('');
  const [confirmPin, setConfirmPin] = useState('');
  const [error, setError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const [showPassword, setShowPassword] = useState(false);
  const [showPin, setShowPin] = useState(false);
  const [showConfirmPin, setShowConfirmPin] = useState(false);

  const renderToggle = (visible: boolean, setVisible: (v: boolean) => void) => {
    const Icon = visible ? EyeOff : Eye;
    return (
      <TouchableOpacity accessibilityRole="button" accessibilityLabel={visible ? 'Ẩn nội dung' : 'Hiện nội dung'} onPress={() => setVisible(!visible)} hitSlop={8} style={{ padding: 8 }}>
        <Icon color={theme.mutedForeground} size={20} />
      </TouchableOpacity>
    );
  };

  const submit = async () => {
    if (!currentPassword) return setError(t('settings.security.changePassword.currentPasswordPlaceholder'));
    if (!/^\d{6}$/.test(pin)) return setError(t('settings.security.transactionPin.errorLength'));
    if (pin !== confirmPin) return setError(t('settings.security.transactionPin.errorMismatch'));
    setSaving(true);
    setError(undefined);
    try {
      await accountSecurityApi.setTransactionPin({ confirmPin, currentPassword, pin });
      router.back();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : t('settings.security.transactionPin.errorSubmit'));
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/settings/security'))}
        title={t('settings.security.transactionPin.title')}
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: cardLayout.gutter,
          paddingTop: 6,
          paddingBottom: 20,
          alignItems: 'center',
        }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: 520, backgroundColor: theme.surface, borderColor: theme.border, borderWidth: StyleSheet.hairlineWidth, borderRadius: cardLayout.radius, paddingHorizontal: cardLayout.inset, paddingVertical: 11 }}>
          <View
            style={{
              alignItems: 'center',
              flexDirection: 'row',
              justifyContent: 'space-between',
              marginBottom: 5,
            }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
              <View
                style={{
                  alignItems: 'center',
                  backgroundColor: isDark ? 'rgba(13, 148, 136, 0.15)' : '#CCFBF1',
                  borderRadius: 10,
                  height: 36,
                  justifyContent: 'center',
                  marginRight: 9,
                  width: 36,
                }}
              >
                <KeyRound color={isDark ? '#2DD4BF' : '#0D9488'} size={18} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={{ fontSize: 15.5, fontWeight: '600' }} variant="bodyStrong">
                  {t('settings.security.transactionPin.cardTitle')}
                </AppText>
                <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 2 }} variant="caption">
                  {t('settings.security.transactionPin.cardSubtitle')}
                </AppText>
              </View>
            </View>
          </View>

          <View style={{ borderBottomColor: theme.border, borderBottomWidth: StyleSheet.hairlineWidth, marginBottom: 14 }} />

          <View style={{ gap: 12 }}>
            <AppInput
              label={t('settings.security.changePassword.currentPassword')}
              autoCapitalize="none"
              autoCorrect={false}
              editable={!saving}
              onChangeText={setCurrentPassword}
              placeholder={t('settings.security.changePassword.currentPasswordPlaceholder')}
              secureTextEntry={!showPassword}
              rightAccessory={renderToggle(showPassword, setShowPassword)}
              style={{ fontSize: typography.fontSize.base }}
              value={currentPassword}
            />
            <AppInput
              keyboardType="number-pad"
              label={t('settings.security.transactionPin.newPin')}
              maxLength={6}
              editable={!saving}
              onChangeText={(value) => setPin(value.replace(/\D/g, ''))}
              placeholder={t('settings.security.transactionPin.newPinPlaceholder')}
              secureTextEntry={!showPin}
              rightAccessory={renderToggle(showPin, setShowPin)}
              style={{ fontSize: typography.fontSize.base }}
              value={pin}
            />
            <AppInput
              keyboardType="number-pad"
              label={t('settings.security.transactionPin.confirmPin')}
              maxLength={6}
              editable={!saving}
              onChangeText={(value) => setConfirmPin(value.replace(/\D/g, ''))}
              placeholder={t('settings.security.transactionPin.confirmPinPlaceholder')}
              secureTextEntry={!showConfirmPin}
              rightAccessory={renderToggle(showConfirmPin, setShowConfirmPin)}
              style={{ fontSize: typography.fontSize.base }}
              value={confirmPin}
            />

            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, backgroundColor: theme.primaryLight, borderRadius: 8, padding: 12 }}>
              <ShieldCheck color={theme.primary} size={17} />
              <AppText color="mutedForeground" style={{ flex: 1, fontSize: 13, lineHeight: 19 }}>
                {t('settings.security.transactionPin.safetyHint')}
              </AppText>
            </View>
            <ErrorMessage message={error} />

            <AppButton
              disabled={saving || !currentPassword || pin.length !== 6 || confirmPin.length !== 6}
              loading={saving}
              onPress={() => void submit()}
              style={{ marginTop: 8 }}
            >
              {t('settings.security.transactionPin.submit')}
            </AppButton>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
