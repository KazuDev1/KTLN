import { modernBankingColors, radii, spacing } from '@/theme/tokens';
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  View,
} from 'react-native';
import { Briefcase, Building, Calendar, Check, CheckCircle2, CircleAlert, CircleDollarSign, Compass, Contact, Home, Landmark, Minus, Plus, ShieldCheck, Sparkles, TrendingUp, WalletCards, X } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import { IosSpokesSpinner } from '@/components/ui/smooth-refresh-header';
import { GradientHeader } from '@/features/finance/components/account-screens';
import {
  borrowerProfileApi,
  type BorrowerRiskProfile,
  type HomeOwnership,
} from '@/features/profile/api/borrower-profile.api';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { useEkycStore } from '@/features/ekyc/stores/ekyc.store';
import { useI18n } from '@/i18n';
import type { Locale } from '@/i18n/types';
import { formatLocaleDate } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';

type FieldErrors = Partial<Record<'monthlyIncome' | 'homeOwnership' | 'employmentLengthYears', string>>;

function digitsOnly(value: string) {
  return value.replace(/[^0-9]/g, '');
}

function formatVnd(value: string, locale: Locale) {
  if (!value) return '';
  return new Intl.NumberFormat(locale === 'vi' ? 'vi-VN' : 'en-US').format(Number(value));
}

function parseRawIncome(value: unknown): string {
  if (value == null) return '';
  if (typeof value === 'object' && value !== null && '$numberDecimal' in value) {
    const num = Number((value as { $numberDecimal: string }).$numberDecimal);
    return Number.isFinite(num) ? String(Math.round(num)) : '';
  }
  const num = Number(value);
  if (!Number.isFinite(num)) return '';
  return String(Math.round(num));
}

function formatDate(val: string | null | undefined, locale: Locale) {
  if (!val) return '';
  const trimmed = val.trim();
  const formatted = formatLocaleDate(trimmed, locale);
  return formatted === '—' ? trimmed : formatted;
}

const INCOME_PRESETS = [
  { label: '10 triệu', value: '10000000' },
  { label: '15 triệu', value: '15000000' },
  { label: '25 triệu', value: '25000000' },
  { label: '40 triệu', value: '40000000' },
  { label: '60 triệu', value: '60000000' },
];

const EMPLOYMENT_PRESETS = [
  { label: '< 1 năm', value: 0 },
  { label: '1 - 2 năm', value: 2 },
  { label: '3 - 5 năm', value: 4 },
  { label: '5 - 10 năm', value: 7 },
  { label: '> 10 năm', value: 10 },
];

export function FinancialRiskProfileScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const insets = useSafeAreaInsets();
  const { locale, t } = useI18n();

  const currentUser = useAuthStore((state) => state.currentUser);
  const ekycProfile = useEkycStore((state) => state.profile);
  const isBorrower = currentUser?.role === 'borrower';

  const dashedBorderColor = isDark ? 'rgba(255, 255, 255, 0.18)' : modernBankingColors.border;

  const [profile, setProfile] = useState<BorrowerRiskProfile | null>(null);
  const [monthlyIncome, setMonthlyIncome] = useState('');
  const [homeOwnership, setHomeOwnership] = useState<HomeOwnership | ''>('');
  const [employmentLengthYears, setEmploymentLengthYears] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const applyProfile = useCallback((next: BorrowerRiskProfile) => {
    setProfile(next);
    setMonthlyIncome(parseRawIncome(next.monthlyIncome));
    setHomeOwnership(next.homeOwnership ?? '');
    setEmploymentLengthYears(next.employmentLengthYears == null ? '' : String(next.employmentLengthYears));
  }, []);

  const loadProfile = useCallback(async () => {
    if (!isBorrower) {
      setLoading(false);
      return;
    }

    setLoading(true);
    setApiError(null);
    try {
      const data = await borrowerProfileApi.get();
      applyProfile(data);
    } catch (error) {
      setApiError(error instanceof Error ? error.message : t('riskProfile.loadError'));
    } finally {
      setLoading(false);
    }
  }, [applyProfile, isBorrower, t]);

  useEffect(() => {
    if (currentUser && !isBorrower) {
      router.replace('/profile');
    }
  }, [currentUser, isBorrower, router]);

  useFocusEffect(
    useCallback(() => {
      void loadProfile();
    }, [loadProfile]),
  );

  const homeOwnershipOptions = useMemo(
    () => [
      {
        icon: Home,
        label: t('riskProfile.homeOwnership.own'),
        value: 'OWN' as HomeOwnership,
      },
      {
        icon: Building,
        label: t('riskProfile.homeOwnership.rent'),
        value: 'RENT' as HomeOwnership,
      },
      {
        icon: Landmark,
        label: t('riskProfile.homeOwnership.mortgage'),
        value: 'MORTGAGE' as HomeOwnership,
      },
      {
        icon: Compass,
        label: t('riskProfile.homeOwnership.other'),
        value: 'OTHER' as HomeOwnership,
      },
    ],
    [t],
  );

  const isIncomeValid = Number(monthlyIncome) > 0;
  const isHousingValid = Boolean(homeOwnership);
  const isEmploymentValid = employmentLengthYears !== '' && Number(employmentLengthYears) >= 0;

  const completedCount = (isIncomeValid ? 1 : 0) + (isHousingValid ? 1 : 0) + (isEmploymentValid ? 1 : 0);
  const completionPercentage = Math.round((completedCount / 3) * 100);
  const isAllComplete = completedCount === 3;

  const handleAdjustEmployment = (delta: number) => {
    const current = Number(employmentLengthYears) || 0;
    const next = Math.max(0, Math.min(60, current + delta));
    setEmploymentLengthYears(String(next));
    if (errors.employmentLengthYears) {
      setErrors((prev) => ({ ...prev, employmentLengthYears: undefined }));
    }
  };

  const handleSelectIncomePreset = (val: string) => {
    setMonthlyIncome(val);
    if (errors.monthlyIncome) {
      setErrors((prev) => ({ ...prev, monthlyIncome: undefined }));
    }
  };

  const handleSelectEmploymentPreset = (val: number) => {
    setEmploymentLengthYears(String(val));
    if (errors.employmentLengthYears) {
      setErrors((prev) => ({ ...prev, employmentLengthYears: undefined }));
    }
  };

  const save = async () => {
    if (!isBorrower) return;

    const income = Number(monthlyIncome);
    const employmentYears = Number(employmentLengthYears);
    const nextErrors: FieldErrors = {};

    if (!Number.isFinite(income) || income <= 0 || income > 1_000_000_000_000) {
      nextErrors.monthlyIncome = t('riskProfile.validation.income');
    }
    if (!homeOwnership) {
      nextErrors.homeOwnership = t('riskProfile.validation.homeOwnership');
    }
    if (!Number.isInteger(employmentYears) || employmentYears < 0 || employmentYears > 60) {
      nextErrors.employmentLengthYears = t('riskProfile.validation.employmentLength');
    }

    setErrors(nextErrors);
    setSaved(false);

    if (Object.keys(nextErrors).length > 0 || !homeOwnership) return;

    setSaving(true);
    setApiError(null);
    try {
      await borrowerProfileApi.updateRiskProfile({
        employmentLengthYears: employmentYears,
        homeOwnership,
        monthlyIncome: income,
      });
      setSaved(true);
      await loadProfile();
    } catch (error) {
      setApiError(error instanceof Error ? error.message : t('riskProfile.saveError'));
    } finally {
      setSaving(false);
    }
  };

  const fullName = profile?.user?.fullName || ekycProfile?.fullName || currentUser?.fullName || '';
  const dateOfBirthRaw = profile?.user?.dateOfBirth || ekycProfile?.dateOfBirth;
  const isEkycVerified =
    profile?.user?.ekycStatus === 'approved' ||
    ekycProfile?.status === 'approved' ||
    currentUser?.status === 'approved';

  return (
    <View style={{ backgroundColor: theme.background, flex: 1 }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        rightIcon={X}
        onRightPress={() => (router.canGoBack() ? router.back() : router.replace('/profile'))}
        title={t('riskProfile.title')}
      />

      {loading ? (
        <View style={styles.centered}>
          <IosSpokesSpinner color={theme.primary} size={32} />
        </View>
      ) : (
        <KeyboardAvoidingView
          behavior={Platform.OS === 'ios' ? 'padding' : undefined}
          style={{ flex: 1 }}
        >
          <ScrollView
            contentContainerStyle={[
              styles.content,
              { paddingBottom: Math.max(insets.bottom, 12) + 24 },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {/* API Error Notification */}
            {apiError ? (
              <View
                style={[
                  styles.flatAlert,
                  {
                    backgroundColor: `${theme.destructive}12`,
                    borderColor: `${theme.destructive}35`,
                  },
                ]}
              >
                <CircleAlert color={theme.destructive} size={15} />
                <AppText style={{ color: theme.destructive, flex: 1, fontSize: 11 }} variant="body">
                  {apiError}
                </AppText>
              </View>
            ) : null}

            {/* Success Notification */}
            {saved ? (
              <View
                style={[
                  styles.flatAlert,
                  {
                    backgroundColor: isDark ? 'rgba(16, 185, 129, 0.15)' : modernBankingColors.successBackground,
                    borderColor: isDark ? 'rgba(16, 185, 129, 0.35)' : modernBankingColors.border,
                  },
                ]}
              >
                <CheckCircle2 color={modernBankingColors.success} size={15} />
                <AppText style={{ color: modernBankingColors.success, flex: 1, fontSize: 11, fontWeight: '600' }} variant="body">
                  {t('riskProfile.saved')}
                </AppText>
              </View>
            ) : null}

            {/* Flat Status Bar */}
            <View
              style={[
                styles.readinessBar,
                {
                  backgroundColor: isAllComplete
                    ? isDark
                      ? 'rgba(16, 185, 129, 0.12)'
                      : modernBankingColors.successBackground
                    : isDark
                      ? 'rgba(245, 158, 11, 0.12)'
                      : modernBankingColors.warningBackground,
                  borderColor: isAllComplete
                    ? isDark
                      ? 'rgba(16, 185, 129, 0.3)'
                      : modernBankingColors.border
                    : isDark
                      ? 'rgba(245, 158, 11, 0.3)'
                      : modernBankingColors.border,
                },
              ]}
            >
              <View style={styles.readinessRow}>
                {isAllComplete ? (
                  <CheckCircle2 color={modernBankingColors.success} size={16} strokeWidth={2.2} />
                ) : (
                  <Sparkles color={modernBankingColors.warning} size={16} strokeWidth={2.2} />
                )}
                <View style={{ flex: 1 }}>
                  <AppText style={styles.readinessTitleText} variant="bodyStrong">
                    {isAllComplete ? t('riskProfile.completeTitle') : t('riskProfile.incompleteTitle')}
                  </AppText>
                  <AppText color="mutedForeground" style={styles.readinessDescText} variant="caption">
                    {isAllComplete
                      ? t('riskProfile.completeDescription')
                      : t('riskProfile.incompleteDescription')}
                  </AppText>
                </View>
                <View
                  style={[
                    styles.readinessTag,
                    {
                      backgroundColor: isAllComplete
                        ? isDark
                          ? 'rgba(16, 185, 129, 0.22)'
                          : '#DCFCE7'
                        : isDark
                          ? 'rgba(245, 158, 11, 0.22)'
                          : modernBankingColors.warningBackground,
                    },
                  ]}
                >
                  <AppText
                    style={{
                      color: isAllComplete ? modernBankingColors.success : modernBankingColors.warning,
                      fontSize: 9.5,
                      fontWeight: '700',
                    }}
                  >
                    {isAllComplete ? '100%' : `${completedCount}/3`}
                  </AppText>
                </View>
              </View>

              {/* Mini progress bar */}
              <View
                style={[
                  styles.progressBarBg,
                  { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.disabled },
                ]}
              >
                <View
                  style={[
                    styles.progressBarFill,
                    {
                      backgroundColor: isAllComplete ? modernBankingColors.success : theme.primary,
                      width: `${Math.max(completionPercentage, 6)}%`,
                    },
                  ]}
                />
              </View>
            </View>

            {/* Phân vùng: Đường nét đứt phân cách sau Readiness */}
            <View style={[styles.sectionDivider, { borderBottomColor: dashedBorderColor }]} />

            {/* SECTION 1: Định danh liên kết (Dạng Flat) */}
            <View style={styles.sectionBlock}>
              <View style={styles.sectionTitleRow}>
                <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1, gap: 8 }}>
                  <View
                    style={[
                      styles.sectionIconBox,
                      { backgroundColor: isDark ? 'rgba(59, 130, 246, 0.15)' : modernBankingColors.primaryLight },
                    ]}
                  >
                    <ShieldCheck color={isDark ? '#60A5FA' : modernBankingColors.primary} size={14} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={styles.sectionHeaderTitle} variant="bodyStrong">
                      {t('riskProfile.verifiedIdentity')}
                    </AppText>
                    <AppText color="mutedForeground" style={styles.sectionHeaderSubtitle} variant="caption">
                      Dữ liệu đối soát qua CCCD / eKYC
                    </AppText>
                  </View>
                </View>
                <View
                  style={[
                    styles.tagBadge,
                    {
                      backgroundColor: isEkycVerified
                        ? isDark
                          ? 'rgba(16, 185, 129, 0.15)'
                          : modernBankingColors.successBackground
                        : isDark
                          ? 'rgba(156, 163, 175, 0.15)'
                          : modernBankingColors.surfaceSecondary,
                      borderColor: isEkycVerified
                        ? isDark
                          ? 'rgba(16, 185, 129, 0.35)'
                          : modernBankingColors.border
                        : theme.border,
                    },
                  ]}
                >
                  <AppText
                    style={{
                      color: isEkycVerified ? modernBankingColors.success : modernBankingColors.textSecondary,
                      fontSize: 9.5,
                      fontWeight: '700',
                    }}
                  >
                    {isEkycVerified ? 'eKYC Hợp lệ' : 'Chưa eKYC'}
                  </AppText>
                </View>
              </View>

              {/* Row 1: Họ và tên */}
              <View style={styles.flatRow}>
                <View style={styles.flatRowLeft}>
                  <Contact color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={13} />
                  <AppText style={styles.rowLabel} variant="bodyStrong">
                    Họ và tên
                  </AppText>
                </View>
                <AppText style={styles.rowValue} variant="bodyStrong">
                  {fullName ? fullName.toUpperCase() : 'Chưa cập nhật'}
                </AppText>
              </View>

              {/* Row divider */}
              <View style={[styles.rowDivider, { borderBottomColor: theme.border }]} />

              {/* Row 2: Ngày sinh */}
              <View style={styles.flatRow}>
                <View style={styles.flatRowLeft}>
                  <Calendar color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={13} />
                  <AppText style={styles.rowLabel} variant="bodyStrong">
                    {t('riskProfile.dateOfBirth')}
                  </AppText>
                </View>
                <AppText style={styles.rowValue} variant="bodyStrong">
                  {dateOfBirthRaw ? formatDate(dateOfBirthRaw, locale) : t('riskProfile.dateOfBirthUnavailable')}
                </AppText>
              </View>
            </View>

            {/* Phân vùng: Đường nét đứt phân cách giữa Section 1 và 2 */}
            <View style={[styles.sectionDivider, { borderBottomColor: dashedBorderColor }]} />

            {/* SECTION 2: Thu nhập hàng tháng (Dạng Flat) */}
            <View style={styles.sectionBlock}>
              <View style={styles.sectionTitleRow}>
                <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1, gap: 8 }}>
                  <View
                    style={[
                      styles.sectionIconBox,
                      { backgroundColor: isDark ? 'rgba(240, 167, 56, 0.18)' : modernBankingColors.warningBackground },
                    ]}
                  >
                    <WalletCards color={theme.primary} size={14} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={styles.sectionHeaderTitle} variant="bodyStrong">
                      {t('riskProfile.monthlyIncome')}
                    </AppText>
                    <AppText color="mutedForeground" style={styles.sectionHeaderSubtitle} variant="caption">
                      Thu nhập thực nhận mỗi tháng
                    </AppText>
                  </View>
                </View>
              </View>

              {/* Input container */}
              <View
                style={[
                  styles.flatInputShell,
                  {
                    backgroundColor: theme.input,
                    borderColor: errors.monthlyIncome ? theme.destructive : theme.border,
                  },
                ]}
              >
                <CircleDollarSign color={theme.mutedForeground} size={15} />
                <TextInput
                  keyboardType="number-pad"
                  onChangeText={(val) => {
                    setMonthlyIncome(digitsOnly(val));
                    if (errors.monthlyIncome) {
                      setErrors((prev) => ({ ...prev, monthlyIncome: undefined }));
                    }
                  }}
                  placeholder="0"
                  placeholderTextColor={theme.placeholder}
                  style={[styles.flatTextInput, { color: theme.foreground }]}
                  value={formatVnd(monthlyIncome, locale)}
                />
                {monthlyIncome ? (
                  <Pressable hitSlop={6} onPress={() => setMonthlyIncome('')} style={{ padding: 2 }}>
                    <X color={theme.mutedForeground} size={13} />
                  </Pressable>
                ) : null}
                <View style={[styles.inlineSuffix, { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : modernBankingColors.surfaceSecondary }]}>
                  <AppText style={{ color: theme.foreground, fontSize: 10, fontWeight: '700' }}>
                    VNĐ / tháng
                  </AppText>
                </View>
              </View>

              {errors.monthlyIncome ? (
                <AppText color="destructive" style={styles.errorText} variant="caption">
                  {errors.monthlyIncome}
                </AppText>
              ) : null}

              {/* Preset chips (5 nút trên 1 hàng, chiều ngang = input) */}
              <View style={styles.chipsRow}>
                {INCOME_PRESETS.map((preset) => {
                  const isSelected = monthlyIncome === preset.value;
                  return (
                    <Pressable
                      key={preset.value}
                      onPress={() => handleSelectIncomePreset(preset.value)}
                      style={({ pressed }) => [
                        styles.flatChip,
                        {
                          backgroundColor: isSelected
                            ? isDark
                              ? 'rgba(240, 167, 56, 0.22)'
                              : modernBankingColors.warningBackground
                            : theme.input,
                          borderColor: isSelected ? theme.primary : theme.border,
                          opacity: pressed ? 0.75 : 1,
                        },
                      ]}
                    >
                      <AppText
                        style={[
                          styles.flatChipText,
                          {
                            color: isSelected ? theme.primary : theme.foreground,
                            fontWeight: isSelected ? '700' : '500',
                          },
                        ]}
                      >
                        {preset.label}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Phân vùng: Đường nét đứt phân cách giữa Section 2 và 3 */}
            <View style={[styles.sectionDivider, { borderBottomColor: dashedBorderColor }]} />

            {/* SECTION 3: Tình trạng nhà ở (Dạng Flat Pills) */}
            <View style={styles.sectionBlock}>
              <View style={styles.sectionTitleRow}>
                <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1, gap: 8 }}>
                  <View
                    style={[
                      styles.sectionIconBox,
                      { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.15)' : modernBankingColors.successBackground },
                    ]}
                  >
                    <Home color={isDark ? '#34D399' : modernBankingColors.success} size={14} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={styles.sectionHeaderTitle} variant="bodyStrong">
                      {t('riskProfile.homeOwnershipLabel')}
                    </AppText>
                    <AppText color="mutedForeground" style={styles.sectionHeaderSubtitle} variant="caption">
                      Hình thức cư trú hiện tại
                    </AppText>
                  </View>
                </View>
              </View>

              {/* Flat Pills 2x2, minHeight: 46 */}
              <View style={styles.housingPillGrid}>
                {homeOwnershipOptions.map((opt) => {
                  const isSelected = homeOwnership === opt.value;
                  const IconComp = opt.icon;
                  return (
                    <Pressable
                      key={opt.value}
                      onPress={() => {
                        setHomeOwnership(opt.value);
                        if (errors.homeOwnership) {
                          setErrors((prev) => ({ ...prev, homeOwnership: undefined }));
                        }
                      }}
                      style={({ pressed }) => [
                        styles.housingPill,
                        {
                          backgroundColor: isSelected
                            ? isDark
                              ? 'rgba(240, 167, 56, 0.18)'
                              : '#FFFDF9'
                            : theme.input,
                          borderColor: isSelected ? theme.primary : theme.border,
                          borderWidth: isSelected ? 1.5 : 1,
                          opacity: pressed ? 0.75 : 1,
                        },
                      ]}
                    >
                      <IconComp
                        color={isSelected ? theme.primary : isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary}
                        size={16}
                      />
                      <AppText
                        style={[
                          styles.housingPillText,
                          {
                            color: isSelected ? theme.primary : theme.foreground,
                            fontWeight: isSelected ? '700' : '500',
                          },
                        ]}
                      >
                        {opt.label}
                      </AppText>
                      {isSelected ? (
                        <Check color={theme.primary} size={14} strokeWidth={2.8} />
                      ) : null}
                    </Pressable>
                  );
                })}
              </View>

              {errors.homeOwnership ? (
                <AppText color="destructive" style={styles.errorText} variant="caption">
                  {errors.homeOwnership}
                </AppText>
              ) : null}
            </View>

            {/* Phân vùng: Đường nét đứt phân cách giữa Section 3 và 4 */}
            <View style={[styles.sectionDivider, { borderBottomColor: dashedBorderColor }]} />

            {/* SECTION 4: Thâm niên làm việc (Dạng Flat Stepper) */}
            <View style={styles.sectionBlock}>
              <View style={styles.sectionTitleRow}>
                <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1, gap: 8 }}>
                  <View
                    style={[
                      styles.sectionIconBox,
                      { backgroundColor: isDark ? 'rgba(168, 85, 247, 0.15)' : '#F3E8FF' },
                    ]}
                  >
                    <Briefcase color={isDark ? '#C084FC' : '#9333EA'} size={14} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={styles.sectionHeaderTitle} variant="bodyStrong">
                      {t('riskProfile.employmentLength')}
                    </AppText>
                    <AppText color="mutedForeground" style={styles.sectionHeaderSubtitle} variant="caption">
                      Thời gian làm việc tại cơ quan/nghề nghiệp
                    </AppText>
                  </View>
                </View>
              </View>

              {/* Stepper row */}
              <View
                style={[
                  styles.flatStepperShell,
                  {
                    backgroundColor: theme.input,
                    borderColor: errors.employmentLengthYears ? theme.destructive : theme.border,
                  },
                ]}
              >
                <Pressable
                  disabled={Number(employmentLengthYears) <= 0}
                  hitSlop={6}
                  onPress={() => handleAdjustEmployment(-1)}
                  style={({ pressed }) => [
                    styles.stepperIconButton,
                    {
                      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.surfaceSecondary,
                      opacity: Number(employmentLengthYears) <= 0 ? 0.3 : pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  <Minus color={theme.foreground} size={14} strokeWidth={2.4} />
                </Pressable>

                <View style={styles.stepperCenterRow}>
                  <TextInput
                    keyboardType="number-pad"
                    maxLength={2}
                    onChangeText={(val) => {
                      setEmploymentLengthYears(digitsOnly(val).slice(0, 2));
                      if (errors.employmentLengthYears) {
                        setErrors((prev) => ({ ...prev, employmentLengthYears: undefined }));
                      }
                    }}
                    placeholder="0"
                    placeholderTextColor={theme.placeholder}
                    style={[styles.stepperInputSmall, { color: theme.foreground }]}
                    value={employmentLengthYears}
                  />
                  <AppText style={{ fontSize: 11, color: theme.mutedForeground }} variant="body">
                    năm
                  </AppText>
                </View>

                <Pressable
                  disabled={Number(employmentLengthYears) >= 60}
                  hitSlop={6}
                  onPress={() => handleAdjustEmployment(1)}
                  style={({ pressed }) => [
                    styles.stepperIconButton,
                    {
                      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.surfaceSecondary,
                      opacity: Number(employmentLengthYears) >= 60 ? 0.3 : pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  <Plus color={theme.foreground} size={14} strokeWidth={2.4} />
                </Pressable>
              </View>

              {errors.employmentLengthYears ? (
                <AppText color="destructive" style={styles.errorText} variant="caption">
                  {errors.employmentLengthYears}
                </AppText>
              ) : null}

              {/* Preset chips for employment (5 nút trên 1 hàng, chiều ngang = input) */}
              <View style={styles.chipsRow}>
                {EMPLOYMENT_PRESETS.map((preset) => {
                  const isSelected =
                    employmentLengthYears !== '' && Number(employmentLengthYears) === preset.value;
                  return (
                    <Pressable
                      key={preset.label}
                      onPress={() => handleSelectEmploymentPreset(preset.value)}
                      style={({ pressed }) => [
                        styles.flatChip,
                        {
                          backgroundColor: isSelected
                            ? isDark
                              ? 'rgba(240, 167, 56, 0.22)'
                              : modernBankingColors.warningBackground
                            : theme.input,
                          borderColor: isSelected ? theme.primary : theme.border,
                          opacity: pressed ? 0.75 : 1,
                        },
                      ]}
                    >
                      <AppText
                        style={[
                          styles.flatChipText,
                          {
                            color: isSelected ? theme.primary : theme.foreground,
                            fontWeight: isSelected ? '700' : '500',
                          },
                        ]}
                      >
                        {preset.label}
                      </AppText>
                    </Pressable>
                  );
                })}
              </View>
            </View>

            {/* Note row */}
            <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingVertical: 2 }}>
              <TrendingUp color={theme.primary} size={13} style={{ marginTop: 1 }} />
              <AppText color="mutedForeground" style={{ flex: 1, fontSize: 10, lineHeight: 14 }} variant="caption">
                Thông tin dùng để tự động chấm điểm tín dụng AI và tăng tỷ lệ giải ngân khoản vay. Dữ liệu được bảo mật an toàn.
              </AppText>
            </View>

            {/* Nút lưu thông tin tài chính nằm cuối cùng trang */}
            <View style={{ marginTop: 6, marginBottom: 8 }}>
              <AppButton
                accessibilityLabel={t('riskProfile.save')}
                loading={saving}
                onPress={() => void save()}
                style={styles.flatSaveButton}
              >
                <AppText
                  style={{ color: modernBankingColors.white, fontSize: 13.5, fontWeight: '700' }}
                  variant="bodyStrong"
                >
                  {t('riskProfile.save')}
                </AppText>
              </AppButton>
            </View>
          </ScrollView>
        </KeyboardAvoidingView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  centered: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
  },
  content: {
    paddingHorizontal: 12,
    paddingTop: 12,
    gap: 12,
  },
  flatAlert: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    paddingHorizontal: 10,
    paddingVertical: 7,
  },

  // Readiness bar
  readinessBar: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 9,
    gap: 8,
  },
  readinessRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  readinessTitleText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  readinessDescText: {
    fontSize: 10,
    lineHeight: 13,
    marginTop: 1,
  },
  readinessTag: {
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  progressBarBg: {
    borderRadius: 2,
    height: 4,
    overflow: 'hidden',
    width: '100%',
  },
  progressBarFill: {
    borderRadius: 2,
    height: '100%',
  },

  // Section blocks (Flat without card)
  sectionBlock: {
    gap: 7,
    width: '100%',
  },
  sectionTitleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  sectionIconBox: {
    alignItems: 'center',
    borderRadius: 7,
    height: 26,
    justifyContent: 'center',
    width: 26,
  },
  sectionHeaderTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  sectionHeaderSubtitle: {
    fontSize: 9.5,
    marginTop: 0.5,
  },
  tagBadge: {
    borderRadius: 5,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  sectionDivider: {
    borderBottomWidth: 1.2,
    borderStyle: 'dashed',
    width: '100%',
  },
  rowDivider: {
    borderBottomWidth: StyleSheet.hairlineWidth,
    marginVertical: 2,
    width: '100%',
  },

  // Flat rows
  flatRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 28,
    paddingVertical: 4,
  },
  flatRowLeft: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 7,
  },
  rowLabel: {
    fontSize: 11,
    fontWeight: '700',
  },
  rowValue: {
    fontSize: 11,
    fontWeight: '600',
  },

  // Flat input
  flatInputShell: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    minHeight: 46,
    paddingHorizontal: 11,
  },
  flatTextInput: {
    flex: 1,
    fontSize: 13.5,
    fontWeight: '500',
    paddingVertical: 8,
  },
  inlineSuffix: {
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  errorText: {
    fontSize: 10,
    marginTop: -2,
  },

  // Chips (5 buttons on 1 row, width = input)
  chipsRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
    marginTop: 4,
    width: '100%',
  },
  flatChip: {
    alignItems: 'center',
    borderRadius: 7,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 30,
    paddingHorizontal: 2,
    paddingVertical: 5,
  },
  flatChipText: {
    fontSize: 9.5,
    textAlign: 'center',
  },

  // Housing Pills
  housingPillGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
    marginTop: 2,
  },
  housingPill: {
    alignItems: 'center',
    borderRadius: 9,
    flexDirection: 'row',
    gap: 7,
    justifyContent: 'center',
    minHeight: 46,
    paddingHorizontal: 10,
    paddingVertical: 10,
    width: '48.8%',
  },
  housingPillText: {
    fontSize: 11.5,
  },

  // Stepper
  flatStepperShell: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 46,
    padding: 4,
  },
  stepperIconButton: {
    alignItems: 'center',
    borderRadius: 7,
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  stepperCenterRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
  },
  stepperInputSmall: {
    fontSize: 13.5,
    fontWeight: '600',
    minWidth: 22,
    padding: 0,
    textAlign: 'center',
  },

  // Bottom action bar
  flatBottomBar: {
    borderTopWidth: 1,
    bottom: 0,
    left: 0,
    paddingHorizontal: 12,
    paddingTop: 8,
    position: 'absolute',
    right: 0,
  },
  flatSaveButton: {
    alignItems: 'center',
    borderRadius: 10,
    flexDirection: 'row',
    justifyContent: 'center',
    minHeight: 48,
  },
});
