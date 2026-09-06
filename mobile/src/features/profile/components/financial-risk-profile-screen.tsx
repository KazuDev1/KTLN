import { useCallback, useState } from 'react';
import { useFocusEffect, useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { CheckCircle2, ChevronDown, CircleAlert, X } from 'lucide-react-native';

import { AppButton } from '@/components/ui/app-button';
import { AppInput } from '@/components/ui/app-input';
import { AppText } from '@/components/ui/app-text';
import { IosSpokesSpinner } from '@/components/ui/smooth-refresh-header';
import { GradientHeader } from '@/features/finance/components/account-screens';
import {
  borrowerProfileApi,
  type BorrowerRiskProfile,
  type HomeOwnership,
} from '@/features/profile/api/borrower-profile.api';
import { useI18n } from '@/i18n';
import { useTheme } from '@/hooks/use-theme';
import { radii, spacing } from '@/theme/tokens';

type FieldErrors = Partial<Record<'monthlyIncome' | 'homeOwnership' | 'employmentLengthYears', string>>;

function digits(value: string) {
  return value.replace(/[^0-9]/g, '');
}

function formatWholeNumber(value: string) {
  if (!value) return '';
  return new Intl.NumberFormat('vi-VN').format(Number(value));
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
      <AppText style={{ fontSize: 12.5 }} variant="label">{label}</AppText>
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
        <AppText style={{ color: selected ? theme.inputForeground : theme.placeholder, flex: 1, fontSize: 13.5 }}>
          {selected?.label ?? placeholder}
        </AppText>
        <ChevronDown color={theme.mutedForeground} size={18} />
      </TouchableOpacity>
      {error ? <AppText color="destructive" style={{ fontSize: 11 }} variant="caption">{error}</AppText> : null}

      <Modal animationType="slide" onRequestClose={() => setVisible(false)} transparent visible={visible}>
        <Pressable onPress={() => setVisible(false)} style={styles.modalBackdrop}>
          <Pressable onPress={(event) => event.stopPropagation()} style={[styles.modalSheet, { backgroundColor: theme.background }]}> 
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}> 
              <AppText style={{ fontSize: 14 }} variant="bodyStrong">{label}</AppText>
              <TouchableOpacity accessibilityLabel="Close" onPress={() => setVisible(false)}>
                <X color={theme.foreground} size={20} />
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
                <AppText style={{ color: option.value === value ? theme.primary : theme.foreground, fontSize: 13.5 }} variant="bodyStrong">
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
  const { t } = useI18n();
  const [, setProfile] = useState<BorrowerRiskProfile | null>(null);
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
  const save = async () => {
    const income = Number(monthlyIncome);
    const employmentYears = Number(employmentLengthYears);
    const nextErrors: FieldErrors = {};
    if (!Number.isFinite(income) || income <= 0 || income > 1_000_000_000_000) nextErrors.monthlyIncome = t('riskProfile.validation.income');
    if (!homeOwnership) nextErrors.homeOwnership = t('riskProfile.validation.homeOwnership');
    if (!Number.isInteger(employmentYears) || employmentYears < 0 || employmentYears > 60) nextErrors.employmentLengthYears = t('riskProfile.validation.employmentLength');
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

  const complete = Boolean(
    monthlyIncome && homeOwnership && employmentLengthYears !== '',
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
        <View style={styles.centered}><IosSpokesSpinner color={theme.primary} size={36} /></View>
      ) : (
        <ScrollView contentContainerStyle={styles.content} keyboardShouldPersistTaps="handled">
          {apiError ? (
            <View style={[styles.alert, { backgroundColor: `${theme.destructive}12`, borderColor: `${theme.destructive}45` }]}>
              <CircleAlert color={theme.destructive} size={18} />
              <AppText style={{ color: theme.destructive, flex: 1, fontSize: 12.5 }}>{apiError}</AppText>
            </View>
          ) : null}

          <View style={[styles.statusCard, { backgroundColor: complete ? `${theme.success}12` : `${theme.warning}12`, borderColor: complete ? `${theme.success}42` : `${theme.warning}42` }]}>
            {complete ? <CheckCircle2 color={theme.success} size={19} /> : <CircleAlert color={theme.warning} size={19} />}
            <View style={{ flex: 1 }}>
              <AppText style={{ fontSize: 13.5, lineHeight: 19 }} variant="bodyStrong">{complete ? t('riskProfile.completeTitle') : t('riskProfile.incompleteTitle')}</AppText>
              <AppText color="mutedForeground" style={{ marginTop: 2, fontSize: 11.5, lineHeight: 16 }} variant="caption">
                {complete ? t('riskProfile.completeDescription') : t('riskProfile.incompleteDescription')}
              </AppText>
            </View>
          </View>

          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <AppText style={{ fontSize: 16, lineHeight: 22, fontWeight: '700' }} variant="bodyStrong">{t('riskProfile.financialTitle')}</AppText>
            <AppText color="mutedForeground" style={{ marginTop: 2, fontSize: 11.5 }} variant="caption">{t('riskProfile.financialDescription')}</AppText>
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

          {saved ? <View style={[styles.alert, { backgroundColor: `${theme.success}12`, borderColor: `${theme.success}42` }]}><CheckCircle2 color={theme.success} size={18} /><AppText color="success" style={{ fontSize: 12.5 }}>{t('riskProfile.saved')}</AppText></View> : null}
          <AppButton accessibilityLabel={t('riskProfile.save')} loading={saving} onPress={() => void save()} style={{ minHeight: 45 }} textStyle={{ fontSize: 13.5 }}>{t('riskProfile.save')}</AppButton>
        </ScrollView>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  alert: { alignItems: 'center', borderRadius: radii.md, borderWidth: 1, flexDirection: 'row', gap: spacing.xs, padding: spacing.sm },
  card: { borderRadius: radii.lg, borderWidth: 1, gap: spacing.xs, padding: spacing.md },
  centered: { alignItems: 'center', flex: 1, justifyContent: 'center' },
  content: { gap: spacing.sm, padding: spacing.sm, paddingBottom: spacing.lg },
  fields: { gap: spacing.sm, marginTop: spacing.md },
  modalBackdrop: { backgroundColor: 'rgba(0, 0, 0, 0.48)', flex: 1, justifyContent: 'flex-end' },
  modalHeader: { alignItems: 'center', borderBottomWidth: StyleSheet.hairlineWidth, flexDirection: 'row', justifyContent: 'space-between', padding: spacing.md },
  modalSheet: { borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl, overflow: 'hidden' },
  option: { borderBottomWidth: StyleSheet.hairlineWidth, paddingHorizontal: spacing.md, paddingVertical: spacing.md },
  sectionTitle: { alignItems: 'center', flexDirection: 'row', gap: spacing.xs, marginBottom: 2 },
  select: { alignItems: 'center', borderRadius: radii.md, borderWidth: 1, flexDirection: 'row', minHeight: 48, paddingHorizontal: spacing.sm },
  statusCard: { alignItems: 'center', borderRadius: radii.lg, borderWidth: 1, flexDirection: 'row', gap: spacing.xs, padding: spacing.sm },
});
