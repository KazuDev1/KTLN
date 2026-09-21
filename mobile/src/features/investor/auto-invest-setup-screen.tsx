import React, { useCallback, useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Pressable,
  ScrollView,
  Switch,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { Check, ChevronLeft, Info, Minus, Plus } from 'lucide-react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { financeApi, useFinanceResource } from '@/features/finance/api/finance.api';
import { getLoanProductNameTranslationKey } from '@/features/finance/utils/loan-product-translations';
import {
  AUTO_INVEST_TERM_CLASSIFICATION_BY_CRITERION,
  AUTO_INVEST_TERM_OPTIONS,
  type AutoInvestTermCriterion,
} from '@/features/investor/const/auto-invest.const';
import { AutoInvestStepIndicator } from '@/features/investor/components/AutoInvestStepIndicator';
import { styles as contentStyles } from '@/styles/auto-invest-setup-content.styles';
import { styles as screenStyles } from '@/styles/auto-invest-setup-screen.styles';
import { useI18n } from '@/i18n';
import { useAppTheme } from '@/theme/theme-provider';

const RISKS = [
  {
    id: 'Thấp (A)',
    label: 'Thấp',
    grade: 'Hạng A',
    description: 'An toàn, rủi ro thấp',
    color: '#10B981',
    background: '#ECFDF5',
  },
  {
    id: 'Trung bình (B, C)',
    label: 'Trung bình',
    grade: 'Hạng B, C',
    description: 'Cân bằng, rủi ro vừa',
    color: '#F59E0B',
    background: '#FFF8E5',
  },
  {
    id: 'Cao (D, E, F, G)',
    label: 'Cao',
    grade: 'Hạng D, E, F, G',
    description: 'Lợi nhuận & rủi ro cao',
    color: '#EF4444',
    background: '#FEF2F2',
  },
] as const;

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
  onInfoPress?: () => void;
  placeholder?: string;
  value: string;
};

function MoneyField({ errorText, label, onChangeText, onInfoPress, placeholder, value }: FieldProps) {
  return (
    <View style={contentStyles.fieldBlock}>
      <View style={contentStyles.labelRow}>
        <AppText style={contentStyles.fieldLabel}>{label}</AppText>
        {onInfoPress && (
          <TouchableOpacity hitSlop={8} onPress={onInfoPress} style={contentStyles.infoBtn}>
            <Info color="#64748B" size={15} />
          </TouchableOpacity>
        )}
      </View>
      <View style={[contentStyles.inputShell, Boolean(errorText) && { borderColor: '#EF4444' }]}>
        <TextInput
          keyboardType="number-pad"
          onChangeText={(text) => onChangeText(formatNumberWithDots(text))}
          placeholder={placeholder}
          placeholderTextColor="#94A3B8"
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
  label,
  onPress,
  primaryColor,
}: {
  checked: boolean;
  label: string;
  onPress: () => void;
  primaryColor: string;
}) {
  return (
    <Pressable onPress={onPress} style={contentStyles.checkboxRow}>
      <View
        style={[
          contentStyles.checkbox,
          checked && { backgroundColor: primaryColor, borderColor: primaryColor },
        ]}
      >
        {checked && <Check color="#FFFFFF" size={10} strokeWidth={3} />}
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
  const insets = useSafeAreaInsets();
  const { theme } = useAppTheme();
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
  const [risks, setRisks] = useState<string[]>([]);
  const [selectedProducts, setSelectedProducts] = useState<number[]>([]);
  const [autoReinvest, setAutoReinvest] = useState(false);

  const loadProducts = useCallback(() => financeApi.investorLoanProducts(), []);
  const { data: products, error, loading, reload } = useFinanceResource(loadProducts);

  const termClassifications = termCriteria.map(
    (criterion) => AUTO_INVEST_TERM_CLASSIFICATION_BY_CRITERION[criterion],
  );
  const selectedProductNames = products
    ?.filter((product) => selectedProducts.includes(product.id))
    .map((product) => {
      const nameKey = getLoanProductNameTranslationKey(product.shortName);
      return nameKey ? t(nameKey) : product.name;
    }) ?? [];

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

  const showMultipleInfo = () => {
    Alert.alert(
      'Quy định số tiền đầu tư',
      'Số tiền nhập vào phải là bội số của 100.000 VNĐ (Ví dụ: 500.000, 1.000.000, 10.000.000 VNĐ).',
      [{ text: 'Đã hiểu' }],
    );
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
          ? 'Không được lớn hơn tổng ngân sách'
          : null
      : null;

  const perBorrowerError =
    perBorrower.length > 0
      ? !isMultipleOf100k(perBorrower)
        ? 'Số tiền phải là bội số của 100.000 VNĐ'
        : budgetNum > 0 && perBorrowerNum > budgetNum
          ? 'Không được lớn hơn tổng ngân sách'
          : null
      : null;

  // Complete validation check: must fill all fields correctly
  const isBudgetValid = budget.length > 0 && isMultipleOf100k(budget);
  const isPerLoanValid = perLoan.length > 0 && isMultipleOf100k(perLoan) && perLoanNum <= budgetNum;
  const isPerBorrowerValid =
    perBorrower.length > 0 && isMultipleOf100k(perBorrower) && perBorrowerNum <= budgetNum;
  const isRateValid = minimumRate >= 0 && maximumRate <= 20 && minimumRate <= maximumRate;
  const isTermsValid = termCriteria.length > 0;
  const isRisksValid = risks.length > 0;
  const isProductsValid = Boolean(products && products.length > 0 && selectedProducts.length > 0);

  const isFormValid =
    isBudgetValid &&
    isPerLoanValid &&
    isPerBorrowerValid &&
    isRateValid &&
    isTermsValid &&
    isRisksValid &&
    isProductsValid;

  const handleContinue = () => {
    if (!isFormValid) return;

    router.push({
      pathname: '/investments/auto-invest-confirmation',
      params: {
        autoReinvest: String(autoReinvest),
        budget,
        maximumRate: String(maximumRate),
        minimumRate: String(minimumRate),
        perBorrower,
        perLoan,
        productNames: JSON.stringify(selectedProductNames),
        risks: JSON.stringify(risks),
        termClassifications: JSON.stringify(termClassifications),
      },
    });
  };

  return (
    <View style={screenStyles.container}>
      <StatusBar style="dark" />

      <View style={[screenStyles.navigationBar, { height: 48 + insets.top, paddingTop: insets.top }]}> 
        <Pressable
          accessibilityLabel="Quay lại"
          accessibilityRole="button"
          hitSlop={10}
          onPress={handleBack}
          style={({ pressed }) => [screenStyles.headerAction, pressed && screenStyles.pressed]}
        >
          <ChevronLeft color="#172033" size={22} strokeWidth={2} />
        </Pressable>

        <AppText style={screenStyles.navigationTitle}>Thiết lập đầu tư tự động</AppText>
        <View style={screenStyles.headerAction} />
      </View>

      <ScrollView
        contentContainerStyle={[
          contentStyles.content,
          { paddingBottom: Math.max(insets.bottom, 16) + 24 },
        ]}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <AutoInvestStepIndicator currentStep={1} primaryColor={theme.primary} />

        {/* Section 1: Ngân sách và số tiền đầu tư */}
        <SectionTitle number={1} primaryColor={theme.primary} title="Ngân sách và số tiền đầu tư" />
        <MoneyField
          errorText={budgetError}
          label="Tổng ngân sách dành cho Auto Invest"
          onChangeText={setBudget}
          onInfoPress={showMultipleInfo}
          placeholder="Ví dụ: 10.000.000"
          value={budget}
        />
        <MoneyField
          errorText={perLoanError}
          label="Số tiền đầu tư mỗi khoản"
          onChangeText={setPerLoan}
          onInfoPress={showMultipleInfo}
          placeholder="Ví dụ: 500.000"
          value={perLoan}
        />
        <MoneyField
          errorText={perBorrowerError}
          label="Số tiền tối đa cho một người vay"
          onChangeText={setPerBorrower}
          onInfoPress={showMultipleInfo}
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
                <Minus color={minimumRate <= 0 ? '#94A3B8' : '#0F172A'} size={15} />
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
                <Plus color={minimumRate >= maximumRate ? '#94A3B8' : '#0F172A'} size={15} />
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
                <Minus color={maximumRate <= minimumRate ? '#94A3B8' : '#0F172A'} size={15} />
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
                <Plus color={maximumRate >= 20 ? '#94A3B8' : '#0F172A'} size={15} />
              </TouchableOpacity>
            </View>
          </View>
        </View>
        <AppText style={contentStyles.rateHelperText}>* Giới hạn từ 0% đến 20%/năm</AppText>

        {/* Kỳ hạn khoản vay */}
        <AppText style={contentStyles.groupLabel}>Kỳ hạn khoản vay</AppText>
        <View
          accessibilityValue={{ text: termClassifications.join(', ') }}
          style={contentStyles.optionsWrap}
        >
          {AUTO_INVEST_TERM_OPTIONS.map((option) => (
            <Checkbox
              checked={termCriteria.includes(option.criterion)}
              key={option.criterion}
              label={option.label}
              onPress={() => toggleValue(option.criterion, termCriteria, setTermCriteria)}
              primaryColor={theme.primary}
            />
          ))}
        </View>

        {/* Mức độ rủi ro */}
        <View style={contentStyles.labelRow}>
          <AppText style={contentStyles.groupLabel}>Mức độ rủi ro</AppText>
        </View>
        <View style={contentStyles.riskRow}>
          {RISKS.map((risk) => {
            const selected = risks.includes(risk.id);
            return (
              <Pressable
                key={risk.id}
                onPress={() => toggleValue(risk.id, risks, setRisks)}
                style={[
                  contentStyles.riskCard,
                  { backgroundColor: risk.background, borderColor: selected ? risk.color : '#E2E8F0' },
                ]}
              >
                <View style={contentStyles.riskTitleRow}>
                  <View
                    style={[
                      contentStyles.checkbox,
                      selected && { backgroundColor: risk.color, borderColor: risk.color },
                    ]}
                  >
                    {selected && <Check color="#FFFFFF" size={10} strokeWidth={3} />}
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText numberOfLines={1} style={[contentStyles.riskTitle, { color: risk.color }]}>
                      {risk.label}
                    </AppText>
                    <AppText numberOfLines={1} style={[contentStyles.riskGrade, { color: risk.color }]}>
                      {risk.grade}
                    </AppText>
                  </View>
                </View>
                <AppText numberOfLines={2} style={contentStyles.riskDescription}>
                  {risk.description}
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
          <AppText style={contentStyles.toggleLabel}>Cho phép tái đầu tư tự động tiền gốc trả về</AppText>
          <Switch
            onValueChange={setAutoReinvest}
            thumbColor="#FFFFFF"
            trackColor={{ false: '#CBD5E1', true: theme.primary }}
            value={autoReinvest}
          />
        </View>

        {/* Chỉ hiện nút tiếp tục khi đã nhập/chọn đầy đủ các mục */}
        {isFormValid ? (
          <Pressable
            onPress={handleContinue}
            style={({ pressed }) => [
              contentStyles.continueButton,
              { backgroundColor: theme.primary },
              pressed && contentStyles.pressed,
            ]}
          >
            <AppText style={contentStyles.continueText}>Tiếp tục</AppText>
          </Pressable>
        ) : null}
      </ScrollView>
    </View>
  );
}
