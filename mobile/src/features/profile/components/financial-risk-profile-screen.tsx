import { modernBankingColors } from '@/theme/tokens';
import { useCallback, useEffect, useMemo, useState } from 'react';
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
import {
Building,
Check,
CheckCircle2,
CircleAlert,
Compass,
Home,
Landmark,
Minus,
Plus,
X,
} from 'lucide-react-native';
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
import { useI18n } from '@/i18n';
import type { Locale } from '@/i18n/types';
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

const INCOME_PRESETS = [
  { label: '10 triệu', value: '10000000' },
  { label: '15 triệu', value: '15000000' },
  { label: '25 triệu', value: '25000000' },
  { label: '50 triệu', value: '50000000' },
];

export function FinancialRiskProfileScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const insets = useSafeAreaInsets();
  const { locale, t } = useI18n();

  const currentUser = useAuthStore((state) => state.currentUser);
  const isBorrower = currentUser?.role === 'borrower';

  const [monthlyIncome, setMonthlyIncome] = useState('');
  const [homeOwnership, setHomeOwnership] = useState<HomeOwnership | ''>('');
  const [employmentLengthYears, setEmploymentLengthYears] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const applyProfile = useCallback((next: BorrowerRiskProfile) => {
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

  return (
    <View style={{ backgroundColor: theme.surface, flex: 1 }}>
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
              { paddingBottom: Math.max(insets.bottom, 16) + 24 },
            ]}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            {apiError ? (
              <View
                style={[
                  styles.alertBox,
                  {
                    backgroundColor: `${theme.destructive}12`,
                    borderColor: `${theme.destructive}35`,
                  },
                ]}
              >
                <CircleAlert color={theme.destructive} size={18} />
                <AppText style={{ color: theme.destructive, flex: 1, fontSize: 14 }} variant="body">
                  {apiError}
                </AppText>
              </View>
            ) : null}

            {saved ? (
              <View
                style={[
                  styles.alertBox,
                  {
                    backgroundColor: isDark ? 'rgba(16, 185, 129, 0.15)' : modernBankingColors.successBackground,
                    borderColor: isDark ? 'rgba(16, 185, 129, 0.35)' : modernBankingColors.border,
                  },
                ]}
              >
                <CheckCircle2 color={modernBankingColors.success} size={18} />
                <AppText style={{ color: modernBankingColors.success, flex: 1, fontSize: 14, fontWeight: '600' }} variant="body">
                  {t('riskProfile.saved')}
                </AppText>
              </View>
            ) : null}

            {/* 1. Thu nhập hàng tháng */}
            <View style={styles.fieldSection}>
              <AppText style={[styles.fieldLabel, { color: theme.foreground }]} variant="bodyStrong">
                {t('riskProfile.monthlyIncome')}
              </AppText>

              <View
                style={[
                  styles.inputShell,
                  {
                    backgroundColor: theme.input,
                    borderColor: errors.monthlyIncome ? theme.destructive : theme.border,
                  },
                ]}
              >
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
                  style={[styles.textInput, { color: theme.foreground }]}
                  value={formatVnd(monthlyIncome, locale)}
                />
                {monthlyIncome ? (
                  <Pressable hitSlop={8} onPress={() => setMonthlyIncome('')} style={{ padding: 4 }}>
                    <X color={theme.mutedForeground} size={16} />
                  </Pressable>
                ) : null}
                <View style={[styles.inlineSuffix, { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : modernBankingColors.surfaceSecondary }]}>
                  <AppText style={{ color: theme.mutedForeground, fontSize: 14, fontWeight: '600' }}>
                    VNĐ
                  </AppText>
                </View>
              </View>

              {errors.monthlyIncome ? (
                <AppText color="destructive" style={styles.errorText} variant="caption">
                  {errors.monthlyIncome}
                </AppText>
              ) : null}

              <View style={styles.chipsRow}>
                {INCOME_PRESETS.map((preset) => {
                  const isSelected = monthlyIncome === preset.value;
                  return (
                    <Pressable
                      key={preset.value}
                      onPress={() => handleSelectIncomePreset(preset.value)}
                      style={({ pressed }) => [
                        styles.presetChip,
                        {
                          backgroundColor: isSelected
                            ? isDark
                              ? 'rgba(59, 130, 246, 0.22)'
                              : `${theme.primary}14`
                            : theme.input,
                          borderColor: isSelected ? theme.primary : theme.border,
                          opacity: pressed ? 0.75 : 1,
                        },
                      ]}
                    >
                      <AppText
                        style={[
                          styles.presetChipText,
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

            {/* 2. Tình trạng nhà ở */}
            <View style={styles.fieldSection}>
              <AppText style={[styles.fieldLabel, { color: theme.foreground }]} variant="bodyStrong">
                {t('riskProfile.homeOwnershipLabel')}
              </AppText>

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
                              ? 'rgba(59, 130, 246, 0.18)'
                              : `${theme.primary}12`
                            : theme.input,
                          borderColor: isSelected ? theme.primary : theme.border,
                          borderWidth: isSelected ? 1.5 : 1,
                          opacity: pressed ? 0.75 : 1,
                        },
                      ]}
                    >
                      <IconComp
                        color={isSelected ? theme.primary : isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary}
                        size={18}
                      />
                      <AppText
                        numberOfLines={1}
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
                        <Check color={theme.primary} size={16} strokeWidth={2.6} />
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

            {/* 3. Thâm niên làm việc */}
            <View style={styles.fieldSection}>
              <AppText style={[styles.fieldLabel, { color: theme.foreground }]} variant="bodyStrong">
                {t('riskProfile.employmentLength')}
              </AppText>

              <View
                style={[
                  styles.stepperShell,
                  {
                    backgroundColor: theme.input,
                    borderColor: errors.employmentLengthYears ? theme.destructive : theme.border,
                  },
                ]}
              >
                <Pressable
                  disabled={Number(employmentLengthYears) <= 0}
                  hitSlop={8}
                  onPress={() => handleAdjustEmployment(-1)}
                  style={({ pressed }) => [
                    styles.stepperButton,
                    {
                      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.surfaceSecondary,
                      opacity: Number(employmentLengthYears) <= 0 ? 0.3 : pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  <Minus color={theme.foreground} size={18} strokeWidth={2.4} />
                </Pressable>

                <View style={styles.stepperCenter}>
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
                    style={[styles.stepperInput, { color: theme.foreground }]}
                    value={employmentLengthYears}
                  />
                  <AppText style={{ fontSize: 15, color: theme.mutedForeground, fontWeight: '500' }} variant="body">
                    năm
                  </AppText>
                </View>

                <Pressable
                  disabled={Number(employmentLengthYears) >= 60}
                  hitSlop={8}
                  onPress={() => handleAdjustEmployment(1)}
                  style={({ pressed }) => [
                    styles.stepperButton,
                    {
                      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.surfaceSecondary,
                      opacity: Number(employmentLengthYears) >= 60 ? 0.3 : pressed ? 0.7 : 1,
                    },
                  ]}
                >
                  <Plus color={theme.foreground} size={18} strokeWidth={2.4} />
                </Pressable>
              </View>

              {errors.employmentLengthYears ? (
                <AppText color="destructive" style={styles.errorText} variant="caption">
                  {errors.employmentLengthYears}
                </AppText>
              ) : null}
            </View>

            <View style={{ marginTop: 8 }}>
              <AppButton
                accessibilityLabel={t('riskProfile.save')}
                loading={saving}
                onPress={() => void save()}
                style={styles.saveButton}
              >
                <AppText
                  style={{ color: modernBankingColors.white, fontSize: 16, fontWeight: '700' }}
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
    gap: 20,
    paddingHorizontal: 16,
    paddingTop: 16,
  },
  alertBox: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 10,
    padding: 12,
  },
  fieldSection: {
    gap: 10,
    width: '100%',
  },
  fieldLabel: {
    fontSize: 16,
    fontWeight: '700',
  },
  inputShell: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    minHeight: 54,
    paddingHorizontal: 14,
  },
  textInput: {
    flex: 1,
    fontSize: 17,
    fontWeight: '600',
    paddingVertical: 10,
  },
  inlineSuffix: {
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  errorText: {
    fontSize: 13.5,
  },
  chipsRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    width: '100%',
  },
  presetChip: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    flex: 1,
    justifyContent: 'center',
    minHeight: 38,
    paddingHorizontal: 4,
    paddingVertical: 6,
  },
  presetChipText: {
    fontSize: 13.5,
    textAlign: 'center',
  },
  housingPillGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'space-between',
    rowGap: 10,
  },
  housingPill: {
    alignItems: 'center',
    borderRadius: 12,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 52,
    paddingHorizontal: 12,
    paddingVertical: 12,
    width: '48.5%',
  },
  housingPillText: {
    fontSize: 15,
    flexShrink: 1,
  },
  stepperShell: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 54,
    padding: 6,
  },
  stepperButton: {
    alignItems: 'center',
    borderRadius: 9,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  stepperCenter: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  stepperInput: {
    fontSize: 18,
    fontWeight: '700',
    minWidth: 32,
    padding: 0,
    textAlign: 'center',
  },
  saveButton: {
    alignItems: 'center',
    borderRadius: 12,
    flexDirection: 'row',
    justifyContent: 'center',
    minHeight: 52,
  },
});
