import { modernBankingColors } from '@/theme/tokens';
import React,{ useCallback, useEffect, useState } from 'react';
import {
ActivityIndicator,
Pressable,
ScrollView,
Switch,
TextInput,
TouchableOpacity,
View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { Check, Minus, Plus } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { GradientHeader } from '@/components/navigation/app-header';
import { financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { getLoanProductNameTranslationKey } from '@/features/finance/utils/loan-product-translations';
import {
AUTO_INVEST_RISK_OPTIONS,
AUTO_INVEST_TERM_OPTIONS,
type AutoInvestRiskLevel,
type AutoInvestTermCriterion,
} from '@/features/investor/const/auto-invest.const';
import { styles as contentStyles } from '@/styles/auto-invest-setup-content.styles';
import { styles as screenStyles } from '@/styles/auto-invest-setup-screen.styles';
import { useI18n } from '@/i18n';
import { useResponsive } from '@/hooks/use-responsive';
import { useAppTheme } from '@/theme/theme-provider';

const RISK_PRESENTATION: Record<
  AutoInvestRiskLevel,
  {
    background: string;
    color: string;
    description: string;
    label: string;
  }
> = {
  LOW: {
    background: modernBankingColors.successBackground,
    color: modernBankingColors.success,
    description: 'An toàn, rủi ro thấp',
    label: 'Thấp',
  },
  MEDIUM: {
    background: '#FFF8E5',
    color: modernBankingColors.warning,
    description: 'Cân bằng, rủi ro vừa',
    label: 'Trung bình',
  },
  HIGH: {
    background: modernBankingColors.errorBackground,
    color: modernBankingColors.error,
    description: 'Lợi nhuận & rủi ro cao',
    label: 'Cao',
  },
};

function formatNumberWithDots(val: string): string {
  const digits = val.replace(/\D/g, '');
  if (!digits) return '';
  return Number(digits).toLocaleString('vi-VN');
}

function parseRawNumber(val: string): number {
  const digits = val.replace(/\D/g, '');
  return digits ? Number(digits) : 0;
}

function isMultipleOf100k(val: string): boolean {
  const num = parseRawNumber(val);
  return num > 0 && num % 100_000 === 0;
}

type FieldProps = {
  errorText?: string | null;
  label: string;
  onChangeText: (value: string) => void;
  placeholder?: string;
  value: string;
};

function MoneyField({ errorText, label, onChangeText, placeholder, value }: FieldProps) {
  return (
    <View style={contentStyles.fieldBlock}>
      <View style={contentStyles.labelRow}>
        <AppText style={contentStyles.fieldLabel}>{label}</AppText>
      </View>
      <View style={[contentStyles.inputShell, Boolean(errorText) && { borderColor: modernBankingColors.error }]}>
        <TextInput
          keyboardType="number-pad"
          onChangeText={(text) => onChangeText(formatNumberWithDots(text))}
          placeholder={placeholder}
          placeholderTextColor={modernBankingColors.textMuted}
          style={contentStyles.moneyInput}
          value={value}
        />
        <AppText style={contentStyles.currency}>VND</AppText>
      </View>
      {Boolean(errorText) && <AppText style={contentStyles.fieldError}>{errorText}</AppText>}
    </View>
  );
}

function Checkbox({
  checked,
  compact,
  label,
  onPress,
  primaryColor,
}: {
  checked: boolean;
  compact?: boolean;
  label: string;
  onPress: () => void;
  primaryColor: string;
}) {
  return (
    <Pressable onPress={onPress} style={[contentStyles.checkboxRow, compact && { width: '100%' }]}>
      <View
        style={[
          contentStyles.checkbox,
          checked && { backgroundColor: primaryColor, borderColor: primaryColor },
        ]}
      >
        {checked && <Check color={modernBankingColors.white} size={10} strokeWidth={3} />}
      </View>
      <AppText style={contentStyles.checkboxLabel}>{label}</AppText>
    </Pressable>
  );
}

function SectionTitle({ number, primaryColor, title }: { number: number; primaryColor: string; title: string }) {
  return (
    <View style={contentStyles.sectionTitleRow}>
      <View style={[contentStyles.sectionNumber, { backgroundColor: primaryColor }]}> 
        <AppText style={contentStyles.sectionNumberText}>{number}</AppText>
      </View>
      <AppText style={contentStyles.sectionTitle}>{title}</AppText>
    </View>
  );
}

export function AutoInvestSetupScreen() {
  const router = useRouter();
  const routeParams = useLocalSearchParams<{ mode?: string }>();
  const isEditMode = routeParams.mode === 'edit';
  const insets = useSafeAreaInsets();
  const { mode, theme } = useAppTheme();
  const isDark = mode === 'dark';
  const { contentMaxWidth, horizontalPadding, isCompact } = useResponsive();
  const { t } = useI18n();

  // 1. Budget inputs (default empty with placeholders)
  const [budget, setBudget] = useState('');
  const [perLoan, setPerLoan] = useState('');
  const [perBorrower, setPerBorrower] = useState('');

  // 2. Expected interest rate (default 0 - 20%/year, limit 0 to 20)
  const [minimumRate, setMinimumRate] = useState(0);
  const [maximumRate, setMaximumRate] = useState(20);
  const [minRateText, setMinRateText] = useState('0');
  const [maxRateText, setMaxRateText] = useState('20');

  // 3. Other items start unselected
  const [termCriteria, setTermCriteria] = useState<AutoInvestTermCriterion[]>([]);
  const [riskLevels, setRiskLevels] = useState<AutoInvestRiskLevel[]>([]);
  const [selectedProducts, setSelectedProducts] = useState<number[]>([]);
  const [autoReinvest, setAutoReinvest] = useState(false);
  const [configVersion, setConfigVersion] = useState<number | null>(null);
  const [originalLimits, setOriginalLimits] = useState<{
    budget: number;
    perBorrower: number;
    perLoan: number;
  } | null>(null);
  const [originalConfig, setOriginalConfig] = useState<string | null>(null);

  const loadProducts = useCallback(() => financeApi.investorLoanProducts(), []);
  const { data: products, error, loading, reload } = useFinanceResource(loadProducts);

  useEffect(() => {
    if (!isEditMode) return;
    let active = true;
    void financeApi.autoInvest().then((config) => {
      if (!active || !config) return;
      setBudget(formatNumberWithDots(String(Number(config.totalBudget))));
      setPerLoan(formatNumberWithDots(String(Number(config.perLoanAmount))));
      setPerBorrower(formatNumberWithDots(String(Number(config.perBorrowerLimit))));
      setOriginalLimits({
        budget: Number(config.totalBudget),
        perBorrower: Number(config.perBorrowerLimit),
        perLoan: Number(config.perLoanAmount),
      });
      setOriginalConfig(JSON.stringify(config));
      setMinimumRate(Number(config.minInterestRate));
      setMaximumRate(Number(config.maxInterestRate));
      setMinRateText(String(Number(config.minInterestRate)));
      setMaxRateText(String(Number(config.maxInterestRate)));
      const savedTermRanges = Array.isArray(config.termRanges) ? config.termRanges : [];
      setTermCriteria(
        (Object.keys(AUTO_INVEST_TERM_OPTIONS) as AutoInvestTermCriterion[]).filter(
          (criterion) => {
            const option = AUTO_INVEST_TERM_OPTIONS[criterion];
            return savedTermRanges.some(
              (range) =>
                range.minMonths === option.minMonths && range.maxMonths === option.maxMonths,
            );
          },
        ),
      );
      setRiskLevels(Array.isArray(config.riskLevels) ? config.riskLevels : []);
      setSelectedProducts(Array.isArray(config.loanProductIds) ? config.loanProductIds : []);
      setAutoReinvest(config.autoReinvest);
      setConfigVersion(
        Number.isInteger(config.configVersion) && config.configVersion >= 1
          ? config.configVersion
          : null,
      );
    });
    return () => {
      active = false;
    };
  }, [isEditMode]);

  const termRanges = termCriteria.map((criterion) => AUTO_INVEST_TERM_OPTIONS[criterion]);

  const handleBack = () => {
    if (router.canGoBack()) {
      router.back();
      return;
    }

    router.replace('/investments/auto-invest');
  };

  const toggleValue = <T,>(value: T, values: T[], setter: React.Dispatch<React.SetStateAction<T[]>>) => {
    setter(values.includes(value) ? values.filter((item) => item !== value) : [...values, value]);
  };

  // Interest rate steppers and inputs
  const handleMinStep = (delta: number) => {
    const next = Math.max(0, Math.min(maximumRate, minimumRate + delta));
    setMinimumRate(next);
    setMinRateText(String(next));
  };

  const handleMaxStep = (delta: number) => {
    const next = Math.max(minimumRate, Math.min(20, maximumRate + delta));
    setMaximumRate(next);
    setMaxRateText(String(next));
  };

  const handleMinRateTextChange = (text: string) => {
    const cleaned = text.replace(/[^0-9]/g, '');
    setMinRateText(cleaned);
    if (cleaned.length > 0) {
      const num = parseInt(cleaned, 10);
      if (!isNaN(num)) {
        setMinimumRate(Math.max(0, Math.min(maximumRate, num)));
      }
    }
  };

  const handleMinRateBlur = () => {
    let num = parseInt(minRateText, 10);
    if (isNaN(num) || num < 0) num = 0;
    if (num > maximumRate) num = maximumRate;
    setMinimumRate(num);
    setMinRateText(String(num));
  };

  const handleMaxRateTextChange = (text: string) => {
    const cleaned = text.replace(/[^0-9]/g, '');
    setMaxRateText(cleaned);
    if (cleaned.length > 0) {
      const num = parseInt(cleaned, 10);
      if (!isNaN(num)) {
        setMaximumRate(Math.max(minimumRate, Math.min(20, num)));
      }
    }
  };

  const handleMaxRateBlur = () => {
    let num = parseInt(maxRateText, 10);
    if (isNaN(num) || num < minimumRate) num = minimumRate;
    if (num > 20) num = 20;
    setMaximumRate(num);
    setMaxRateText(String(num));
  };

  // Validation calculations
  const budgetNum = parseRawNumber(budget);
  const perLoanNum = parseRawNumber(perLoan);
  const perBorrowerNum = parseRawNumber(perBorrower);

  const budgetError =
    budget.length > 0 && !isMultipleOf100k(budget)
      ? 'Số tiền phải là bội số của 100.000 VNĐ'
      : null;

  const perLoanError =
    perLoan.length > 0
      ? !isMultipleOf100k(perLoan)
        ? 'Số tiền phải là bội số của 100.000 VNĐ'
        : budgetNum > 0 && perLoanNum > budgetNum
          ? 'Không được lớn hơn hạn mức Auto Invest'
          : null
      : null;

  const perBorrowerError =
    perBorrower.length > 0
      ? !isMultipleOf100k(perBorrower)
        ? 'Số tiền phải là bội số của 100.000 VNĐ'
        : budgetNum > 0 && perBorrowerNum > budgetNum
          ? 'Không được lớn hơn hạn mức Auto Invest'
          : perLoanNum > 0 && perBorrowerNum < perLoanNum
            ? 'Không được nhỏ hơn mức đầu tư mỗi khoản'
            : null
      : null;

  // Complete validation check: must fill all fields correctly
  const isBudgetValid = budget.length > 0 && isMultipleOf100k(budget);
  const isPerLoanValid = perLoan.length > 0 && isMultipleOf100k(perLoan) && perLoanNum <= budgetNum;
  const isPerBorrowerValid =
    perBorrower.length > 0 &&
    isMultipleOf100k(perBorrower) &&
    perBorrowerNum <= budgetNum &&
    perBorrowerNum >= perLoanNum;
  const isRateValid = minimumRate >= 0 && maximumRate <= 20 && minimumRate <= maximumRate;
  const isTermsValid = termCriteria.length > 0;
  const isRisksValid = riskLevels.length > 0;
  const isProductsValid = Boolean(products && products.length > 0 && selectedProducts.length > 0);

  const isFormValid =
    isBudgetValid &&
    isPerLoanValid &&
    isPerBorrowerValid &&
    isRateValid &&
    isTermsValid &&
    isRisksValid &&
    isProductsValid &&
    (!isEditMode || configVersion !== null);

  const handleContinue = () => {
    if (!isFormValid) return;

    router.push({
      pathname: '/investments/auto-invest-confirmation',
      params: {
        autoReinvest: String(autoReinvest),
        budget,
        ...(configVersion === null ? {} : { configVersion: String(configVersion) }),
        ...(originalLimits
          ? {
              originalBudget: String(originalLimits.budget),
              originalPerBorrower: String(originalLimits.perBorrower),
              originalPerLoan: String(originalLimits.perLoan),
            }
          : {}),
        ...(originalConfig ? { originalConfig } : {}),
        mode: isEditMode ? 'edit' : 'setup',
        maximumRate: String(maximumRate),
        minimumRate: String(minimumRate),
        perBorrower,
        perLoan,
        loanProductIds: JSON.stringify(selectedProducts),
        riskLevels: JSON.stringify(riskLevels),
        termRanges: JSON.stringify(termRanges),
      },
    });
  };

  return (
    <View style={[screenStyles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        onBack={handleBack}
        subtitle={isEditMode ? 'Cập nhật phạm vi ủy quyền' : 'Bước 1/3: Cài đặt tiêu chí'}
        title={isEditMode ? 'Chỉnh sửa đầu tư tự động' : 'Thiết lập đầu tư tự động'}
      />

      <ScrollView
        contentContainerStyle={[
          contentStyles.content,
          {
            maxWidth: contentMaxWidth,
            paddingBottom: Math.max(insets.bottom, 16) + 24,
            paddingHorizontal: horizontalPadding,
          },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Section 1: Hạn mức đầu tư */}
        <SectionTitle number={1} primaryColor={theme.primary} title="Hạn mức đầu tư" />
        <MoneyField
          errorText={budgetError}
          label="Hạn mức Auto Invest"
          onChangeText={setBudget}
          placeholder="Ví dụ: 10.000.000"
          value={budget}
        />
        <MoneyField
          errorText={perLoanError}
          label="Mức đầu tư tối đa cho mỗi khoản vay"
          onChangeText={setPerLoan}
          placeholder="Ví dụ: 500.000"
          value={perLoan}
        />
        <MoneyField
          errorText={perBorrowerError}
          label="Hạn mức mỗi người vay"
          onChangeText={setPerBorrower}
          placeholder="Ví dụ: 1.000.000"
          value={perBorrower}
        />

        {/* Section 2: Tiêu chí lựa chọn khoản vay */}
        <SectionTitle number={2} primaryColor={theme.primary} title="Tiêu chí lựa chọn khoản vay" />
        
        {/* Lãi suất mong muốn (%/năm) với 2 nút - + mỗi bên */}
        <View style={contentStyles.labelRow}>
          <AppText style={contentStyles.fieldLabel}>Lãi suất mong muốn (%/năm)</AppText>
        </View>

        <View style={contentStyles.steppersRow}>
          {/* Min Rate Stepper */}
          <View style={contentStyles.stepperCol}>
            <AppText style={contentStyles.stepperSublabel}>Tối thiểu</AppText>
            <View style={contentStyles.stepperBox}>
              <TouchableOpacity
                disabled={minimumRate <= 0}
                onPress={() => handleMinStep(-1)}
                style={[contentStyles.stepBtn, minimumRate <= 0 && contentStyles.stepBtnDisabled]}
              >
                <Minus color={minimumRate <= 0 ? modernBankingColors.textMuted : modernBankingColors.textPrimary} size={15} />
              </TouchableOpacity>

              <View style={contentStyles.stepInputShell}>
                <TextInput
                  keyboardType="number-pad"
                  maxLength={2}
                  onBlur={handleMinRateBlur}
                  onChangeText={handleMinRateTextChange}
                  selectTextOnFocus
                  style={contentStyles.stepInput}
                  value={minRateText}
                />
                <AppText style={contentStyles.stepPercent}>%</AppText>
              </View>

              <TouchableOpacity
                disabled={minimumRate >= maximumRate}
                onPress={() => handleMinStep(1)}
                style={[
                  contentStyles.stepBtn,
                  minimumRate >= maximumRate && contentStyles.stepBtnDisabled,
                ]}
              >
                <Plus color={minimumRate >= maximumRate ? modernBankingColors.textMuted : modernBankingColors.textPrimary} size={15} />
              </TouchableOpacity>
            </View>
          </View>

          <View style={contentStyles.stepperDivider}>
            <AppText style={contentStyles.stepperDividerText}>đến</AppText>
          </View>

          {/* Max Rate Stepper */}
          <View style={contentStyles.stepperCol}>
            <AppText style={contentStyles.stepperSublabel}>Tối đa</AppText>
            <View style={contentStyles.stepperBox}>
              <TouchableOpacity
                disabled={maximumRate <= minimumRate}
                onPress={() => handleMaxStep(-1)}
                style={[
                  contentStyles.stepBtn,
                  maximumRate <= minimumRate && contentStyles.stepBtnDisabled,
                ]}
              >
                <Minus color={maximumRate <= minimumRate ? modernBankingColors.textMuted : modernBankingColors.textPrimary} size={15} />
              </TouchableOpacity>

              <View style={contentStyles.stepInputShell}>
                <TextInput
                  keyboardType="number-pad"
                  maxLength={2}
                  onBlur={handleMaxRateBlur}
                  onChangeText={handleMaxRateTextChange}
                  selectTextOnFocus
                  style={contentStyles.stepInput}
                  value={maxRateText}
                />
                <AppText style={contentStyles.stepPercent}>%</AppText>
              </View>

              <TouchableOpacity
                disabled={maximumRate >= 20}
                onPress={() => handleMaxStep(1)}
                style={[contentStyles.stepBtn, maximumRate >= 20 && contentStyles.stepBtnDisabled]}
              >
                <Plus color={maximumRate >= 20 ? modernBankingColors.textMuted : modernBankingColors.textPrimary} size={15} />
              </TouchableOpacity>
            </View>
          </View>
        </View>
        <AppText style={contentStyles.rateHelperText}>* Giới hạn từ 0% đến 20%/năm</AppText>

        {/* Kỳ hạn khoản vay */}
        <AppText style={contentStyles.groupLabel}>Kỳ hạn khoản vay</AppText>
        <View
          accessibilityValue={{
            text: termRanges
              .map(({ minMonths, maxMonths }) => `${minMonths}-${maxMonths} tháng`)
              .join(', '),
          }}
          style={contentStyles.optionsWrap}
        >
          {(Object.keys(AUTO_INVEST_TERM_OPTIONS) as AutoInvestTermCriterion[]).map(
            (criterion) => {
              const { minMonths, maxMonths } = AUTO_INVEST_TERM_OPTIONS[criterion];
              return (
                <Checkbox
                  checked={termCriteria.includes(criterion)}
                  compact={isCompact}
                  key={criterion}
                  label={`${minMonths}-${maxMonths} tháng`}
                  onPress={() => toggleValue(criterion, termCriteria, setTermCriteria)}
                  primaryColor={theme.primary}
                />
              );
            },
          )}
        </View>

        {/* Mức độ rủi ro */}
        <View style={contentStyles.labelRow}>
          <AppText style={contentStyles.groupLabel}>Mức độ rủi ro</AppText>
        </View>
        <View style={[contentStyles.riskRow, isCompact && { flexDirection: 'column' }]}>
          {AUTO_INVEST_RISK_OPTIONS.map((riskLevel) => {
            const selected = riskLevels.includes(riskLevel);
            const presentation = RISK_PRESENTATION[riskLevel];
            return (
              <Pressable
                key={riskLevel}
                onPress={() => toggleValue(riskLevel, riskLevels, setRiskLevels)}
                style={[
                  contentStyles.riskCard,
                  isCompact && { minHeight: 'auto' as any, width: '100%' },
                  {
                    backgroundColor: presentation.background,
                    borderColor: selected ? presentation.color : modernBankingColors.border,
                  },
                ]}
              >
                <View style={contentStyles.riskTitleRow}>
                  <View
                    style={[
                      contentStyles.checkbox,
                      selected && {
                        backgroundColor: presentation.color,
                        borderColor: presentation.color,
                      },
                    ]}
                  >
                    {selected && <Check color={modernBankingColors.white} size={10} strokeWidth={3} />}
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText
                      numberOfLines={1}
                      style={[contentStyles.riskTitle, { color: presentation.color }]}
                    >
                      {presentation.label}
                    </AppText>
                  </View>
                </View>
                <AppText numberOfLines={2} style={contentStyles.riskDescription}>
                  {presentation.description}
                </AppText>
              </Pressable>
            );
          })}
        </View>

        {/* Loại khoản vay */}
        <AppText style={contentStyles.groupLabel}>Loại khoản vay</AppText>
        {loading && <ActivityIndicator color={theme.primary} style={contentStyles.loading} />}
        {Boolean(error) && (
          <Pressable onPress={reload} style={contentStyles.errorBox}>
            <AppText style={contentStyles.errorText}>Không thể tải loại khoản vay. Chạm để thử lại.</AppText>
          </Pressable>
        )}
        {!!products?.length && (
          <View style={contentStyles.optionsWrap}>
            {products.map((product) => {
              const nameKey = getLoanProductNameTranslationKey(product.shortName);
              return (
                <Checkbox
                  checked={selectedProducts.includes(product.id)}
                  compact={isCompact}
                  key={product.id}
                  label={nameKey ? t(nameKey) : product.name}
                  onPress={() => toggleValue(product.id, selectedProducts, setSelectedProducts)}
                  primaryColor={theme.primary}
                />
              );
            })}
          </View>
        )}
        {!loading && !error && products?.length === 0 && (
          <View style={contentStyles.errorBox}>
            <AppText style={contentStyles.errorText}>Hiện chưa có sản phẩm vay khả dụng.</AppText>
          </View>
        )}

        {/* Section 3: Tùy chọn nâng cao */}
        <SectionTitle number={3} primaryColor={theme.primary} title="Tùy chọn nâng cao" />
        <View style={contentStyles.toggleRow}>
          <AppText style={contentStyles.toggleLabel}>Tự động tái đầu tư tiền hoàn trả</AppText>
          <Switch
            onValueChange={setAutoReinvest}
            thumbColor={modernBankingColors.white}
            trackColor={{ false: modernBankingColors.textMuted, true: theme.primary }}
            value={autoReinvest}
          />
        </View>

        {/* Nút tiếp tục: luôn hiển thị, bị mờ và vô hiệu hóa khi chưa đạt yêu cầu */}
        <Pressable
          disabled={!isFormValid}
          onPress={handleContinue}
          style={({ pressed }) => [
            contentStyles.continueButton,
            { backgroundColor: isFormValid ? theme.primary : modernBankingColors.disabled },
            !isFormValid && contentStyles.continueButtonDisabled,
            pressed && isFormValid && contentStyles.pressed,
          ]}
        >
          <AppText
            style={[
              contentStyles.continueText,
              !isFormValid && contentStyles.continueTextDisabled,
            ]}
          >
            {isEditMode ? 'Xác nhận thay đổi' : 'Tiếp tục'}
          </AppText>
        </Pressable>
      </ScrollView>
    </View>
  );
}
