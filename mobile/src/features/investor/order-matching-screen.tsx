import { modernBankingColors } from '@/theme/tokens';
import React, { useState, useEffect } from 'react';
import { Alert, ScrollView, StyleSheet, Switch, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { Check, Clock, Coins, Filter, Percent, Sparkles, Zap } from 'lucide-react-native';
import * as SecureStore from 'expo-secure-store';

import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import { GradientHeader } from '@/features/finance/components/account-screens';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useI18n } from '@/i18n/i18n-provider';

const STORAGE_KEY = 'investor_order_matching_criteria';

export interface OrderMatchingCriteria {
  enabled: boolean;
  amountPerLoan: number;
  minInterestRate: number;
  terms: number[];
  riskLevels: ('LOW' | 'MEDIUM' | 'HIGH')[];
}

const DEFAULT_CRITERIA: OrderMatchingCriteria = {
  enabled: true,
  amountPerLoan: 2000000,
  minInterestRate: 14,
  terms: [3, 6, 12],
  riskLevels: ['LOW', 'MEDIUM'],
};

const AMOUNT_PRESETS = [1000000, 2000000, 5000000, 10000000];
const RATE_PRESETS = [12, 14, 16, 18];
const TERM_OPTIONS = [3, 6, 9, 12];
const RISK_OPTIONS: { key: 'LOW' | 'MEDIUM' | 'HIGH'; labelKey: 'ui.investor.lowGrade' | 'ui.investor.mediumGrade' | 'ui.investor.highGrade'; descKey: 'ui.investor.lowRiskCapital' | 'ui.investor.balancedStableReturn' | 'ui.investor.highReturnRisk'; tone: string }[] = [
  { key: 'LOW', labelKey: 'ui.investor.lowGrade', descKey: 'ui.investor.lowRiskCapital', tone: modernBankingColors.success },
  { key: 'MEDIUM', labelKey: 'ui.investor.mediumGrade', descKey: 'ui.investor.balancedStableReturn', tone: modernBankingColors.warning },
  { key: 'HIGH', labelKey: 'ui.investor.highGrade', descKey: 'ui.investor.highReturnRisk', tone: modernBankingColors.error },
];

export function OrderMatchingScreen({ showBack = false }: { showBack?: boolean } = {}) {
  const router = useRouter();
  const theme = useTheme();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const { locale, t } = useI18n();
  const [criteria, setCriteria] = useState<OrderMatchingCriteria>(DEFAULT_CRITERIA);
  const [isSaved, setIsSaved] = useState(false);

  useEffect(() => {
    SecureStore.getItemAsync(STORAGE_KEY).then((data) => {
      if (data) {
        try {
          setCriteria(JSON.parse(data));
        } catch {
        }
      }
    });
  }, []);

  const handleSave = async () => {
    await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(criteria));
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 2500);
    Alert.alert(t('ui.investor.success'), t('ui.investor.savedCriteria'));
  };

  const toggleTerm = (term: number) => {
    setCriteria((prev) => {
      const exists = prev.terms.includes(term);
      const next = exists ? prev.terms.filter((t) => t !== term) : [...prev.terms, term];
      return { ...prev, terms: next.length ? next : [term] };
    });
  };

  const toggleRisk = (risk: 'LOW' | 'MEDIUM' | 'HIGH') => {
    setCriteria((prev) => {
      const exists = prev.riskLevels.includes(risk);
      const next = exists ? prev.riskLevels.filter((r) => r !== risk) : [...prev.riskLevels, risk];
      return { ...prev, riskLevels: next.length ? next : [risk] };
    });
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* Header chuẩn nhận diện thương hiệu PERA */}
      <GradientHeader
        onBack={showBack ? () => (router.canGoBack() ? router.back() : router.replace('/settings')) : undefined}
        subtitle={t('ui.investor.autoInvestSubtitle')}
        title={t('ui.investor.autoInvestTitle')}
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        <View style={{ width: '100%', maxWidth: 520, gap: 8 }}>
          {/* Section 1: Chế độ khớp lệnh */}
          <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.headerLeft}>
                <View
                  style={[
                    styles.iconSquare,
                    { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.15)' : modernBankingColors.warningBackground },
                  ]}
                >
                  <Zap color={theme.primary} size={16} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                    {t('ui.investor.matchingModeTitle')}
                  </AppText>
                  <AppText color="mutedForeground" style={styles.sectionSubtitle}>
                    {criteria.enabled ? t('ui.investor.matchingActive') : t('ui.investor.matchingPaused')}
                  </AppText>
                </View>
              </View>
              <Switch
                onValueChange={(val) => setCriteria((prev) => ({ ...prev, enabled: val }))}
                thumbColor={modernBankingColors.white}
                trackColor={{ false: isDark ? '#4B5563' : '#D1D5DB', true: theme.primary }}
                value={criteria.enabled}
              />
            </View>
            <View style={[styles.hairline, { backgroundColor: isDark ? '#374151' : modernBankingColors.disabled }]} />
          </View>

          {/* Section 2: Số tiền mỗi khoản vay */}
          <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.headerLeft}>
                <View
                  style={[
                    styles.iconSquare,
                    { backgroundColor: isDark ? 'rgba(59, 130, 246, 0.15)' : modernBankingColors.primaryLight },
                  ]}
                >
                  <Coins color={isDark ? '#60A5FA' : modernBankingColors.primary} size={16} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                    {t('ui.investor.amountPerLoan')}
                  </AppText>
                  <AppText color="mutedForeground" style={styles.sectionSubtitle}>
                    {t('ui.investor.amountPerLoanDescription')}
                  </AppText>
                </View>
              </View>
            </View>
            <View style={[styles.hairline, { backgroundColor: isDark ? '#374151' : modernBankingColors.disabled }]} />

            <View style={[styles.amountDisplayBox, { backgroundColor: theme.input, borderColor: theme.border }]}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>{t('ui.investor.amountPerLoanUpper')}</AppText>
              <AppText style={[styles.amountText, { color: theme.primary }]}>
                {formatVnd(criteria.amountPerLoan, locale)}
              </AppText>
            </View>

            <View style={styles.presetRow}>
              {AMOUNT_PRESETS.map((amt) => {
                const active = criteria.amountPerLoan === amt;
                return (
                  <TouchableOpacity
                    key={amt}
                    activeOpacity={0.7}
                    onPress={() => setCriteria((prev) => ({ ...prev, amountPerLoan: amt }))}
                    style={[
                      styles.presetChip,
                      {
                        backgroundColor: active
                          ? (isDark ? 'rgba(245, 158, 11, 0.15)' : `${theme.primary}15`)
                          : theme.input,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <AppText
                      style={[
                        styles.presetChipText,
                        {
                          fontWeight: active ? '700' : '500',
                          color: active ? theme.primary : theme.mutedForeground,
                        },
                      ]}
                    >
                      {amt / 1000000} {t('ui.investor.million')}
                    </AppText>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Section 3: Lãi suất kỳ vọng tối thiểu */}
          <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.headerLeft}>
                <View
                  style={[
                    styles.iconSquare,
                    { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.15)' : modernBankingColors.successBackground },
                  ]}
                >
                  <Percent color={modernBankingColors.success} size={16} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                    {t('ui.investor.minimumExpectedRate')}
                  </AppText>
                  <AppText color="mutedForeground" style={styles.sectionSubtitle}>
                    {t('ui.investor.minimumRateDescription')}
                  </AppText>
                </View>
              </View>
            </View>
            <View style={[styles.hairline, { backgroundColor: isDark ? '#374151' : modernBankingColors.disabled }]} />

            <View style={styles.presetRow}>
              {RATE_PRESETS.map((rate) => {
                const active = criteria.minInterestRate === rate;
                return (
                  <TouchableOpacity
                    key={rate}
                    activeOpacity={0.7}
                    onPress={() => setCriteria((prev) => ({ ...prev, minInterestRate: rate }))}
                    style={[
                      styles.presetChip,
                      {
                        backgroundColor: active
                          ? (isDark ? 'rgba(245, 158, 11, 0.15)' : `${theme.primary}15`)
                          : theme.input,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <AppText
                      style={[
                        styles.presetChipText,
                        {
                          fontWeight: active ? '700' : '500',
                          color: active ? theme.primary : theme.mutedForeground,
                        },
                      ]}
                    >
                      ≥ {rate}%/năm
                    </AppText>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Section 4: Khẩu vị rủi ro & Đánh giá AI */}
          <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.headerLeft}>
                <View
                  style={[
                    styles.iconSquare,
                    { backgroundColor: isDark ? 'rgba(168, 85, 247, 0.15)' : '#F3E8FF' },
                  ]}
                >
                  <Filter color={isDark ? '#C084FC' : '#9333EA'} size={16} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                    {t('ui.investor.riskAndAi')}
                  </AppText>
                  <AppText color="mutedForeground" style={styles.sectionSubtitle}>
                    {t('ui.investor.riskAndAiDescription')}
                  </AppText>
                </View>
              </View>
            </View>
            <View style={[styles.hairline, { backgroundColor: isDark ? '#374151' : modernBankingColors.disabled }]} />

            <View style={{ gap: 8, marginTop: 4 }}>
              {RISK_OPTIONS.map((opt, idx) => {
                const selected = criteria.riskLevels.includes(opt.key);
                return (
                  <TouchableOpacity
                    key={opt.key}
                    activeOpacity={0.75}
                    onPress={() => toggleRisk(opt.key)}
                    style={[
                      styles.riskRow,
                      {
                        backgroundColor: selected ? `${opt.tone}10` : theme.input,
                        borderColor: selected ? opt.tone : theme.border,
                      },
                    ]}
                  >
                    <View style={{ flex: 1, marginRight: 10 }}>
                      <AppText style={[styles.riskTitle, { color: opt.tone }]}>
                        {t(opt.labelKey)}
                      </AppText>
                      <AppText color="mutedForeground" style={styles.riskDesc}>
                        {t(opt.descKey)}
                      </AppText>
                    </View>
                    <View
                      style={[
                        styles.radioBox,
                        {
                          borderColor: selected ? opt.tone : (isDark ? '#4B5563' : modernBankingColors.border),
                          backgroundColor: selected ? opt.tone : 'transparent',
                        },
                      ]}
                    >
                      {selected ? <Check color={modernBankingColors.white} size={12} strokeWidth={3} /> : null}
                    </View>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Section 5: Kỳ hạn khoản vay */}
          <View style={[styles.sectionBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.sectionHeaderRow}>
              <View style={styles.headerLeft}>
                <View
                  style={[
                    styles.iconSquare,
                    { backgroundColor: isDark ? 'rgba(13, 148, 136, 0.15)' : '#CCFBF1' },
                  ]}
                >
                  <Clock color={isDark ? '#2DD4BF' : '#0D9488'} size={16} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
                    {t('ui.investor.loanTerm')}
                  </AppText>
                  <AppText color="mutedForeground" style={styles.sectionSubtitle}>
                    {t('ui.investor.loanTermDescription')}
                  </AppText>
                </View>
              </View>
            </View>
            <View style={[styles.hairline, { backgroundColor: isDark ? '#374151' : modernBankingColors.disabled }]} />

            <View style={styles.presetRow}>
              {TERM_OPTIONS.map((term) => {
                const active = criteria.terms.includes(term);
                return (
                  <TouchableOpacity
                    key={term}
                    activeOpacity={0.7}
                    onPress={() => toggleTerm(term)}
                    style={[
                      styles.presetChip,
                      {
                        backgroundColor: active
                          ? (isDark ? 'rgba(245, 158, 11, 0.15)' : `${theme.primary}15`)
                          : theme.input,
                        borderColor: active ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <AppText
                      style={[
                        styles.presetChipText,
                        {
                          fontWeight: active ? '700' : '500',
                          color: active ? theme.primary : theme.mutedForeground,
                        },
                      ]}
                    >
                      {t('ui.investor.termOption', { months: term })}
                    </AppText>
                  </TouchableOpacity>
                );
              })}
            </View>
          </View>

          {/* Nút lưu cấu hình */}
          <TouchableOpacity
            activeOpacity={0.8}
            onPress={handleSave}
            style={[styles.saveButton, { backgroundColor: theme.primary, marginTop: 8 }]}
          >
            <Sparkles color={modernBankingColors.white} size={15} />
            <AppText style={styles.saveButtonText}>
              {isSaved ? t('ui.investor.savedCriteriaShort') : t('ui.investor.saveCriteria')}
            </AppText>
          </TouchableOpacity>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    alignItems: 'center',
    paddingBottom: 36,
    paddingHorizontal: 12,
    paddingTop: 14,
  },

  /* Phân mục chuẩn phẳng */
  sectionBlock: {
    padding: 12,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
    width: '100%',
  },
  sectionHeaderRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 5,
  },
  headerLeft: {
    alignItems: 'center',
    flex: 1,
    flexDirection: 'row',
    gap: 9,
  },
  iconSquare: {
    alignItems: 'center',
    borderRadius: 8,
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  sectionSubtitle: {
    fontSize: 13,
    marginTop: 1,
  },
  hairline: {
    height: StyleSheet.hairlineWidth,
    marginBottom: 10,
    width: '100%',
  },

  amountDisplayBox: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    marginBottom: 10,
    paddingVertical: 12,
  },
  microLabel: {
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 0.3,
    marginBottom: 3,
  },
  amountText: {
    fontSize: 19,
    fontWeight: '800',
  },

  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
  },
  presetChip: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    flex: 1,
    minHeight: 38,
    justifyContent: 'center',
    minWidth: 70,
    paddingHorizontal: 8,
  },
  presetChipText: {
    fontSize: 13,
  },

  riskRow: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  riskTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  riskDesc: {
    fontSize: 13,
    marginTop: 2,
  },
  radioBox: {
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: 1.5,
    height: 20,
    justifyContent: 'center',
    width: 20,
  },

  saveButton: {
    alignItems: 'center',
    borderRadius: 12,
    flexDirection: 'row',
    gap: 7,
    height: 48,
    justifyContent: 'center',
    width: '100%',
  },
  saveButtonText: {
    color: modernBankingColors.white,
    fontSize: 14,
    fontWeight: '700',
  },
});
