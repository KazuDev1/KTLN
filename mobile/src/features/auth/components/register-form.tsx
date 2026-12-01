import { modernBankingColors } from '@/theme/tokens';
import { zodResolver } from '@hookform/resolvers/zod';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Building2,
  Check,
  Eye,
  EyeOff,
  HandCoins,
  Landmark,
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
  Text,
  TextInput,
  View,
} from 'react-native';

import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { AppText } from '@/components/ui/app-text';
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
import { useTheme } from '@/hooks/use-theme';

const DEFAULT_VALUES: RegisterFormValues = {
  acceptedTerms: true,
  confirmPassword: 'TestClient123@',
  fullName: 'Nguyễn Quang Huy',
  password: 'TestClient123@',
  phoneNumber: '0900000001',
};

export function RegisterForm({ role }: { role: RegistrationRole }) {
  const router = useRouter();
  const theme = useTheme();
  const { t } = useI18n();

  const phoneRef = useRef<TextInput>(null);
  const passwordRef = useRef<TextInput>(null);
  const confirmPasswordRef = useRef<TextInput>(null);

  const [passwordVisible, setPasswordVisible] = useState(false);
  const [confirmPasswordVisible, setConfirmPasswordVisible] = useState(false);
  const [focusedField, setFocusedField] = useState<'fullName' | 'phoneNumber' | 'password' | 'confirmPassword' | null>(null);
  const [roleModalVisible, setRoleModalVisible] = useState(false);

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

  const { customerType } = useLocalSearchParams<{ customerType?: string }>();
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
  const isBorrower = role === 'BORROWER';
  const isBusiness = customerType === 'BUSINESS';

  const roleLabel = isBorrower
    ? isBusiness ? 'Doanh nghiệp vay' : 'Người vay cá nhân'
    : isBusiness ? 'Doanh nghiệp đầu tư' : 'Nhà đầu tư cá nhân';

  const roleTitle = isBorrower
    ? isBusiness ? 'Doanh nghiệp vay' : 'Người vay cá nhân'
    : isBusiness ? 'Doanh nghiệp đầu tư' : 'Nhà đầu tư cá nhân';

  const badgeBg = isBorrower
    ? isBusiness ? '#DBEAFE' : '#FEF3C7'
    : isBusiness ? '#EDE9FE' : '#D1FAE5';

  const badgeBorder = isBorrower
    ? isBusiness ? '#BFDBFE' : modernBankingColors.border
    : isBusiness ? '#DDD6FE' : modernBankingColors.border;

  const badgeColor = isBorrower
    ? isBusiness ? modernBankingColors.primary : modernBankingColors.warning
    : isBusiness ? modernBankingColors.primary : modernBankingColors.success;

  const renderBadgeIcon = () => {
    if (isBorrower) {
      if (isBusiness) return <Building2 color={modernBankingColors.primary} size={12} strokeWidth={2.4} />;
      return <HandCoins color={modernBankingColors.warning} size={12} strokeWidth={2.4} />;
    }
    if (isBusiness) return <Landmark color={modernBankingColors.primary} size={12} strokeWidth={2.4} />;
    return <TrendingUp color={modernBankingColors.success} size={12} strokeWidth={2.4} />;
  };

  return (
    <View style={styles.container}>
      <View style={[styles.formContent, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        <View style={styles.header}>
          <View style={styles.topMetaRow}>
            <View
              style={[
                styles.roleBadge,
                {
                  backgroundColor: badgeBg,
                  borderColor: badgeBorder,
                },
              ]}
            >
              {renderBadgeIcon()}
              <AppText
                style={[
                  styles.roleBadgeText,
                  { color: badgeColor },
                ]}
              >
                {roleLabel}
              </AppText>
            </View>

            <Pressable
              accessibilityRole="button"
              onPress={() => setRoleModalVisible(true)}
              style={styles.changeRoleButton}
            >
              <RefreshCw color={modernBankingColors.textSecondary} size={11} strokeWidth={2} />
              <AppText style={styles.changeRoleText}>Đổi vai trò</AppText>
            </Pressable>
          </View>

          <View style={styles.titleRow}>
            <AppText style={styles.title}>
              {roleTitle}
            </AppText>
            <AppText style={[styles.stepBadge, { color: theme.primaryDark }]}>
              Bước 1/2
            </AppText>
          </View>

          <View style={styles.progressBarBackground}>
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
                <AppText style={styles.label}>
                  Họ và tên <AppText style={styles.asterisk}>*</AppText>
                </AppText>
                <View
                  style={[
                    styles.inputWrapper,
                    focusedField === 'fullName' && {
                      borderColor: theme.primary,
                      borderWidth: 1.5,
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
                        : modernBankingColors.textMuted
                    }
                    size={16}
                    strokeWidth={2}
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
                    placeholderTextColor={modernBankingColors.textMuted}
                    returnKeyType="next"
                    style={styles.textInput}
                    value={field.value}
                  />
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
                <AppText style={styles.label}>
                  Số điện thoại <AppText style={styles.asterisk}>*</AppText>
                </AppText>
                <View
                  style={[
                    styles.inputWrapper,
                    focusedField === 'phoneNumber' && {
                      borderColor: theme.primary,
                      borderWidth: 1.5,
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
                        : modernBankingColors.textMuted
                    }
                    size={16}
                    strokeWidth={2}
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
                    placeholderTextColor={modernBankingColors.textMuted}
                    returnKeyType="next"
                    style={styles.textInput}
                    value={formatPhoneInputDisplay(field.value)}
                  />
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
                <AppText style={styles.label}>
                  Mật khẩu <AppText style={styles.asterisk}>*</AppText>
                </AppText>
                <View
                  style={[
                    styles.inputWrapper,
                    focusedField === 'password' && {
                      borderColor: theme.primary,
                      borderWidth: 1.5,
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
                        : modernBankingColors.textMuted
                    }
                    size={16}
                    strokeWidth={2}
                  />
                  <TextInput
                    ref={passwordRef}
                    autoCapitalize="none"
                    editable={!isSubmitting}
                    onBlur={() => {
                      field.onBlur();
                      setFocusedField(null);
                    }}
                    onChangeText={field.onChange}
                    onFocus={() => setFocusedField('password')}
                    onSubmitEditing={() => confirmPasswordRef.current?.focus()}
                    placeholder="Tạo mật khẩu (tối thiểu 12 ký tự)"
                    placeholderTextColor={modernBankingColors.textMuted}
                    returnKeyType="next"
                    secureTextEntry={!passwordVisible}
                    style={styles.textInput}
                    value={field.value}
                  />
                  <Pressable
                    accessibilityLabel={passwordVisible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    accessibilityRole="button"
                    onPress={() => setPasswordVisible(!passwordVisible)}
                    style={styles.eyeButton}
                  >
                    {passwordVisible ? (
                      <EyeOff color={modernBankingColors.textSecondary} size={17} strokeWidth={2} />
                    ) : (
                      <Eye color={modernBankingColors.textSecondary} size={17} strokeWidth={2} />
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
                <AppText style={styles.label}>
                  Xác nhận mật khẩu <AppText style={styles.asterisk}>*</AppText>
                </AppText>
                <View
                  style={[
                    styles.inputWrapper,
                    focusedField === 'confirmPassword' && {
                      borderColor: theme.primary,
                      borderWidth: 1.5,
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
                        : modernBankingColors.textMuted
                    }
                    size={16}
                    strokeWidth={2}
                  />
                  <TextInput
                    ref={confirmPasswordRef}
                    autoCapitalize="none"
                    editable={!isSubmitting}
                    onBlur={() => {
                      field.onBlur();
                      setFocusedField(null);
                    }}
                    onChangeText={field.onChange}
                    onFocus={() => setFocusedField('confirmPassword')}
                    onSubmitEditing={form.handleSubmit(submit)}
                    placeholder="Nhập lại mật khẩu"
                    placeholderTextColor={modernBankingColors.textMuted}
                    returnKeyType="done"
                    secureTextEntry={!confirmPasswordVisible}
                    style={styles.textInput}
                    value={field.value}
                  />
                  <Pressable
                    accessibilityLabel={confirmPasswordVisible ? 'Ẩn mật khẩu' : 'Hiện mật khẩu'}
                    accessibilityRole="button"
                    onPress={() => setConfirmPasswordVisible(!confirmPasswordVisible)}
                    style={styles.eyeButton}
                  >
                    {confirmPasswordVisible ? (
                      <EyeOff color={modernBankingColors.textSecondary} size={17} strokeWidth={2} />
                    ) : (
                      <Eye color={modernBankingColors.textSecondary} size={17} strokeWidth={2} />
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

        {!allRulesPassed && (
          <View style={styles.requirementsBox}>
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
                    { color: rule.passed ? modernBankingColors.success : modernBankingColors.error },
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
                    field.value && {
                      backgroundColor: theme.primary,
                      borderColor: theme.primary,
                    },
                    fieldState.error && { borderColor: modernBankingColors.error },
                  ]}
                >
                  {field.value ? (
                    <Check color={modernBankingColors.white} size={11} strokeWidth={3} />
                  ) : null}
                </View>
                <AppText style={styles.termsText}>
                  Tôi đồng ý với{' '}
                  <Text style={[styles.termsLink, { color: theme.primaryDark }]}>
                    Điều khoản
                  </Text>{' '}
                  &{' '}
                  <Text style={[styles.termsLink, { color: theme.primaryDark }]}>
                    Chính sách bảo mật
                  </Text>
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
              { backgroundColor: theme.primary },
              (!form.formState.isValid || isSubmitting) && styles.buttonDisabled,
            ]}
          >
            {isSubmitting ? (
              <ActivityIndicator color={modernBankingColors.white} size="small" />
            ) : (
              <AppText style={styles.primaryButtonText}>Tiếp tục</AppText>
            )}
          </View>
        </AnimatedPressable>

        <View style={styles.loginRow}>
          <AppText style={styles.loginPrompt}>Đã có tài khoản? </AppText>
          <Pressable
            accessibilityRole="link"
            onPress={() => router.replace('/login')}
            style={styles.linkButton}
          >
            <AppText style={[styles.loginLink, { color: theme.primaryDark }]}>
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
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
    justifyContent: 'space-between',
    width: '100%',
  },
  formContent: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    width: '100%',
  },
  header: {
    marginBottom: 12,
  },
  topMetaRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 6,
  },
  roleBadge: {
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  roleBadgeText: {
    fontSize: 13,
    fontWeight: '700',
  },
  changeRoleButton: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 3,
    paddingVertical: 2,
  },
  changeRoleText: {
    color: modernBankingColors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
  },
  titleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  title: {
    color: modernBankingColors.textPrimary,
    fontSize: 20,
    fontWeight: '700',
    lineHeight: 24,
  },
  stepBadge: {
    fontSize: 13,
    fontWeight: '700',
  },
  progressBarBackground: {
    backgroundColor: modernBankingColors.surfaceSecondary,
    borderRadius: 999,
    height: 3,
    marginTop: 8,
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
    borderRadius: 8,
    borderWidth: 1,
    marginBottom: 10,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  errorBannerText: {
    color: modernBankingColors.error,
    fontSize: 14,
    fontWeight: '500',
  },
  fields: {
    gap: 8,
  },
  fieldGroup: {
    gap: 3,
  },
  label: {
    color: modernBankingColors.textPrimary,
    fontSize: 14,
    fontWeight: '600',
  },
  asterisk: {
    color: modernBankingColors.error,
  },
  inputWrapper: {
    alignItems: 'center',
    backgroundColor: modernBankingColors.surface,
    borderColor: modernBankingColors.border,
    borderRadius: 9,
    borderWidth: 1,
    flexDirection: 'row',
    height: 43,
    paddingHorizontal: 10,
  },
  inputWrapperError: {
    borderColor: modernBankingColors.error,
  },
  textInput: {
    color: modernBankingColors.textPrimary,
    flex: 1,
    fontSize: 14,
    height: '100%',
    paddingHorizontal: 8,
    paddingVertical: 0,
  },
  eyeButton: {
    alignItems: 'center',
    height: 34,
    justifyContent: 'center',
    marginRight: -4,
    width: 34,
  },
  fieldError: {
    color: modernBankingColors.error,
    fontSize: 13,
    marginTop: 0,
  },
  requirementsBox: {
    backgroundColor: modernBankingColors.surfaceSecondary,
    borderColor: modernBankingColors.border,
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'column',
    gap: 6,
    marginTop: 9,
    paddingHorizontal: 12,
    paddingVertical: 9,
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
  dotInactive: {
    backgroundColor: modernBankingColors.disabled,
    borderRadius: 2,
    height: 3.5,
    width: 3.5,
  },
  requirementText: {
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 19,
  },
  termsContainer: {
    marginTop: 10,
  },
  termsPressable: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  checkbox: {
    alignItems: 'center',
    backgroundColor: modernBankingColors.surface,
    borderColor: modernBankingColors.border,
    borderRadius: 5,
    borderWidth: 1.5,
    height: 17,
    justifyContent: 'center',
    width: 17,
  },
  termsText: {
    color: modernBankingColors.textSecondary,
    flex: 1,
    fontSize: 14,
  },
  termsLink: {
    fontWeight: '600',
  },
  buttonWrapper: {
    marginTop: 14,
    width: '100%',
  },
  primaryButton: {
    alignItems: 'center',
    borderRadius: 9,
    flexDirection: 'row',
    gap: 6,
    height: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
    width: '100%',
  },
  buttonDisabled: {
    opacity: 0.6,
  },
  primaryButtonText: {
    color: modernBankingColors.white,
    fontSize: 14.5,
    fontWeight: '700',
  },
  loginRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 10,
    minHeight: 28,
  },
  loginPrompt: {
    color: modernBankingColors.textSecondary,
    fontSize: 14,
  },
  linkButton: {
    justifyContent: 'center',
  },
  loginLink: {
    fontSize: 14,
    fontWeight: '700',
  },
});
