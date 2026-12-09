import { modernBankingColors } from '@/theme/tokens';
import { zodResolver } from '@hookform/resolvers/zod';
import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  Check,
  CheckCircle2,
  Eye,
  EyeOff,
  HandCoins,
  LockKeyhole,
  Phone,
  RefreshCw,
  ShieldCheck,
  TrendingUp,
  UserRound,
  X,
} from 'lucide-react-native';
import { useEffect, useMemo, useRef, useState } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';

import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { AppText } from '@/components/ui/app-text';
import { AuthLegalModal, type AuthLegalTab } from '@/features/auth/components/auth-legal-modal';
import { RegistrationRoleModal } from '@/features/auth/components/registration-role-modal';
import { authService } from '@/features/auth/api/auth.api';
import {
createRegisterSchema,
RegisterFormValues,
RegisterSubmitValues,
} from '@/features/auth/schemas/register.schema';
import { useRegistrationStore } from '@/features/auth/stores/registration.store';
import { formatPhoneInputDisplay, sanitizePhoneInput } from '@/features/auth/utils/normalize-phone-number';
import { getOtpErrorMessage } from '@/features/auth/utils/otp-error-message';
import type { RegistrationRole } from '@/features/auth/types/auth.types';
import { useI18n } from '@/i18n/i18n-provider';
import { useAppTheme } from '@/theme/theme-provider';

const DEFAULT_VALUES: RegisterFormValues = {
  acceptedTerms: true,
  confirmPassword: 'TestClient123@',
  fullName: 'Nguyễn Quang Huy',
  password: 'TestClient123@',
  phoneNumber: '0900000001',
};

export function RegisterForm({ role }: { role: RegistrationRole }) {
  const router = useRouter();
  const { theme, isDark } = useAppTheme();
  const { t } = useI18n();

  const phoneRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const confirmPasswordRef = useRef<TextInput>(null);

  const [passwordVisible, setPasswordVisible] = useState(false);
  const [confirmPasswordVisible, setConfirmPasswordVisible] = useState(false);
  const [focusedField, setFocusedField] = useState<'fullName' | 'phoneNumber' | 'password' | 'confirmPassword' | null>(null);
  const [roleModalVisible, setRoleModalVisible] = useState(false);
  const [legalTab, setLegalTab] = useState<AuthLegalTab | null>(null);
  const [rulesExpanded, setRulesExpanded] = useState(false);

  const setPhoneNumber = useRegistrationStore((state) => state.setPhoneNumber);
  const setRegistrationDraft = useRegistrationStore((state) => state.setRegistrationDraft);
  const markOtpSent = useRegistrationStore((state) => state.markOtpSent);
  const setOtpError = useRegistrationStore((state) => state.setOtpError);

  const schema = useMemo(() => createRegisterSchema(t), [t]);
  const form = useForm<RegisterFormValues, unknown, RegisterSubmitValues>({
    defaultValues: DEFAULT_VALUES,
    mode: 'onChange',
    resolver: zodResolver(schema),
  });

  useEffect(() => {
    void form.trigger();
  }, [form]);

  const password = form.watch('password') || '';
  const confirmPassword = form.watch('confirmPassword') || '';
  const isSubmitting = form.formState.isSubmitting;

  async function submit(values: RegisterSubmitValues) {
    form.clearErrors('root');
    setOtpError(null);
    try {
      await authService.sendRegistrationOtp(values.phoneNumber);
      setPhoneNumber(values.phoneNumber);
      setRegistrationDraft({
        acceptedTerms: values.acceptedTerms,
        fullName: values.fullName,
        password: values.password,
        phoneNumber: values.phoneNumber,
        role,
      });
      markOtpSent(60);
      router.push('/otp-verification?flow=registration');
    } catch (error) {
      form.setError('root', { message: getOtpErrorMessage(error) });
    }
  }

  const passwordRules = useMemo(
    () => [
      {
        id: 'length',
        label: 'Tối thiểu 12 ký tự',
        passed: password.length >= 12,
      },
      {
        id: 'uppercase',
        label: 'Chứa ít nhất 1 chữ cái in hoa (A-Z)',
        passed: /[A-Z]/.test(password),
      },
      {
        id: 'lowercase',
        label: 'Chứa ít nhất 1 chữ cái in thường (a-z)',
        passed: /[a-z]/.test(password),
      },
      {
        id: 'number',
        label: 'Chứa ít nhất 1 chữ số (0-9)',
        passed: /[0-9]/.test(password),
      },
      {
        id: 'special',
        label: 'Chứa ít nhất 1 ký tự đặc biệt (!@#$%^&*)',
        passed: /[^A-Za-z0-9]/.test(password),
      },
      {
        id: 'match',
        label: 'Mật khẩu xác nhận trùng khớp',
        passed: confirmPassword.length > 0 && password === confirmPassword,
      },
    ],
    [password, confirmPassword],
  );
  const allRulesPassed = useMemo(
    () => passwordRules.every((rule) => rule.passed),
    [passwordRules],
  );
  const passedRuleCount = useMemo(
    () => passwordRules.filter((rule) => rule.passed).length,
    [passwordRules],
  );
  const shouldCollapsePasswordHelp =
    password.length > 0 &&
    allRulesPassed &&
    focusedField !== 'password' &&
    focusedField !== 'confirmPassword' &&
    !rulesExpanded;

  function handleBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/welcome');
    }
  }
  const isBorrower = role === 'BORROWER';

  const roleTitle = isBorrower ? 'Người vay cá nhân' : 'Nhà đầu tư cá nhân';

  const badgeBg = isBorrower ? '#FEF3C7' : '#D1FAE5';
  const badgeBorder = modernBankingColors.border;
  const badgeColor = isBorrower
    ? modernBankingColors.warning
    : modernBankingColors.success;

  const renderBadgeIcon = () => {
    if (isBorrower) {
      return <HandCoins color={modernBankingColors.warning} size={12} strokeWidth={2.4} />;
    }
    return <TrendingUp color={modernBankingColors.success} size={12} strokeWidth={2.4} />;
  };

  return (
    <View style={styles.container}>
      <View style={styles.formContent}>
        <View style={styles.header}>
          <View style={styles.titleRow}>
            <Pressable
              accessibilityLabel="Quay lại"
              accessibilityRole="button"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              onPress={handleBack}
              style={({ pressed }) => [styles.backButton, { opacity: pressed ? 0.65 : 1 }]}
            >
              <ArrowLeft color={theme.foreground} size={22} strokeWidth={2} />
            </Pressable>
            <AppText style={[styles.title, { color: theme.foreground }]}>
              Đăng ký tài khoản
            </AppText>
            <AppText style={[styles.stepBadge, { color: theme.primary }]}>
              Bước 1/2
            </AppText>
          </View>

          <AppText style={[styles.subtitle, { color: theme.mutedForeground }]}>
            Điền thông tin để tạo tài khoản và xác thực OTP qua số điện thoại.
          </AppText>

          <View style={styles.topMetaRow}>
            <View
              style={[
                styles.roleBadge,
                {
                  backgroundColor: isDark ? `${badgeColor}20` : badgeBg,
                  borderColor: isDark ? `${badgeColor}45` : badgeBorder,
                },
              ]}
            >
              {renderBadgeIcon()}
              <AppText
                numberOfLines={1}
                style={[
                  styles.roleBadgeText,
                  { color: badgeColor },
                ]}
              >
                {roleTitle}
              </AppText>
            </View>

            <Pressable
              accessibilityRole="button"
              hitSlop={8}
              onPress={() => setRoleModalVisible(true)}
              style={({ pressed }) => [styles.changeRoleButton, { opacity: pressed ? 0.7 : 1 }]}
            >
              <RefreshCw color={theme.primary} size={12} strokeWidth={2.2} />
              <AppText style={[styles.changeRoleText, { color: theme.primary }]}>
                Đổi vai trò
              </AppText>
            </Pressable>
          </View>

          <View style={[styles.progressBarBackground, { backgroundColor: theme.border }]}>
            <View
              style={[
                styles.progressBarFill,
                {
                  backgroundColor: theme.primary,
                  width: '50%',
                },
              ]}
            />
          </View>
        </View>

        {form.formState.errors.root?.message ? (
          <View style={styles.errorBanner}>
            <AppText style={styles.errorBannerText}>
              {form.formState.errors.root.message}
            </AppText>
          </View>
        ) : null}

        <View style={styles.fields}>
          <Controller
            control={form.control}
            name="fullName"
            render={({ field, fieldState }) => (
              <View style={styles.fieldGroup}>
                <AppText style={[styles.label, { color: theme.foreground }]}>
                  Họ và tên <AppText style={styles.asterisk}>*</AppText>
                </AppText>
                <View
                  style={[
                    styles.inputWrapper,
                    {
                      backgroundColor: theme.input,
                      borderColor: focusedField === 'fullName' ? theme.focusRing : theme.border,
                      borderWidth: focusedField === 'fullName' ? 1.5 : 1,
                    },
                    fieldState.error && styles.inputWrapperError,
                  ]}
                >
                  <UserRound
                    color={
                      focusedField === 'fullName'
                        ? theme.primary
                        : fieldState.error
                        ? modernBankingColors.error
                        : theme.mutedForeground
                    }
                    size={17}
                    strokeWidth={1.9}
                  />
                  <TextInput
                    autoCapitalize="words"
                    editable={!isSubmitting}
                    onBlur={() => {
                      field.onBlur();
                      setFocusedField(null);
                    }}
                    onChangeText={field.onChange}
                    onFocus={() => setFocusedField('fullName')}
                    onSubmitEditing={() => phoneRef.current?.focus()}
                    placeholder="Nhập họ và tên đầy đủ"
                    placeholderTextColor={theme.placeholder}
                    returnKeyType="next"
                    style={[styles.textInput, { color: theme.foreground }]}
                    value={field.value}
                  />
                  {field.value && !fieldState.error ? (
                    <CheckCircle2 color={theme.success} size={17} strokeWidth={2.2} />
                  ) : null}
                </View>
                {fieldState.error?.message ? (
                  <AppText style={styles.fieldError}>{fieldState.error.message}</AppText>
                ) : null}
              </View>
            )}
          />

          <Controller
            control={form.control}
            name="phoneNumber"
            render={({ field, fieldState }) => (
              <View style={styles.fieldGroup}>
                <AppText style={[styles.label, { color: theme.foreground }]}>
                  Số điện thoại <AppText style={styles.asterisk}>*</AppText>
                </AppText>
                <View
                  style={[
                    styles.inputWrapper,
                    {
                      backgroundColor: theme.input,
                      borderColor: focusedField === 'phoneNumber' ? theme.focusRing : theme.border,
                      borderWidth: focusedField === 'phoneNumber' ? 1.5 : 1,
                    },
                    fieldState.error && styles.inputWrapperError,
                  ]}
                >
                  <Phone
                    color={
                      focusedField === 'phoneNumber'
                        ? theme.primary
                        : fieldState.error
                        ? modernBankingColors.error
                        : theme.mutedForeground
                    }
                    size={17}
                    strokeWidth={1.9}
                  />
                  <TextInput
                    ref={phoneRef}
                    editable={!isSubmitting}
                    keyboardType="phone-pad"
                    onBlur={() => {
                      field.onBlur();
                      setFocusedField(null);
                    }}
                    onChangeText={(text) => field.onChange(sanitizePhoneInput(text))}
                    onFocus={() => setFocusedField('phoneNumber')}
                    onSubmitEditing={() => passwordRef.current?.focus()}
                    placeholder="Nhập số điện thoại"
                    placeholderTextColor={theme.placeholder}
                    returnKeyType="next"
                    style={[styles.textInput, { color: theme.foreground }]}
                    value={formatPhoneInputDisplay(field.value)}
                  />
                  {field.value && !fieldState.error ? (
                    <CheckCircle2 color={theme.success} size={17} strokeWidth={2.2} />
                  ) : null}
                </View>
                {fieldState.error?.message ? (
                  <AppText style={styles.fieldError}>{fieldState.error.message}</AppText>
                ) : null}
              </View>
            )}
          />

          <Controller
            control={form.control}
            name="password"
            render={({ field, fieldState }) => (
              <View style={styles.fieldGroup}>
                <AppText style={[styles.label, { color: theme.foreground }]}>
                  Mật khẩu <AppText style={styles.asterisk}>*</AppText>
                </AppText>
                <View
                  style={[
                    styles.inputWrapper,
                    {
                      backgroundColor: theme.input,
                      borderColor: focusedField === 'password' ? theme.focusRing : theme.border,
                      borderWidth: focusedField === 'password' ? 1.5 : 1,
                    },
                    fieldState.error && styles.inputWrapperError,
                  ]}
                >
                  <LockKeyhole
                    color={
                      focusedField === 'password'
                        ? theme.primary
                        : fieldState.error
                        ? modernBankingColors.error
                        : theme.mutedForeground
                    }
                    size={17}
                    strokeWidth={1.9}
                  />
                  <TextInput
                    ref={passwordRef}
                    autoCapitalize="none"
                    editable={!isSubmitting}
                    onBlur={() => {
                      field.onBlur();
                      setFocusedField(null);
                    }}
                    onChangeText={(val) => {
                      setRulesExpanded(false);
                      field.onChange(val);
                    }}
                    onFocus={() => {
                      setRulesExpanded(false);
                      setFocusedField('password');
                    }}
                    onSubmitEditing={() => confirmPasswordRef.current?.focus()}
                    placeholder="Tạo mật khẩu (tối thiểu 12 ký tự)"
                    placeholderTextColor={theme.placeholder}
                    returnKeyType="next"
                    secureTextEntry={!passwordVisible}
                    style={[styles.textInput, { color: theme.foreground }]}
                    value={field.value}
                  />
                  <Pressable
                    accessibilityLabel={passwordVisible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    accessibilityRole="button"
                    onPress={() => setPasswordVisible(!passwordVisible)}
                    style={styles.eyeButton}
                  >
                    {passwordVisible ? (
                      <EyeOff color={theme.mutedForeground} size={18} strokeWidth={1.9} />
                    ) : (
                      <Eye color={theme.mutedForeground} size={18} strokeWidth={1.9} />
                    )}
                  </Pressable>
                </View>
                {fieldState.error?.message ? (
                  <AppText style={styles.fieldError}>{fieldState.error.message}</AppText>
                ) : null}
              </View>
            )}
          />

          <Controller
            control={form.control}
            name="confirmPassword"
            render={({ field, fieldState }) => (
              <View style={styles.fieldGroup}>
                <AppText style={[styles.label, { color: theme.foreground }]}>
                  Xác nhận mật khẩu <AppText style={styles.asterisk}>*</AppText>
                </AppText>
                <View
                  style={[
                    styles.inputWrapper,
                    {
                      backgroundColor: theme.input,
                      borderColor: focusedField === 'confirmPassword' ? theme.focusRing : theme.border,
                      borderWidth: focusedField === 'confirmPassword' ? 1.5 : 1,
                    },
                    fieldState.error && styles.inputWrapperError,
                  ]}
                >
                  <ShieldCheck
                    color={
                      focusedField === 'confirmPassword'
                        ? theme.primary
                        : fieldState.error
                        ? modernBankingColors.error
                        : theme.mutedForeground
                    }
                    size={17}
                    strokeWidth={1.9}
                  />
                  <TextInput
                    ref={confirmPasswordRef}
                    autoCapitalize="none"
                    editable={!isSubmitting}
                    onBlur={() => {
                      field.onBlur();
                      setFocusedField(null);
                    }}
                    onChangeText={(val) => {
                      setRulesExpanded(false);
                      field.onChange(val);
                    }}
                    onFocus={() => {
                      setRulesExpanded(false);
                      setFocusedField('confirmPassword');
                    }}
                    onSubmitEditing={form.handleSubmit(submit)}
                    placeholder="Nhập lại mật khẩu"
                    placeholderTextColor={theme.placeholder}
                    returnKeyType="done"
                    secureTextEntry={!confirmPasswordVisible}
                    style={[styles.textInput, { color: theme.foreground }]}
                    value={field.value}
                  />
                  <Pressable
                    accessibilityLabel={confirmPasswordVisible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    accessibilityRole="button"
                    onPress={() => setConfirmPasswordVisible(!confirmPasswordVisible)}
                    style={styles.eyeButton}
                  >
                    {confirmPasswordVisible ? (
                      <EyeOff color={theme.mutedForeground} size={18} strokeWidth={1.9} />
                    ) : (
                      <Eye color={theme.mutedForeground} size={18} strokeWidth={1.9} />
                    )}
                  </Pressable>
                </View>
                {fieldState.error?.message ? (
                  <AppText style={styles.fieldError}>{fieldState.error.message}</AppText>
                ) : null}
              </View>
            )}
          />
        </View>

        {shouldCollapsePasswordHelp ? (
          <Pressable
            accessibilityRole="button"
            onPress={() => setRulesExpanded(true)}
            style={[styles.compactStrengthRow, { backgroundColor: isDark ? 'rgba(34, 197, 94, 0.12)' : modernBankingColors.successBackground, borderColor: isDark ? 'rgba(34, 197, 94, 0.25)' : '#BBF7D0' }]}
          >
            <CheckCircle2 color={theme.success} size={15} strokeWidth={2.2} />
            <AppText style={[styles.compactStrengthText, { color: theme.success }]}>
              Mật khẩu đạt đủ 6/6 điều kiện bảo mật · Xem
            </AppText>
          </Pressable>
        ) : (
          <View style={[styles.requirementsBox, { backgroundColor: theme.input, borderColor: theme.border }]}>
            <View style={styles.strengthHeader}>
              <AppText style={[styles.strengthTitle, { color: theme.mutedForeground }]}>
                Độ mạnh mật khẩu:
              </AppText>
              <AppText
                style={[
                  styles.strengthBadge,
                  { color: allRulesPassed ? theme.success : modernBankingColors.warning },
                ]}
              >
                {passedRuleCount}/{passwordRules.length} tiêu chí
              </AppText>
            </View>
            <View style={[styles.strengthTrack, { backgroundColor: theme.border }]}>
              <View
                style={[
                  styles.strengthFill,
                  {
                    backgroundColor: allRulesPassed ? theme.success : theme.primary,
                    width: `${Math.round((passedRuleCount / passwordRules.length) * 100)}%`,
                  },
                ]}
              />
            </View>
            {passwordRules.map((rule) => (
              <View key={rule.id} style={styles.requirementRow}>
                <View
                  style={[
                    styles.requirementDot,
                    { backgroundColor: rule.passed ? modernBankingColors.success : modernBankingColors.error },
                  ]}
                >
                  {rule.passed ? (
                    <Check color={modernBankingColors.white} size={9} strokeWidth={3} />
                  ) : (
                    <X color={modernBankingColors.white} size={9} strokeWidth={3} />
                  )}
                </View>
                <AppText
                  style={[
                    styles.requirementText,
                    { color: rule.passed ? modernBankingColors.success : theme.mutedForeground },
                  ]}
                >
                  {rule.label}
                </AppText>
              </View>
            ))}
          </View>
        )}

        <Controller
          control={form.control}
          name="acceptedTerms"
          render={({ field, fieldState }) => (
            <View style={styles.termsContainer}>
              <Pressable
                accessibilityRole="checkbox"
                accessibilityState={{ checked: field.value }}
                disabled={isSubmitting}
                onPress={() => field.onChange(!field.value)}
                style={styles.termsPressable}
              >
                <View
                  style={[
                    styles.checkbox,
                    {
                      backgroundColor: field.value ? theme.primary : theme.surface,
                      borderColor: field.value ? theme.primary : theme.border,
                    },
                    fieldState.error && { borderColor: modernBankingColors.error },
                  ]}
                >
                  {field.value ? (
                    <Check color={modernBankingColors.white} size={11} strokeWidth={3} />
                  ) : null}
                </View>
                <AppText style={[styles.termsText, { color: theme.mutedForeground }]}>
                  Tôi đồng ý với{' '}
                  <AppText
                    onPress={() => setLegalTab('terms')}
                    style={[styles.termsLink, { color: theme.primary }]}
                  >
                    Điều khoản sử dụng
                  </AppText>{' '}
                  &{' '}
                  <AppText
                    onPress={() => setLegalTab('privacy')}
                    style={[styles.termsLink, { color: theme.primary }]}
                  >
                    Chính sách bảo mật
                  </AppText>
                </AppText>
              </Pressable>
              {fieldState.error?.message ? (
                <AppText style={styles.fieldError}>{fieldState.error.message}</AppText>
              ) : null}
            </View>
          )}
        />

        <AnimatedPressable
          accessibilityRole="button"
          disabled={!form.formState.isValid || isSubmitting}
          onPress={form.handleSubmit(submit)}
          scaleTo={0.98}
          style={styles.buttonWrapper}
        >
          <View
            style={[
              styles.primaryButton,
              {
                backgroundColor:
                  form.formState.isValid && !isSubmitting ? theme.primaryButton : theme.disabled,
              },
            ]}
          >
            {isSubmitting ? (
              <ActivityIndicator color={modernBankingColors.white} size="small" />
            ) : (
              <AppText
                style={[
                  styles.primaryButtonText,
                  {
                    color:
                      form.formState.isValid && !isSubmitting
                        ? theme.primaryForeground
                        : theme.disabledForeground,
                  },
                ]}
              >
                Tiếp tục
              </AppText>
            )}
          </View>
        </AnimatedPressable>

        <View style={styles.loginRow}>
          <AppText style={[styles.loginPrompt, { color: theme.mutedForeground }]}>
            Đã có tài khoản?{' '}
          </AppText>
          <Pressable
            accessibilityRole="link"
            onPress={() => router.replace('/login')}
            style={styles.linkButton}
          >
            <AppText style={[styles.loginLink, { color: theme.primary }]}>
              Đăng nhập
            </AppText>
          </Pressable>
        </View>
      </View>

      <RegistrationRoleModal
        onClose={() => setRoleModalVisible(false)}
        onSelectRole={(selectedRole, selectedCustomerType) => {
          setRoleModalVisible(false);
          const baseRoute = selectedRole === 'BORROWER' ? '/register/borrower' : '/register/investor';
          router.replace(`${baseRoute}?customerType=${selectedCustomerType}`);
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
  container: {
    flex: 1,
    width: '100%',
  },
  formContent: {
    width: '100%',
  },
  header: {
    marginBottom: 18,
  },
  titleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    marginBottom: 6,
  },
  backButton: {
    alignItems: 'center',
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    marginLeft: -8,
    width: 36,
  },
  title: {
    flex: 1,
    flexShrink: 1,
    fontSize: 21,
    fontWeight: '700',
    lineHeight: 28,
    minWidth: 0,
  },
  stepBadge: {
    flexShrink: 0,
    fontSize: 12.5,
    fontWeight: '700',
    lineHeight: 18,
  },
  subtitle: {
    fontSize: 13.5,
    lineHeight: 20,
    marginBottom: 12,
  },
  topMetaRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  roleBadge: {
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 4,
  },
  roleBadgeText: {
    flexShrink: 1,
    fontSize: 11.5,
    fontWeight: '700',
    lineHeight: 16,
  },
  changeRoleButton: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 4,
    paddingVertical: 4,
  },
  changeRoleText: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 18,
  },
  progressBarBackground: {
    borderRadius: 999,
    height: 3,
    overflow: 'hidden',
    width: '100%',
  },
  progressBarFill: {
    borderRadius: 999,
    height: '100%',
  },
  errorBanner: {
    backgroundColor: modernBankingColors.errorBackground,
    borderColor: modernBankingColors.border,
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  errorBannerText: {
    color: modernBankingColors.error,
    fontSize: 13.5,
    fontWeight: '500',
    lineHeight: 19,
  },
  fields: {
    gap: 14,
  },
  fieldGroup: {
    gap: 6,
  },
  label: {
    fontSize: 13.5,
    fontWeight: '600',
    lineHeight: 20,
  },
  asterisk: {
    color: modernBankingColors.error,
  },
  inputWrapper: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    minHeight: 48,
    paddingHorizontal: 12,
  },
  inputWrapperError: {
    borderColor: modernBankingColors.error,
  },
  textInput: {
    flex: 1,
    fontSize: 14,
    minHeight: 46,
    paddingHorizontal: 10,
    paddingVertical: 0,
  },
  eyeButton: {
    alignItems: 'center',
    height: 44,
    justifyContent: 'center',
    marginRight: -4,
    width: 40,
  },
  fieldError: {
    color: modernBankingColors.error,
    fontSize: 12,
    lineHeight: 17,
    marginTop: 1,
  },
  compactStrengthRow: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    marginTop: 14,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  compactStrengthText: {
    flex: 1,
    flexShrink: 1,
    fontSize: 12.5,
    fontWeight: '600',
    lineHeight: 18,
  },
  requirementsBox: {
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'column',
    gap: 6,
    marginTop: 14,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  strengthHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 2,
  },
  strengthTitle: {
    fontSize: 12,
    fontWeight: '500',
    lineHeight: 16,
  },
  strengthBadge: {
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 16,
  },
  strengthTrack: {
    borderRadius: 999,
    height: 3,
    marginBottom: 4,
    overflow: 'hidden',
    width: '100%',
  },
  strengthFill: {
    borderRadius: 999,
    height: '100%',
  },
  requirementRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  requirementDot: {
    alignItems: 'center',
    borderRadius: 7.5,
    height: 15,
    justifyContent: 'center',
    width: 15,
  },
  requirementText: {
    flex: 1,
    flexShrink: 1,
    fontSize: 12.5,
    fontWeight: '500',
    lineHeight: 18,
  },
  termsContainer: {
    marginTop: 16,
  },
  termsPressable: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  checkbox: {
    alignItems: 'center',
    borderRadius: 5,
    borderWidth: 1.5,
    height: 19,
    justifyContent: 'center',
    width: 19,
  },
  termsText: {
    flex: 1,
    flexShrink: 1,
    fontSize: 13,
    lineHeight: 19,
  },
  termsLink: {
    fontSize: 13,
    fontWeight: '600',
    lineHeight: 19,
  },
  buttonWrapper: {
    marginTop: 18,
    width: '100%',
  },
  primaryButton: {
    alignItems: 'center',
    borderRadius: 10,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 16,
    paddingVertical: 12,
    width: '100%',
  },
  primaryButtonText: {
    flexShrink: 1,
    fontSize: 14.5,
    fontWeight: '700',
    lineHeight: 20,
    textAlign: 'center',
  },
  loginRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 16,
    minHeight: 28,
  },
  loginPrompt: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  linkButton: {
    justifyContent: 'center',
  },
  loginLink: {
    fontSize: 13.5,
    fontWeight: '700',
    lineHeight: 20,
  },
});
