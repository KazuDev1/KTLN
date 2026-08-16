import { useCallback, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { CheckCircle2, ChevronDown, CircleAlert, ShieldCheck, X } from 'lucide-react-native';

import { AppButton } from '@/components/ui/app-button';
import { AppInput } from '@/components/ui/app-input';
import { AppText } from '@/components/ui/app-text';
import { GradientHeader } from '@/features/finance/components/account-screens';
import {
  borrowerProfileApi,
  type BorrowerRiskProfile,
  type HomeOwnership,
} from '@/features/profile/api/borrower-profile.api';
import { useI18n } from '@/i18n';
import { useTheme } from '@/hooks/use-theme';
import { radii, spacing } from '@/theme/tokens';

type FieldErrors = Partial<Record<'monthlyIncome' | 'homeOwnership' | 'employmentLengthYears' | 'hasPriorDefault' | 'creditHistoryLengthYears', string>>;

function digits(value: string) {
  return value.replace(/[^0-9]/g, '');
}

function formatWholeNumber(value: string) {
  if (!value) return '';
  return new Intl.NumberFormat('vi-VN').format(Number(value));
}

function formatDate(value: string | null | undefined, locale: 'en' | 'vi') {
  if (!value) return null;
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(locale === 'vi' ? 'vi-VN' : 'en-GB').format(date);
}

function ProfileSelect({
  error,
  label,
  onSelect,
  options,
  placeholder,
  value,
}: {
  error?: string;
  label: string;
  onSelect: (value: string) => void;
  options: { label: string; value: string }[];
  placeholder: string;
  value: string;
}) {
  const theme = useTheme();
  const [visible, setVisible] = useState(false);
  const selected = options.find((option) => option.value === value);

  return (
    <View style={{ gap: spacing.xs }}>
      <AppText variant="label">{label}</AppText>
      <TouchableOpacity
        accessibilityRole="button"
        onPress={() => setVisible(true)}
        style={[
          styles.select,
          {
            backgroundColor: theme.input,
            borderColor: error ? theme.destructive : theme.border,
          },
        ]}
      >
        <AppText style={{ color: selected ? theme.inputForeground : theme.placeholder, flex: 1 }}>
          {selected?.label ?? placeholder}
        </AppText>
        <ChevronDown color={theme.mutedForeground} size={18} />
      </TouchableOpacity>
      {error ? <AppText color="destructive" variant="caption">{error}</AppText> : null}

      <Modal animationType="slide" onRequestClose={() => setVisible(false)} transparent visible={visible}>
        <Pressable onPress={() => setVisible(false)} style={styles.modalBackdrop}>
          <Pressable onPress={(event) => event.stopPropagation()} style={[styles.modalSheet, { backgroundColor: theme.background }]}> 
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}> 
              <AppText variant="bodyStrong">{label}</AppText>
              <TouchableOpacity accessibilityLabel="Close" onPress={() => setVisible(false)}>
                <X color={theme.foreground} size={22} />
              </TouchableOpacity>
            </View>
            {options.map((option) => (
              <TouchableOpacity
                key={option.value}
                onPress={() => {
                  onSelect(option.value);
                  setVisible(false);
                }}
                style={[styles.option, { borderBottomColor: theme.border }]}
              >
                <AppText style={{ color: option.value === value ? theme.primary : theme.foreground }} variant="bodyStrong">
                  {option.label}
                </AppText>
              </TouchableOpacity>
            ))}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

export function FinancialRiskProfileScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { locale, t } = useI18n();
  const [profile, setProfile] = useState<BorrowerRiskProfile | null>(null);
  const [monthlyIncome, setMonthlyIncome] = useState('');
  const [homeOwnership, setHomeOwnership] = useState<HomeOwnership | ''>('');
  const [employmentLengthYears, setEmploymentLengthYears] = useState('');
  const [hasPriorDefault, setHasPriorDefault] = useState<'YES' | 'NO' | ''>('');
  const [creditHistoryLengthYears, setCreditHistoryLengthYears] = useState('');
  const [errors, setErrors] = useState<FieldErrors>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [apiError, setApiError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);

  const applyProfile = useCallback((next: BorrowerRiskProfile) => {
    setProfile(next);
    setMonthlyIncome(next.monthlyIncome == null ? '' : digits(String(next.monthlyIncome)));
    setHomeOwnership(next.homeOwnership ?? '');
    setEmploymentLengthYears(next.employmentLengthYears == null ? '' : String(next.employmentLengthYears));
    setHasPriorDefault(next.hasPriorDefault == null ? '' : next.hasPriorDefault ? 'YES' : 'NO');
    setCreditHistoryLengthYears(next.creditHistoryLengthYears == null ? '' : String(next.creditHistoryLengthYears));
  }, []);

  const loadProfile = useCallback(async () => {
    setLoading(true);
    setApiError(null);
    try {
      applyProfile(await borrowerProfileApi.get());
    } catch (error) {
      setApiError(error instanceof Error ? error.message : t('riskProfile.loadError'));
    } finally {
      setLoading(false);
    }
  }, [applyProfile, t]);

  useFocusEffect(
    useCallback(() => {
      void loadProfile();
    }, [loadProfile]),
  );

  const homeOptions = [
    { label: t('riskProfile.homeOwnership.own'), value: 'OWN' },
    { label: t('riskProfile.homeOwnership.rent'), value: 'RENT' },
    { label: t('riskProfile.homeOwnership.mortgage'), value: 'MORTGAGE' },
    { label: t('riskProfile.homeOwnership.other'), value: 'OTHER' },
  ];
  const defaultOptions = [
    { label: t('riskProfile.priorDefaultNo'), value: 'NO' },
    { label: t('riskProfile.priorDefaultYes'), value: 'YES' },
  ];

  const save = async () => {
    const income = Number(monthlyIncome);
    const employmentYears = Number(employmentLengthYears);
    const creditYears = Number(creditHistoryLengthYears);
    const nextErrors: FieldErrors = {};
    if (!Number.isFinite(income) || income <= 0 || income > 1_000_000_000_000) nextErrors.monthlyIncome = t('riskProfile.validation.income');
    if (!homeOwnership) nextErrors.homeOwnership = t('riskProfile.validation.homeOwnership');
    if (!Number.isInteger(employmentYears) || employmentYears < 0 || employmentYears > 60) nextErrors.employmentLengthYears = t('riskProfile.validation.employmentLength');
    if (!hasPriorDefault) nextErrors.hasPriorDefault = t('riskProfile.validation.priorDefault');
    if (!Number.isInteger(creditYears) || creditYears < 0 || creditYears > 100) nextErrors.creditHistoryLengthYears = t('riskProfile.validation.creditHistory');
    setErrors(nextErrors);
    setSaved(false);
    if (Object.keys(nextErrors).length > 0 || !homeOwnership || !hasPriorDefault) return;

    setSaving(true);
    setApiError(null);
    try {
      await borrowerProfileApi.updateRiskProfile({
        creditHistoryLengthYears: creditYears,
        employmentLengthYears: employmentYears,
        hasPriorDefault: hasPriorDefault === 'YES',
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

  const dateOfBirth = formatDate(profile?.user?.dateOfBirth, locale);
  const dobVerified = dateOfBirth && String(profile?.user?.ekycStatus).toUpperCase() === 'APPROVED';
  const complete = Boolean(
    dateOfBirth && monthlyIncome && homeOwnership && employmentLengthYears !== '' && hasPriorDefault && creditHistoryLengthYears !== '',
  );

  return (
    <View style={{ backgroundColor: theme.background, flex: 1 }}>
      <StatusBar style="light" />
      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/profile'))}
        subtitle={t('riskProfile.subtitle')}
        title={t('riskProfile.title')}
      />
      {loading ? (
        <View style={styles.centered}><ActivityIndicator color={theme.primary} size="large" /></View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {apiError ? (
            <View style={[styles.alert, { backgroundColor: `${theme.destructive}12`, borderColor: `${theme.destructive}45` }]}>
              <CircleAlert color={theme.destructive} size={20} />
              <AppText style={{ color: theme.destructive, flex: 1 }}>{apiError}</AppText>
            </View>
          ) : null}

          <View style={[styles.statusCard, { backgroundColor: complete ? `${theme.success}12` : `${theme.warning}12`, borderColor: complete ? `${theme.success}42` : `${theme.warning}42` }]}>
            {complete ? <CheckCircle2 color={theme.success} size={21} /> : <CircleAlert color={theme.warning} size={21} />}
            <View style={{ flex: 1 }}>
              <AppText variant="bodyStrong">{complete ? t('riskProfile.completeTitle') : t('riskProfile.incompleteTitle')}</AppText>
              <AppText color="mutedForeground" style={{ marginTop: 2 }} variant="caption">
                {complete ? t('riskProfile.completeDescription') : t('riskProfile.incompleteDescription')}
              </AppText>
            </View>
          </View>

          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.sectionTitle}><ShieldCheck color={theme.primary} size={20} /><AppText variant="bodyStrong">{t('riskProfile.verifiedIdentity')}</AppText></View>
            <AppText color="mutedForeground" variant="caption">{t('riskProfile.dateOfBirth')}</AppText>
            <AppText style={{ marginTop: 2 }} variant="bodyStrong">{dateOfBirth ?? t('riskProfile.dateOfBirthUnavailable')}</AppText>
            <AppText color={dobVerified ? 'success' : 'mutedForeground'} style={{ marginTop: 4 }} variant="caption">
              {dobVerified ? t('riskProfile.dateOfBirthVerified') : t('riskProfile.dateOfBirthPending')}
            </AppText>
          </View>

          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <AppText variant="title">{t('riskProfile.financialTitle')}</AppText>
            <AppText color="mutedForeground" style={{ marginTop: 3 }} variant="caption">{t('riskProfile.financialDescription')}</AppText>
            <View style={styles.fields}>
              <AppInput
                error={errors.monthlyIncome}
                keyboardType="number-pad"
                label={t('riskProfile.monthlyIncome')}
                onChangeText={(value) => setMonthlyIncome(digits(value))}
                placeholder={t('riskProfile.monthlyIncomePlaceholder')}
                value={formatWholeNumber(monthlyIncome)}
              />
              <ProfileSelect error={errors.homeOwnership} label={t('riskProfile.homeOwnershipLabel')} onSelect={(value) => setHomeOwnership(value as HomeOwnership)} options={homeOptions} placeholder={t('riskProfile.selectPlaceholder')} value={homeOwnership} />
              <AppInput
                error={errors.employmentLengthYears}
                keyboardType="number-pad"
                label={t('riskProfile.employmentLength')}
                onChangeText={(value) => setEmploymentLengthYears(digits(value).slice(0, 2))}
                placeholder={t('riskProfile.yearsPlaceholder')}
                value={employmentLengthYears}
              />
            </View>
          </View>

          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <AppText variant="title">{t('riskProfile.creditHistoryTitle')}</AppText>
            <AppText color="mutedForeground" style={{ marginTop: 3 }} variant="caption">{t('riskProfile.creditHistoryDescription')}</AppText>
            <View style={styles.fields}>
              <ProfileSelect error={errors.hasPriorDefault} label={t('riskProfile.priorDefaultLabel')} onSelect={(value) => setHasPriorDefault(value as 'YES' | 'NO')} options={defaultOptions} placeholder={t('riskProfile.selectPlaceholder')} value={hasPriorDefault} />
              <AppText color="mutedForeground" variant="caption">{t('riskProfile.priorDefaultHelper')}</AppText>
              <AppInput
                error={errors.creditHistoryLengthYears}
                keyboardType="number-pad"
                label={t('riskProfile.creditHistoryLength')}
                onChangeText={(value) => setCreditHistoryLengthYears(digits(value).slice(0, 3))}
                placeholder={t('riskProfile.yearsPlaceholder')}
                value={creditHistoryLengthYears}
              />
              <AppText color="mutedForeground" variant="caption">{t('riskProfile.creditHistoryHelper')}</AppText>
            </View>
          </View>

          {saved ? <View style={[styles.alert, { backgroundColor: `${theme.success}12`, borderColor: `${theme.success}42` }]}><CheckCircle2 color={theme.success} size={20} /><AppText color="success">{t('riskProfile.saved')}</AppText></View> : null}
          <AppButton accessibilityLabel={t('riskProfile.save')} loading={saving} onPress={() => void save()}>{t('riskProfile.save')}</AppButton>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  alert: { alignItems: 'center', borderRadius: radii.md, borderWidth: 1, flexDirection: 'row', gap: spacing.sm, padding: spacing.md },
  card: { borderRadius: radii.lg, borderWidth: 1, gap: spacing.xs, padding: spacing.lg },
  centered: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  content: { gap: spacing.md, padding: spacing.md, paddingBottom: spacing.xl },
  fields: { gap: spacing.md, marginTop: spacing.lg },
  modalBackdrop: { backgroundColor: 'rgba(0, 0, 0, 0.48)', flex: 1, justifyContent: 'flex-end' },
  modalHeader: { alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', justifyContent: 'space-between', padding: spacing.lg },
  modalSheet: { borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl, overflow: 'hidden' },
  option: { borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: spacing.lg, paddingVertical: spacing.lg },
  sectionTitle: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm, marginBottom: spacing.xs },
  select: { alignItems: 'center', borderRadius: radii.md, borderWidth: 1, flexDirection: 'row', minHeight: 54, paddingHorizontal: spacing.md },
  statusCard: { alignItems: 'center', borderRadius: radii.lg, borderWidth: 1, flexDirection: 'row', gap: spacing.sm, padding: spacing.md },
});
