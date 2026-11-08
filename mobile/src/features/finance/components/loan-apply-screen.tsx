import { modernBankingColors, typography } from '@/theme/tokens';
import { Briefcase, Calendar, CheckCircle2, ChevronRight, CircleAlert, CircleDollarSign, Clock, Coins, Compass, FileText, GraduationCap, HeartPulse, Home, Info, Minus, PenLine, Percent, Plus, ShieldCheck, Sparkles, TrendingUp, X, XCircle } from 'lucide-react-native';
import * as DocumentPicker from 'expo-document-picker';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Animated,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppButton } from '@/components/ui/app-button';
import { AppText } from '@/components/ui/app-text';
import {
  EmptyState,
  ErrorState,
} from '@/components/finance/finance-ui';
import { GradientHeader } from '@/features/finance/components/account-screens';
import {
  apiErrorMessage,
  financeApi,
  type ApiLoanProduct,
  type LocalLoanSupportingDocument,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';
import {
  alignLoanAmountMax,
  alignLoanAmountMin,
  LOAN_AMOUNT_STEP,
  LOAN_AMOUNT_STEP_ERROR,
} from '@/features/finance/loan-amount.constants';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n';
import type { TranslationKey } from '@/i18n/types';
import {
  RangeSlider,
  LoanSupportingDocumentGrid,
} from '@/components/finance/forms';

type EligibilityReasonCopy = { title: string; description: string };

const DEFAULT_ELIGIBILITY_REASON: EligibilityReasonCopy = {
  title: 'Chưa đáp ứng điều kiện vay vốn',
  description: 'Vui lòng kiểm tra lại thông tin và xử lý các nghĩa vụ cần thiết trước khi đăng ký.',
};

const ELIGIBILITY_REASON_MAP: Record<string, EligibilityReasonCopy> = {
  DEFAULTED_LOAN: {
    title: 'Có khoản vay đang ở trạng thái nợ xấu',
    description: 'Bạn chưa thể đăng ký khoản vay mới khi còn khoản vay bị phân loại nợ xấu. Vui lòng xử lý đầy đủ nghĩa vụ còn lại của khoản vay trước khi đăng ký khoản vay mới.',
  },
  'DEFAULTED LOAN': {
    title: 'Có khoản vay đang ở trạng thái nợ xấu',
    description: 'Bạn chưa thể đăng ký khoản vay mới khi còn khoản vay bị phân loại nợ xấu. Vui lòng xử lý đầy đủ nghĩa vụ còn lại của khoản vay trước khi đăng ký khoản vay mới.',
  },
  E_KYC_REQUIRED: {
    title: 'Chưa hoàn tất xác minh danh tính eKYC',
    description: 'Vui lòng hoàn tất xác minh danh tính để tiếp tục đăng ký khoản vay.',
  },
  EKYC_REQUIRED: {
    title: 'Chưa hoàn tất xác minh danh tính eKYC',
    description: 'Vui lòng hoàn tất xác minh danh tính để tiếp tục đăng ký khoản vay.',
  },
  EKYC_NOT_VERIFIED: {
    title: 'Chưa hoàn tất xác minh danh tính eKYC',
    description: 'Vui lòng hoàn tất xác minh danh tính để tiếp tục đăng ký khoản vay.',
  },
  EKYC_NOT_APPROVED: {
    title: 'Hồ sơ eKYC chưa được duyệt',
    description: 'Vui lòng kiểm tra và bổ sung hồ sơ xác minh danh tính theo hướng dẫn.',
  },
  NOT_BORROWER: {
    title: 'Tài khoản chưa được đăng ký vai trò người vay',
    description: 'Vui lòng liên hệ bộ phận hỗ trợ để được kiểm tra thông tin tài khoản.',
  },
  ACCOUNT_NOT_ACTIVE: {
    title: 'Tài khoản chưa được kích hoạt',
    description: 'Vui lòng hoàn tất các bước kích hoạt tài khoản hoặc liên hệ bộ phận hỗ trợ.',
  },
  TRANSACTION_PIN_NOT_CONFIGURED: {
    title: 'Chưa thiết lập mã PIN giao dịch (Smart OTP)',
    description: 'Hãy thiết lập mã PIN giao dịch để xác nhận các thao tác tài chính an toàn.',
  },
  RISK_DATA_UNAVAILABLE: {
    title: 'Chưa thể đánh giá hồ sơ tín dụng',
    description: 'Thông tin đánh giá tín dụng hiện chưa đầy đủ. Vui lòng thử lại sau hoặc liên hệ hỗ trợ.',
  },
  CREDIT_SCORE_INVALID: {
    title: 'Chưa có kết quả đánh giá tín dụng',
    description: 'Hệ thống chưa thể xác định điểm tín dụng của bạn. Vui lòng thử lại sau.',
  },
  CREDIT_SCORE_UNAVAILABLE: {
    title: 'Chưa có kết quả đánh giá tín dụng',
    description: 'Hệ thống chưa thể xác định điểm tín dụng của bạn. Vui lòng thử lại sau.',
  },
  CREDIT_SCORE_TOO_LOW: {
    title: 'Điểm tín dụng chưa đạt yêu cầu',
    description: 'Bạn chưa đáp ứng mức điểm tín dụng tối thiểu để đăng ký khoản vay.',
  },
  CREDIT_SCORE_INSUFFICIENT: {
    title: 'Hạn mức tín dụng hiện chưa đủ',
    description: 'Hạn mức vay được cấp hiện chưa đáp ứng điều kiện đăng ký khoản vay.',
  },
  INSUFFICIENT_CREDIT_LIMIT: {
    title: 'Hạn mức tín dụng hiện chưa đủ',
    description: 'Hạn mức vay còn lại hiện chưa đáp ứng điều kiện đăng ký khoản vay.',
  },
  BORROWING_LIMIT_EXHAUSTED: {
    title: 'Đã sử dụng hết hạn mức vay',
    description: 'Bạn cần thanh toán các khoản vay hiện có để khôi phục hạn mức trước khi đăng ký khoản vay mới.',
  },
  ACTIVE_LOAN_LIMIT: {
    title: 'Đã đạt số lượng khoản vay tối đa',
    description: 'Vui lòng hoàn tất khoản vay hiện có trước khi đăng ký khoản vay mới.',
  },
  ACTIVE_LOAN_EXISTS: {
    title: 'Đang có khoản vay chưa tất toán',
    description: 'Vui lòng hoàn tất nghĩa vụ của khoản vay hiện có trước khi đăng ký khoản vay mới.',
  },
  MAX_CONCURRENT_LOANS_REACHED: {
    title: 'Đã đạt số lượng khoản vay tối đa',
    description: 'Vui lòng hoàn tất khoản vay hiện có trước khi đăng ký khoản vay mới.',
  },
  OVERDUE_LOAN: {
    title: 'Đang có khoản vay quá hạn',
    description: 'Vui lòng thanh toán hoặc xử lý đầy đủ nghĩa vụ quá hạn trước khi đăng ký khoản vay mới.',
  },
  OVERDUE_LOAN_EXISTS: {
    title: 'Đang có khoản vay quá hạn',
    description: 'Vui lòng thanh toán hoặc xử lý đầy đủ nghĩa vụ quá hạn trước khi đăng ký khoản vay mới.',
  },
  SEVERE_DELINQUENCY: {
    title: 'Lịch sử trả nợ cần được cải thiện',
    description: 'Hồ sơ hiện có nghĩa vụ trả nợ quá hạn nghiêm trọng. Vui lòng xử lý các khoản quá hạn và liên hệ hỗ trợ nếu cần.',
  },
  SERIOUS_DELINQUENT: {
    title: 'Khoản vay đang quá hạn nghiêm trọng',
    description: 'Vui lòng thanh toán hoặc xử lý nghĩa vụ quá hạn và liên hệ hỗ trợ nếu cần.',
  },
  CRITICAL: {
    title: 'Khoản vay đang quá hạn ở mức nghiêm trọng',
    description: 'Vui lòng sớm thanh toán hoặc xử lý nghĩa vụ còn lại của khoản vay.',
  },
  BORROWER_PROFILE_INCOMPLETE: {
    title: 'Thông tin hồ sơ người vay chưa đầy đủ',
    description: 'Vui lòng cập nhật đầy đủ hồ sơ cá nhân trước khi đăng ký khoản vay.',
  },
};

const DEFAULTED_LOAN_STEPS = [
  'Hoàn tất xác minh danh tính eKYC nếu chưa hoàn tất.',
  'Thanh toán/xử lý khoản vay đang ở trạng thái nợ xấu.',
  'Đảm bảo không còn nghĩa vụ quá hạn chưa xử lý.',
];

const MAX_SUPPORTING_DOCUMENTS = 5;
const MAX_SUPPORTING_DOCUMENT_SIZE = 10 * 1024 * 1024;
const SUPPORTED_DOCUMENT_TYPES = ['application/pdf', 'image/jpeg', 'image/png'];

function inferDocumentMime(name: string, mimeType?: string | null) {
  if (mimeType && SUPPORTED_DOCUMENT_TYPES.includes(mimeType)) return mimeType;
  const extension = name.split('.').pop()?.toLowerCase();
  if (extension === 'pdf') return 'application/pdf';
  if (extension === 'jpg' || extension === 'jpeg') return 'image/jpeg';
  if (extension === 'png') return 'image/png';
  return null;
}

function getInterestSliderStep(min: number, max: number) {
  return max > min ? 0.01 : 0.1;
}

function getFrequencyKey(
  value: string | undefined,
  plural: boolean,
): 'month' | 'months' | 'year' | 'years' | 'week' | 'weeks' | 'day' | 'days' {
  const normalized = (value ?? '')
    .trim()
    .toLowerCase()
    .replaceAll(' ', '')
    .replaceAll('_', '')
    .replaceAll('-', '');
  if (normalized.includes('year')) return plural ? 'years' : 'year';
  if (normalized.includes('week')) return plural ? 'weeks' : 'week';
  if (normalized.includes('day')) return plural ? 'days' : 'day';
  return plural ? 'months' : 'month';
}

type LoanIntentTranslationKey = Extract<TranslationKey, `finance.loanApply.form.intentOptions.${string}`>;
type FrequencyTranslationKey = Extract<TranslationKey, `finance.loanApply.frequency.${string}`>;
type LoanProductNameKey = Extract<TranslationKey, `finance.loanProducts.${string}.name`>;
type LoanProductDescriptionKey = Extract<TranslationKey, `finance.loanProducts.${string}.description`>;
type FrequencyKey = ReturnType<typeof getFrequencyKey>;

const loanIntentTranslationKeys: Partial<Record<string, LoanIntentTranslationKey>> = {
  PERSONAL: 'finance.loanApply.form.intentOptions.PERSONAL',
  EDUCATION: 'finance.loanApply.form.intentOptions.EDUCATION',
  MEDICAL: 'finance.loanApply.form.intentOptions.MEDICAL',
  VENTURE: 'finance.loanApply.form.intentOptions.VENTURE',
  HOMEIMPROVEMENT: 'finance.loanApply.form.intentOptions.HOMEIMPROVEMENT',
  DEBTCONSOLIDATION: 'finance.loanApply.form.intentOptions.DEBTCONSOLIDATION',
};

const frequencyTranslationKeys: Record<FrequencyKey, FrequencyTranslationKey> = {
  month: 'finance.loanApply.frequency.month',
  months: 'finance.loanApply.frequency.months',
  year: 'finance.loanApply.frequency.year',
  years: 'finance.loanApply.frequency.years',
  week: 'finance.loanApply.frequency.week',
  weeks: 'finance.loanApply.frequency.weeks',
  day: 'finance.loanApply.frequency.day',
  days: 'finance.loanApply.frequency.days',
};

const loanProductTranslationKeys: Partial<Record<string, {
  name: LoanProductNameKey;
  description: LoanProductDescriptionKey;
}>> = {
  P2PC: {
    name: 'finance.loanProducts.P2PC.name',
    description: 'finance.loanProducts.P2PC.description',
  },
  P2PS: {
    name: 'finance.loanProducts.P2PS.name',
    description: 'finance.loanProducts.P2PS.description',
  },
  P2PH: {
    name: 'finance.loanProducts.P2PH.name',
    description: 'finance.loanProducts.P2PH.description',
  },
  P2PA: {
    name: 'finance.loanProducts.P2PA.name',
    description: 'finance.loanProducts.P2PA.description',
  },
  P2PB: {
    name: 'finance.loanProducts.P2PB.name',
    description: 'finance.loanProducts.P2PB.description',
  },
};

function formatEligibilityReason(reason: string): EligibilityReasonCopy {
  return ELIGIBILITY_REASON_MAP[reason.trim().toUpperCase()] ?? DEFAULT_ELIGIBILITY_REASON;
}

function normalizeDecimalInput(value: string) {
  return value.trim().replace(',', '.');
}

function parseFiniteDecimal(value: string) {
  const normalized = normalizeDecimalInput(value);
  if (!normalized || normalized === '.' || normalized === '-') return null;
  const parsed = Number(normalized);
  return Number.isFinite(parsed) ? parsed : null;
}

function getProductBadgeInfo(shortName: string, isDark: boolean) {
  switch (shortName) {
    case 'P2PC':
      return {
        icon: Coins,
        color: isDark ? '#60A5FA' : modernBankingColors.primary,
        bgColor: isDark ? 'rgba(59, 130, 246, 0.15)' : modernBankingColors.primaryLight,
      };
    case 'P2PS':
      return {
        icon: GraduationCap,
        color: isDark ? '#FBBF24' : modernBankingColors.warning,
        bgColor: isDark ? 'rgba(245, 158, 11, 0.15)' : modernBankingColors.warningBackground,
      };
    case 'P2PH':
      return {
        icon: HeartPulse,
        color: isDark ? '#FB7185' : '#E11D48',
        bgColor: isDark ? 'rgba(225, 29, 72, 0.15)' : '#FFE4E6',
      };
    case 'P2PA':
      return {
        icon: Home,
        color: isDark ? '#34D399' : modernBankingColors.success,
        bgColor: isDark ? 'rgba(16, 185, 129, 0.15)' : modernBankingColors.successBackground,
      };
    case 'P2PB':
      return {
        icon: Briefcase,
        color: isDark ? '#C084FC' : '#9333EA',
        bgColor: isDark ? 'rgba(168, 85, 247, 0.15)' : '#F3E8FF',
      };
    default:
      return {
        icon: CircleDollarSign,
        color: isDark ? '#60A5FA' : modernBankingColors.primary,
        bgColor: isDark ? 'rgba(59, 130, 246, 0.15)' : modernBankingColors.primaryLight,
      };
  }
}

export function LoanApplySkeleton() {
  const theme = useTheme();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const insets = useSafeAreaInsets();
  const cleanDividerColor = isDark ? 'rgba(255, 255, 255, 0.2)' : modernBankingColors.border;
  const skeletonBaseColor = isDark ? 'rgba(255, 255, 255, 0.12)' : '#E2E8F0';
  const pulseAnim = useState(new Animated.Value(0.35))[0];

  useEffect(() => {
    const loop = Animated.loop(
      Animated.sequence([
        Animated.timing(pulseAnim, { toValue: 0.85, duration: 800, useNativeDriver: true }),
        Animated.timing(pulseAnim, { toValue: 0.35, duration: 800, useNativeDriver: true }),
      ]),
    );
    loop.start();
    return () => loop.stop();
  }, [pulseAnim]);

  const renderSkeletonItem = (index: number) => (
    <View key={index} style={styles.flatItemBlock}>
      {/* Header hàng 1 */}
      <View style={styles.flatItemHeader}>
        <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1, gap: 10 }}>
          <Animated.View
            style={[
              styles.flatItemIconBox,
              { backgroundColor: skeletonBaseColor, opacity: pulseAnim },
            ]}
          />
          <View style={{ flex: 1, gap: 5 }}>
            <Animated.View
              style={{
                backgroundColor: skeletonBaseColor,
                borderRadius: 4,
                height: 15,
                opacity: pulseAnim,
                width: index % 2 === 0 ? '55%' : '65%',
              }}
            />
            <Animated.View
              style={{
                backgroundColor: skeletonBaseColor,
                borderRadius: 4,
                height: 10,
                opacity: pulseAnim,
                width: '80%',
              }}
            />
          </View>
        </View>

        <Animated.View
          style={{
            backgroundColor: skeletonBaseColor,
            borderRadius: 10,
            height: 22,
            opacity: pulseAnim,
            width: 62,
          }}
        />
      </View>

      {/* Thông số tài chính */}
      <View style={styles.flatMetricsGroup}>
        {/* Hàng 1: Hạn mức */}
        <View style={styles.flatLimitRow}>
          <View style={styles.flatLimitLeft}>
            <Animated.View
              style={{
                backgroundColor: skeletonBaseColor,
                borderRadius: 3,
                height: 14,
                opacity: pulseAnim,
                width: 14,
              }}
            />
            <Animated.View
              style={{
                backgroundColor: skeletonBaseColor,
                borderRadius: 3,
                height: 12,
                opacity: pulseAnim,
                width: 50,
              }}
            />
          </View>
          <Animated.View
            style={{
              backgroundColor: skeletonBaseColor,
              borderRadius: 4,
              height: 15,
              opacity: pulseAnim,
              width: 160,
            }}
          />
        </View>

        {/* Hàng 2: Lãi suất & Kỳ hạn */}
        <View style={styles.flatSubRow}>
          <View style={styles.flatSubCol}>
            <View style={styles.flatSubLabelRow}>
              <Animated.View
                style={{
                  backgroundColor: skeletonBaseColor,
                  borderRadius: 3,
                  height: 12,
                  opacity: pulseAnim,
                  width: 12,
                }}
              />
              <Animated.View
                style={{
                  backgroundColor: skeletonBaseColor,
                  borderRadius: 3,
                  height: 11,
                  opacity: pulseAnim,
                  width: 45,
                }}
              />
            </View>
            <Animated.View
              style={{
                backgroundColor: skeletonBaseColor,
                borderRadius: 4,
                height: 13,
                marginTop: 2,
                opacity: pulseAnim,
                width: 100,
              }}
            />
          </View>

          <View style={styles.flatSubCol}>
            <View style={styles.flatSubLabelRow}>
              <Animated.View
                style={{
                  backgroundColor: skeletonBaseColor,
                  borderRadius: 3,
                  height: 12,
                  opacity: pulseAnim,
                  width: 12,
                }}
              />
              <Animated.View
                style={{
                  backgroundColor: skeletonBaseColor,
                  borderRadius: 3,
                  height: 11,
                  opacity: pulseAnim,
                  width: 40,
                }}
              />
            </View>
            <Animated.View
              style={{
                backgroundColor: skeletonBaseColor,
                borderRadius: 4,
                height: 13,
                marginTop: 2,
                opacity: pulseAnim,
                width: 80,
              }}
            />
          </View>
        </View>
      </View>

      {/* Nút hành động Skeleton */}
      <Animated.View
        style={[
          styles.flatActionBtn,
          {
            backgroundColor: skeletonBaseColor,
            opacity: pulseAnim,
          },
        ]}
      />

      {/* Vạch mảnh phân cách duy nhất giữa các gói */}
      {index < 2 ? (
        <View style={[styles.subtleDivider, { backgroundColor: cleanDividerColor }]} />
      ) : null}
    </View>
  );

  return (
    <ScrollView
      contentContainerStyle={{
        paddingHorizontal: 12,
        paddingTop: 14,
        paddingBottom: Math.max(insets?.bottom || 0, 12) + 24,
      }}
      scrollEnabled={false}
      showsVerticalScrollIndicator={false}
    >
      {/* Top Summary Bar Skeleton */}
      <View
        style={[
          styles.readinessBar,
          {
            backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : modernBankingColors.surfaceSecondary,
            borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.border,
          },
        ]}
      >
        <View style={styles.readinessRow}>
          <Animated.View
            style={{
              backgroundColor: skeletonBaseColor,
              borderRadius: 4,
              height: 18,
              opacity: pulseAnim,
              width: 18,
            }}
          />
          <View style={{ flex: 1, gap: 4 }}>
            <Animated.View
              style={{
                backgroundColor: skeletonBaseColor,
                borderRadius: 4,
                height: 14,
                opacity: pulseAnim,
                width: 150,
              }}
            />
            <Animated.View
              style={{
                backgroundColor: skeletonBaseColor,
                borderRadius: 4,
                height: 10,
                opacity: pulseAnim,
                width: 210,
              }}
            />
          </View>
          <Animated.View
            style={{
              backgroundColor: skeletonBaseColor,
              borderRadius: 6,
              height: 20,
              opacity: pulseAnim,
              width: 60,
            }}
          />
        </View>
      </View>

      {/* Vạch mảnh sau Summary */}
      <View style={[styles.subtleDivider, { backgroundColor: cleanDividerColor }]} />

      {/* 3 gói vay skeleton */}
      {[0, 1, 2].map((idx) => renderSkeletonItem(idx))}
    </ScrollView>
  );
}

function getInitialProductFormValues(product: ApiLoanProduct) {
  const initialAmount = alignLoanAmountMin(product.effectiveMinPrincipal);

  return {
    amount: initialAmount <= product.effectiveMaxPrincipal ? String(initialAmount) : '',
    interestRate: String(product.interest.default || product.interest.min || ''),
    termMonths: String(product.term.default || product.term.min || ''),
  };
}

export function LoanApplyScreen() {
  const router = useRouter();
  const params = useLocalSearchParams<{ productId?: string | string[] }>();
  const rawProductId = Array.isArray(params.productId) ? params.productId[0] : params.productId;
  const requestedProductId = rawProductId && /^\d+$/.test(rawProductId)
    ? Number(rawProductId)
    : undefined;
  const theme = useTheme();
  const { mode } = useAppTheme();
  const isDark = mode === 'dark';
  const { locale, t } = useI18n();
  const insets = useSafeAreaInsets();

  const dashedBorderColor = isDark ? '#6B7280' : modernBankingColors.border;
  const solidDividerColor = isDark ? '#9CA3AF' : modernBankingColors.textSecondary;
  const cleanDividerColor = isDark ? 'rgba(255, 255, 255, 0.2)' : modernBankingColors.border;

  const eligibilityResource = useFinanceResource(
    useCallback(() => financeApi.checkEligibility(), []),
  );
  const productResource = useFinanceResource(
    useCallback(() => financeApi.loanProducts(), []),
  );

  useFocusEffect(
    useCallback(() => {
      eligibilityResource.reload();
      productResource.reload();
    }, [eligibilityResource.reload, productResource.reload])
  );

  const [selectedProductId, setSelectedProductId] = useState<number | undefined>(requestedProductId);
  const [amount, setAmount] = useState('');
  const [purpose, setPurpose] = useState('');
  const [termMonths, setTermMonths] = useState('');
  const [requestedInterestRate, setRequestedInterestRate] = useState('');
  const [supportingDocuments, setSupportingDocuments] = useState<LocalLoanSupportingDocument[]>([]);
  const [error, setError] = useState<string>();
  const [previewing, setPreviewing] = useState(false);
  const initializedRouteProductRef = useRef<number | undefined>(undefined);

  const selectedProduct = productResource.data?.find(
    (product) => product.id === selectedProductId && product.eligibleForProduct,
  );
  const applicationConstraints = selectedProduct?.applicationConstraints;

  const canonicalLoanIntent = selectedProduct?.loanIntent ?? selectedProduct?.purposeCategory ?? null;
  const purposeCategoryLabel = canonicalLoanIntent
    ? t(loanIntentTranslationKeys[canonicalLoanIntent] ?? 'finance.loanApply.form.purposeCategoryUnavailable')
    : '';

  useEffect(() => {
    if (
      !requestedProductId ||
      !selectedProduct ||
      !selectedProduct.eligibleForProduct ||
      initializedRouteProductRef.current === selectedProduct.id
    ) {
      return;
    }

    initializedRouteProductRef.current = selectedProduct.id;
    const timer = setTimeout(() => {
      const initialValues = getInitialProductFormValues(selectedProduct);
      setAmount(initialValues.amount);
      setTermMonths(initialValues.termMonths);
      setRequestedInterestRate(initialValues.interestRate);
    }, 0);

    return () => clearTimeout(timer);
  }, [requestedProductId, selectedProduct]);

  const formatFrequency = (value: string | undefined, plural: boolean) =>
    t(frequencyTranslationKeys[getFrequencyKey(value, plural)]);

  const generatePurposeSuggestion = () => {
    if (!canonicalLoanIntent || !purposeCategoryLabel) return;
    const template = t('finance.loanApply.form.purposeSuggestionTemplate');
    setPurpose(template.replace('{{category}}', purposeCategoryLabel));
    setError(undefined);
  };

  const pickSupportingDocuments = async () => {
    const remaining = MAX_SUPPORTING_DOCUMENTS - supportingDocuments.length;
    if (remaining <= 0) {
      setError(t('finance.loanApply.form.supportingDocumentsMax'));
      return;
    }
    const result = await DocumentPicker.getDocumentAsync({
      copyToCacheDirectory: true,
      multiple: true,
      type: SUPPORTED_DOCUMENT_TYPES,
    });
    if (result.canceled) return;
    const picked = result.assets.slice(0, remaining);
    const invalid = picked.find((asset) => {
      const size = asset.size ?? 0;
      return !inferDocumentMime(asset.name, asset.mimeType) || size > MAX_SUPPORTING_DOCUMENT_SIZE;
    });
    if (invalid) {
      setError(t('finance.loanApply.form.supportingDocumentsInvalid'));
      return;
    }
    setSupportingDocuments((current) => [
      ...current,
      ...picked.map((asset, index) => ({
        localId: `${Date.now()}-${index}-${asset.name}`,
        mimeType: inferDocumentMime(asset.name, asset.mimeType) as string,
        name: asset.name,
        size: asset.size ?? 0,
        status: 'PENDING' as const,
        uri: asset.uri,
      })),
    ]);
    setError(undefined);
  };

  if (eligibilityResource.loading || productResource.loading) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <GradientHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
          subtitle={t('finance.loanApply.chooseProductSubtitle')}
          title={t('finance.loanApply.chooseProductHeader')}
        />
        <LoanApplySkeleton />
      </View>
    );
  }

  if (eligibilityResource.error) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <GradientHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
          subtitle="Kiểm tra điều kiện vay vốn"
          title="Đăng ký vay vốn"
        />
        <ErrorState
          message={apiErrorMessage(eligibilityResource.error)}
          onRetry={eligibilityResource.reload}
        />
      </View>
    );
  }

  if (eligibilityResource.data && !eligibilityResource.data.eligible) {
    const reasons = Array.from(new Set([
      ...(eligibilityResource.data.reasons ?? []),
      ...(eligibilityResource.data.blockedReason ? [eligibilityResource.data.blockedReason] : []),
    ]));
    const normalizedReasons = reasons.map((reason) => reason.trim().toUpperCase());
    const hasDefaultedLoan = normalizedReasons.includes('DEFAULTED_LOAN');
    const hasEkycReason = normalizedReasons.some((reason) =>
      ['E_KYC_REQUIRED', 'EKYC_REQUIRED', 'EKYC_NOT_VERIFIED', 'EKYC_NOT_APPROVED'].includes(reason),
    );
    const hasOverdueReason = normalizedReasons.some((reason) =>
      ['OVERDUE_LOAN', 'OVERDUE_LOAN_EXISTS', 'SEVERE_DELINQUENCY', 'DEFAULTED_LOAN'].includes(reason),
    );
    const nextSteps = hasDefaultedLoan
      ? DEFAULTED_LOAN_STEPS
      : [
          ...(hasEkycReason ? ['Hoàn tất xác minh danh tính eKYC nếu chưa hoàn tất.'] : []),
          ...(hasOverdueReason ? ['Thanh toán hoặc xử lý khoản vay đang quá hạn.'] : []),
          ...(hasOverdueReason ? ['Đảm bảo không còn nghĩa vụ quá hạn chưa xử lý.'] : []),
          ...(normalizedReasons.some((reason) => ['ACTIVE_LOAN_EXISTS', 'ACTIVE_LOAN_LIMIT', 'MAX_CONCURRENT_LOANS_REACHED'].includes(reason))
            ? ['Hoàn tất khoản vay hiện có để có thể đăng ký khoản vay mới.']
            : []),
          ...(normalizedReasons.some((reason) => ['BORROWING_LIMIT_EXHAUSTED', 'INSUFFICIENT_CREDIT_LIMIT', 'CREDIT_SCORE_INSUFFICIENT'].includes(reason))
            ? ['Kiểm tra hạn mức vay còn lại và các khoản vay đang sử dụng.']
            : []),
        ];

    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <GradientHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
          subtitle="Kết quả kiểm tra điều kiện vay vốn P2P"
          title="Điều kiện vay vốn"
        />

        <ScrollView
          contentContainerStyle={{
            padding: 16,
            paddingBottom: (insets?.bottom || 0) + 40,
            gap: 12,
            alignItems: 'center',
          }}
          showsVerticalScrollIndicator={false}
        >
          <View style={{ width: '100%', maxWidth: 440, gap: 12 }}>
            <View
              style={{
                backgroundColor: theme.input,
                borderColor: theme.border,
                borderRadius: 16,
                borderWidth: 1,
                paddingHorizontal: 12,
                paddingTop: 14,
                paddingBottom: 6,
                width: '100%',
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10, marginBottom: 10 }}>
                <View style={{ backgroundColor: modernBankingColors.errorBackground, borderRadius: 10, padding: 6 }}>
                  <XCircle color={theme.destructive} size={20} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: typography.fontSize.base + 2, fontWeight: '800' }} variant="bodyStrong">
                    {hasDefaultedLoan ? 'Có khoản vay đang ở trạng thái nợ xấu' : 'Chi tiết điều kiện chưa đạt'}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 14 }} variant="caption">
                    {hasDefaultedLoan
                      ? 'Bạn chưa thể đăng ký khoản vay mới khi còn khoản vay bị phân loại nợ xấu. Vui lòng xử lý đầy đủ nghĩa vụ còn lại của khoản vay trước khi đăng ký khoản vay mới.'
                      : 'Vui lòng xử lý các nội dung dưới đây để tiếp tục đăng ký khoản vay.'}
                  </AppText>
                </View>
              </View>

              <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

              {reasons.filter((reason) => !(hasDefaultedLoan && reason.trim().toUpperCase() === 'DEFAULTED_LOAN')).map((reason, index) => {
                const normalizedReason = reason.trim().toUpperCase();
                const reasonCopy = formatEligibilityReason(reason);
                const isPinMissing = normalizedReason === 'TRANSACTION_PIN_NOT_CONFIGURED';
                const isEkycMissing =
                  ['E_KYC_REQUIRED', 'EKYC_NOT_VERIFIED', 'EKYC_REQUIRED', 'EKYC_NOT_APPROVED'].includes(normalizedReason);

                return (
                  <View key={index}>
                    <View style={{ paddingVertical: 10 }}>
                      <View style={{ alignItems: 'flex-start', flexDirection: 'row', gap: 10 }}>
                        <XCircle color={theme.destructive} size={18} style={{ marginTop: 2 }} />
                        <View style={{ flex: 1 }}>
                          <AppText style={{ fontSize: 14, fontWeight: '600', color: theme.foreground }} variant="body">
                            {reasonCopy.title}
                          </AppText>
                          <AppText color="mutedForeground" style={{ fontSize: 14, lineHeight: 19, marginTop: 3 }} variant="caption">
                            {reasonCopy.description}
                          </AppText>

                          {isPinMissing ? (
                            <TouchableOpacity
                              activeOpacity={0.8}
                              onPress={() => router.push('/settings/transaction-pin')}
                              style={{
                                alignSelf: 'flex-start',
                                backgroundColor: modernBankingColors.primaryLight,
                                borderColor: '#BFDBFE',
                                borderRadius: 20,
                                borderWidth: 1,
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 4,
                                paddingHorizontal: 12,
                                paddingVertical: 6,
                                marginTop: 6,
                              }}
                            >
                              <AppText style={{ color: modernBankingColors.primary, fontSize: 14, fontWeight: '700' }} variant="caption">
                                Thiết lập ngay
                              </AppText>
                              <ChevronRight color={modernBankingColors.primary} size={14} />
                            </TouchableOpacity>
                          ) : null}

                          {isEkycMissing ? (
                            <TouchableOpacity
                              activeOpacity={0.8}
                              onPress={() => router.push('/(app)/ekyc')}
                              style={{
                                alignSelf: 'flex-start',
                                backgroundColor: modernBankingColors.primaryLight,
                                borderColor: '#BFDBFE',
                                borderRadius: 20,
                                borderWidth: 1,
                                flexDirection: 'row',
                                alignItems: 'center',
                                gap: 4,
                                paddingHorizontal: 12,
                                paddingVertical: 6,
                                marginTop: 6,
                              }}
                            >
                              <AppText style={{ color: modernBankingColors.primary, fontSize: 14, fontWeight: '700' }} variant="caption">
                                Xác minh ngay
                              </AppText>
                              <ChevronRight color={modernBankingColors.primary} size={14} />
                            </TouchableOpacity>
                          ) : null}
                        </View>
                      </View>
                    </View>
                    {index < reasons.length - 1 ? (
                      <View style={{ borderBottomWidth: 1, borderBottomColor: theme.border, borderStyle: 'dashed' }} />
                    ) : null}
                  </View>
                );
              })}
            </View>

            <View
              style={{
                backgroundColor: theme.input,
                borderColor: theme.border,
                borderRadius: 16,
                borderWidth: 1,
                paddingHorizontal: 12,
                paddingTop: 14,
                paddingBottom: 14,
                width: '100%',
                gap: 10,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', gap: 10 }}>
                <View style={{ backgroundColor: modernBankingColors.primaryLight, borderRadius: 10, padding: 6 }}>
                  <Info color={modernBankingColors.primary} size={20} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: typography.fontSize.base + 2, fontWeight: '800' }} variant="bodyStrong">
                    Các bước cần thực hiện
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 14 }} variant="caption">
                    Hướng dẫn để nhanh chóng đủ điều kiện vay
                  </AppText>
                </View>
              </View>

              <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border }} />

              <View style={{ gap: 10, marginTop: 4 }}>
                {nextSteps.map((step, index) => (
                  <View key={`${index}-${step}`} style={{ flexDirection: 'row', gap: 10, alignItems: 'center' }}>
                    {index === 0 && hasEkycReason && !hasDefaultedLoan
                      ? <ShieldCheck color={modernBankingColors.primary} size={18} />
                      : <CheckCircle2 color={modernBankingColors.success} size={18} />}
                    <AppText style={{ fontSize: 14, flex: 1 }} variant="body">
                      {step}
                    </AppText>
                  </View>
                ))}
                {nextSteps.length === 0 ? (
                  <AppText color="mutedForeground" style={{ fontSize: 14 }} variant="body">
                    Vui lòng làm theo hướng dẫn ở từng điều kiện hoặc liên hệ bộ phận hỗ trợ.
                  </AppText>
                ) : null}
              </View>
            </View>
          </View>
        </ScrollView>
      </View>
    );
  }

  if (productResource.error) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <GradientHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
          subtitle="Tải danh sách gói vay"
          title="Đăng ký vay vốn"
        />
        <ErrorState
          message={apiErrorMessage(productResource.error)}
          onRetry={productResource.reload}
        />
      </View>
    );
  }

  if (!productResource.data || productResource.data.length === 0) {
    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <GradientHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
          subtitle={t('finance.loanApply.chooseProductSubtitle')}
          title={t('finance.loanApply.headerTitle')}
        />
        <EmptyState
          message={t('finance.loanApply.noProductsMessage')}
          title={t('finance.loanApply.noProductsTitle')}
        />
      </View>
    );
  }

  async function openPreview() {
    if (!selectedProduct) return;
    if (previewing) return;
    const constraints = selectedProduct.applicationConstraints;
    const principalMin = constraints?.principal.min ?? selectedProduct.effectiveMinPrincipal;
    const principalMax = constraints?.principal.max ?? selectedProduct.effectiveMaxPrincipal;
    const principalStep = LOAN_AMOUNT_STEP;
    const termMin = constraints?.term.minMonths ?? selectedProduct.term.min ?? 1;
    const termMax = constraints?.term.maxMonths ?? selectedProduct.term.max ?? 60;
    const rateMin = constraints?.requestedInterestRate.min ?? selectedProduct.interest.min ?? 0;
    const rateMax = constraints?.requestedInterestRate.max ?? selectedProduct.interest.max ?? 100;
    const rateDecimalPlaces = constraints?.requestedInterestRate.decimalPlaces ?? 2;
    const numericAmount = Number(amount);
    const numericTerm = Number(termMonths.trim());
    const numericInterest = parseFiniteDecimal(requestedInterestRate);
    if (!canonicalLoanIntent) {
      setError(t('finance.loanApply.form.purposeCategoryUnavailable'));
      return;
    }
    if (!Number.isInteger(numericAmount) || numericAmount < principalMin || numericAmount > principalMax) {
      setError(`Số tiền vay phải từ ${formatVnd(principalMin, locale)} đến ${formatVnd(principalMax, locale)}.`);
      return;
    }
    if (numericAmount % principalStep !== 0) {
      setError(LOAN_AMOUNT_STEP_ERROR);
      return;
    }
    if (!Number.isInteger(numericTerm) || numericTerm < termMin || numericTerm > termMax) {
      setError(`Thời hạn cho vay phải từ ${termMin} đến ${termMax} tháng.`);
      return;
    }
    const ratePattern = new RegExp(`^\\d+(?:[.,]\\d{1,${rateDecimalPlaces}})?$`);
    if (numericInterest === null || numericInterest < rateMin || numericInterest > rateMax || !ratePattern.test(requestedInterestRate.trim())) {
      setError(`Lãi suất phải từ ${rateMin}% đến ${rateMax}% và tối đa ${rateDecimalPlaces} chữ số thập phân.`);
      return;
    }

    setError(undefined);
    const previewInput = {
      amount: numericAmount,
      loanProductId: selectedProduct.id,
      loanIntent: canonicalLoanIntent,
      purpose: purpose.trim(),
      requestedInterestRate: numericInterest,
      termMonths: numericTerm,
    };
    setPreviewing(true);
    try {
      const preview = await financeApi.previewRepaymentFromInput(previewInput);
      router.push({
        pathname: '/loans/preview',
        params: {
          loanIntent: canonicalLoanIntent,
          preview: JSON.stringify(preview),
          previewInput: JSON.stringify(previewInput),
          purpose: purpose.trim(),
          supportingDocuments: JSON.stringify(supportingDocuments),
          step: '1',
        },
      });
    } catch (reason) {
      setError(apiErrorMessage(reason));
    } finally {
      setPreviewing(false);
    }
  }

  // ==========================================
  // VIEW 1: LỰA CHỌN GÓI VAY PHÙ HỢP (FLAT STYLE)
  // ==========================================
  if (!selectedProduct) {
    const products = productResource.data ?? [];
    const eligibleCount = products.filter((p) => p.eligibleForProduct).length;
    const totalCount = products.length;

    return (
      <View style={{ flex: 1, backgroundColor: theme.background }}>
        <StatusBar style={isDark ? 'light' : 'dark'} />
        <GradientHeader
          onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))}
          subtitle={t('finance.loanApply.chooseProductSubtitle')}
          title={t('finance.loanApply.chooseProductHeader')}
        />

        <ScrollView
          contentContainerStyle={{
            paddingHorizontal: 12,
            paddingTop: 8,
            alignSelf: 'center',
            width: '100%',
            maxWidth: 544,
            paddingBottom: Math.max(insets?.bottom || 0, 12) + 24,
          }}
          decelerationRate="normal"
          keyboardShouldPersistTaps="handled"
          scrollEventThrottle={16}
          showsVerticalScrollIndicator={false}
        >
          {/* Top Summary Bar */}
          <View
            style={[
              styles.readinessBar,
              {
                backgroundColor: isDark ? 'rgba(59, 130, 246, 0.1)' : modernBankingColors.primaryLight,
                borderColor: isDark ? 'rgba(59, 130, 246, 0.25)' : '#BFDBFE',
              },
            ]}
          >
            <View style={styles.readinessRow}>
              <Sparkles color={isDark ? '#60A5FA' : modernBankingColors.primary} size={17} strokeWidth={2.2} />
              <View style={{ flex: 1, gap: 1 }}>
                <AppText style={styles.readinessTitleText} variant="bodyStrong">
                  Gói vay khả dụng ({eligibleCount}/{totalCount})
                </AppText>
                <AppText color="mutedForeground" style={styles.readinessDescText} variant="caption">
                  Hạn mức & lãi suất được thiết lập theo điểm tín dụng AI của bạn
                </AppText>
              </View>
              <View
                style={[
                  styles.readinessTag,
                  {
                    backgroundColor: isDark ? 'rgba(59, 130, 246, 0.2)' : '#DBEAFE',
                  },
                ]}
              >
                <AppText
                  style={{
                    color: isDark ? '#60A5FA' : modernBankingColors.primary,
                    fontSize: 13,
                    fontWeight: '700',
                  }}
                >
                  AI Ranked
                </AppText>
              </View>
            </View>
          </View>

          {/* Vạch mảnh phân cách duy nhất sau Summary */}
          

          {/* Danh sách gói vay dạng Flat Minimalist */}
          {products.map((p) => {
            const productTranslationKeys = loanProductTranslationKeys[p.shortName];
            const localizedName = productTranslationKeys ? t(productTranslationKeys.name) : p.name;
            const localizedDesc = productTranslationKeys
              ? t(productTranslationKeys.description)
              : p.description || p.shortName;

            const freq = getFrequencyKey(p.interestFrequencyType, false);
            const termFreq = getFrequencyKey(p.termFrequencyType, true);
            const badgeInfo = getProductBadgeInfo(p.shortName, isDark);
            const IconComp = badgeInfo.icon;

            return (
              <View key={p.id} style={[styles.flatItemBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
                {/* Header hàng 1: Icon box + Title & Desc + Status Badge */}
                <View style={styles.flatItemHeader}>
                  <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1, gap: 10 }}>
                    <View style={[styles.flatItemIconBox, { backgroundColor: badgeInfo.bgColor }]}>
                      <IconComp color={badgeInfo.color} size={17} />
                    </View>
                    <View style={{ flex: 1 }}>
                      <AppText style={styles.flatItemTitle} variant="bodyStrong">
                        {localizedName}
                      </AppText>
                      <AppText color="mutedForeground" style={styles.flatItemDesc} variant="caption">
                        {localizedDesc}
                      </AppText>
                    </View>
                  </View>

                  <View
                    style={[
                      styles.flatItemBadge,
                      {
                        backgroundColor: p.eligibleForProduct
                          ? isDark
                            ? 'rgba(16, 185, 129, 0.15)'
                            : modernBankingColors.successBackground
                          : isDark
                            ? 'rgba(156, 163, 175, 0.15)'
                            : modernBankingColors.surfaceSecondary,
                        borderColor: p.eligibleForProduct
                          ? isDark
                            ? 'rgba(16, 185, 129, 0.35)'
                            : modernBankingColors.border
                          : isDark
                            ? 'rgba(255, 255, 255, 0.1)'
                            : modernBankingColors.border,
                      },
                    ]}
                  >
                    <AppText
                      style={{
                        color: p.eligibleForProduct ? modernBankingColors.success : isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary,
                        fontSize: 13,
                        fontWeight: '700',
                      }}
                    >
                      {p.eligibleForProduct ? 'Khả dụng' : 'Chưa đạt'}
                    </AppText>
                  </View>
                </View>

                {/* Khối thông số tài chính phẳng - Hoàn toàn không có đường kẻ cắt ngang */}
                <View style={styles.flatMetricsGroup}>
                  {/* Hàng 1: Hạn mức */}
                  <View style={styles.flatLimitRow}>
                    <View style={styles.flatLimitLeft}>
                      <Coins color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={14} />
                      <AppText style={{ color: theme.mutedForeground, fontSize: 13, fontWeight: '500' }}>
                        {t('finance.loanApply.limit')}
                      </AppText>
                    </View>
                    <AppText style={{ color: theme.primary, fontSize: 14.5, fontWeight: '700' }} variant="bodyStrong">
                      {p.eligibleForProduct
                        ? `${formatVnd(p.effectiveMinPrincipal, locale)} – ${formatVnd(p.effectiveMaxPrincipal, locale)}`
                        : `${formatVnd(p.principal.min ?? p.effectiveMinPrincipal, locale)} – ${formatVnd(p.principal.max ?? p.effectiveMaxPrincipal, locale)}`}
                    </AppText>
                  </View>

                  {/* Hàng 2: Lãi suất & Kỳ hạn (2 cột phân bố tự nhiên) */}
                  <View style={styles.flatSubRow}>
                    <View style={styles.flatSubCol}>
                      <View style={styles.flatSubLabelRow}>
                        <Percent color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={12} />
                        <AppText style={[styles.flatSubLabel, { color: theme.mutedForeground }]}>
                          {t('finance.loanApply.interestRate')}
                        </AppText>
                      </View>
                      <AppText style={[styles.flatSubValue, { color: theme.foreground }]}>
                        {p.interest.min}% – {p.interest.max}% / {formatFrequency(freq, false)}
                      </AppText>
                    </View>

                    <View style={styles.flatSubCol}>
                      <View style={styles.flatSubLabelRow}>
                        <Clock color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={12} />
                        <AppText style={[styles.flatSubLabel, { color: theme.mutedForeground }]}>
                          {t('finance.loanApply.term')}
                        </AppText>
                      </View>
                      <AppText style={[styles.flatSubValue, { color: theme.foreground }]}>
                        {p.term.min} – {p.term.max} {formatFrequency(termFreq, true)}
                      </AppText>
                    </View>
                  </View>
                </View>

                {/* Nút hành động "Chọn vay gói này" */}
                <AppButton
                  accessibilityLabel={localizedName}
                  disabled={!p.eligibleForProduct}
                  onPress={() => {
                    if (!p.eligibleForProduct) return;
                    setSelectedProductId(p.id);
                    const initialValues = getInitialProductFormValues(p);
                    setAmount(initialValues.amount);
                    setTermMonths(initialValues.termMonths);
                    setRequestedInterestRate(initialValues.interestRate);
                  }}
                  style={{
                    ...styles.flatActionBtn,
                    ...(!p.eligibleForProduct
                      ? {
                          backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : modernBankingColors.surfaceSecondary,
                          borderWidth: 1,
                          borderColor: isDark ? 'rgba(255,255,255,0.08)' : theme.border,
                        }
                      : {}),
                  }}
                >
                  <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'center' }}>
                    <AppText
                      style={{
                        color: p.eligibleForProduct ? modernBankingColors.white : isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary,
                        fontSize: 14,
                        fontWeight: '700',
                      }}
                      variant="bodyStrong"
                    >
                      {p.eligibleForProduct
                        ? t('finance.loanApply.chooseThisProduct')
                        : t('finance.loanApply.unavailableProduct')}
                    </AppText>
                  </View>
                </AppButton>


              </View>
            );
          })}

          {/* Vạch mảnh trước ghi chú bảo mật */}
          

          {/* Security / Smart contract note */}
          <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 8, paddingVertical: 4 }}>
            <TrendingUp color={theme.primary} size={14} style={{ marginTop: 2 }} />
            <AppText color="mutedForeground" style={{ flex: 1, fontSize: 13, lineHeight: 19 }} variant="caption">
              Khoản vay P2P được giải ngân trực tiếp và minh bạch qua hợp đồng thông minh. Dữ liệu được bảo mật an toàn.
            </AppText>
          </View>
        </ScrollView>
      </View>
    );
  }

  // ==========================================
  // VIEW 2: ĐIỀN THÔNG TIN KHOẢN VAY (FLAT STYLE)
  // ==========================================
  const selectedProductTranslationKeys = loanProductTranslationKeys[selectedProduct.shortName];
  const selLocalizedName = selectedProductTranslationKeys
    ? t(selectedProductTranslationKeys.name)
    : selectedProduct.name;
  const badgeInfo = getProductBadgeInfo(selectedProduct.shortName, isDark);
  const IconComp = badgeInfo.icon;

  const constraints = selectedProduct.applicationConstraints;
  const principalMin = constraints?.principal.min ?? selectedProduct.effectiveMinPrincipal;
  const principalMax = constraints?.principal.max ?? selectedProduct.effectiveMaxPrincipal;
  const principalStep = LOAN_AMOUNT_STEP;
  const principalSliderMin = alignLoanAmountMin(principalMin);
  const principalSliderMax = alignLoanAmountMax(principalMax);
  const termMin = constraints?.term.minMonths ?? selectedProduct.term.min ?? 1;
  const termMax = constraints?.term.maxMonths ?? selectedProduct.term.max ?? 60;
  const termStep = constraints?.term.stepMonths ?? 1;
  const rateMin = constraints?.requestedInterestRate.min ?? selectedProduct.interest.min ?? 0;
  const rateMax = constraints?.requestedInterestRate.max ?? selectedProduct.interest.max ?? 100;
  const rateStep = constraints?.requestedInterestRate.step ?? getInterestSliderStep(rateMin, rateMax);
  const loanAmountStepError = LOAN_AMOUNT_STEP_ERROR;

  const handleAmountChange = (value: string) => {
    const nextAmount = value.replace(/[^0-9]/g, '');
    setAmount(nextAmount);

    if (!nextAmount) {
      if (error === loanAmountStepError) setError(undefined);
      return;
    }

    const numericAmount = Number(nextAmount);
    const invalidStep =
      Number.isInteger(numericAmount) &&
      numericAmount >= principalMin &&
      numericAmount <= principalMax &&
      numericAmount % LOAN_AMOUNT_STEP !== 0;

    if (invalidStep) {
      setError(loanAmountStepError);
    } else if (error === loanAmountStepError) {
      setError(undefined);
    }
  };

  const termUnit = formatFrequency(selectedProduct.termFrequencyType, true);
  const rateUnit = formatFrequency(selectedProduct.interestFrequencyType, false);

  const handleAdjustTerm = (delta: number) => {
    const current = Number(termMonths) || termMin;
    const next = Math.max(termMin, Math.min(termMax, current + delta * termStep));
    setTermMonths(String(next));
    setError(undefined);
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <GradientHeader
        onBack={() => setSelectedProductId(undefined)}
        subtitle={`${t('finance.loanApply.productSubtitlePrefix')} ${selLocalizedName}`}
        title={t('finance.loanApply.headerTitle')}
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 12,
          paddingTop: 8,
          paddingBottom: Math.max(insets?.bottom || 0, 12) + 24,
          gap: 8,
        }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
        showsVerticalScrollIndicator={false}
      >
        {/* Header mục Điền thông tin yêu cầu vay (Dạng Flat đồng bộ) */}
        <View style={[styles.productBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.productHeaderRow}>
            <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1, gap: 9 }}>
              <View style={[styles.productIconBox, { backgroundColor: badgeInfo.bgColor }]}>
                <IconComp color={badgeInfo.color} size={15} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={styles.productTitle} variant="bodyStrong">
                  Điền thông tin yêu cầu vay
                </AppText>
                <AppText color="mutedForeground" style={styles.productDesc} variant="caption">
                  {selLocalizedName} · Hồ sơ tự động giải ngân
                </AppText>
              </View>
            </View>
            <View
              style={[
                styles.tagBadge,
                {
                  backgroundColor: isDark ? 'rgba(59, 130, 246, 0.15)' : modernBankingColors.primaryLight,
                  borderColor: isDark ? 'rgba(59, 130, 246, 0.35)' : '#BFDBFE',
                },
              ]}
            >
              <AppText style={{ color: isDark ? '#60A5FA' : modernBankingColors.primary, fontSize: 13, fontWeight: '700' }}>
                {selectedProduct.shortName}
              </AppText>
            </View>
          </View>

          {/* Đường nét đậm phân cách dưới tiêu đề */}
          <View style={[styles.hairline, { backgroundColor: theme.border }]} />
        </View>

        {/* SECTION 1: Nhóm mục đích & Mục đích chi tiết (Dạng Flat) */}
        <View style={[styles.fieldBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          {/* Nhóm mục đích */}
          <View style={styles.flatRow}>
            <View style={styles.flatRowLeft}>
              <Compass color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={13} />
              <AppText style={styles.rowLabel} variant="bodyStrong">
                {t('finance.loanApply.form.intent')}
              </AppText>
            </View>
            <View
              style={[
                styles.tagBadge,
                {
                  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.surfaceSecondary,
                  borderColor: theme.border,
                },
              ]}
            >
              <AppText style={{ color: theme.foreground, fontSize: 13, fontWeight: '700' }}>
                {purposeCategoryLabel}
              </AppText>
            </View>
          </View>

          {/* Nét đứt phân cách trong mục đích */}
          <View style={[styles.dashedLine, { borderBottomColor: dashedBorderColor }]} />

          {/* Mục đích vay cụ thể */}
          <View style={styles.fieldHeaderRow}>
            <View style={styles.flatRowLeft}>
              <PenLine color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={13} />
              <AppText style={styles.rowLabel} variant="bodyStrong">
                {t('finance.loanApply.form.purpose')}
              </AppText>
            </View>
          </View>

          <View
            style={[
              styles.flatInputShell,
              {
                backgroundColor: theme.input,
                borderColor: !canonicalLoanIntent ? theme.destructive : theme.border,
              },
            ]}
          >
            <TextInput
              onChangeText={setPurpose}
              placeholder={t('finance.loanApply.form.purposePlaceholder')}
              placeholderTextColor={theme.placeholder}
              style={[styles.flatTextInput, { color: theme.foreground }]}
              value={purpose}
            />
            <TouchableOpacity
              accessibilityLabel={t('finance.loanApply.form.purposeGenerate')}
              accessibilityRole="button"
              disabled={!canonicalLoanIntent}
              hitSlop={6}
              onPress={generatePurposeSuggestion}
              style={[
                styles.magicButton,
                { opacity: canonicalLoanIntent ? 1 : 0.4 },
              ]}
            >
              <Sparkles color={theme.primary} size={13} strokeWidth={2.2} />
              <AppText style={{ color: theme.primary, fontSize: 13, fontWeight: '700' }}>
                Gợi ý AI
              </AppText>
            </TouchableOpacity>
          </View>

          {!canonicalLoanIntent ? (
            <AppText color="destructive" style={{ fontSize: 13, marginTop: -2 }} variant="caption">
              {t('finance.loanApply.form.purposeCategoryUnavailable')}
            </AppText>
          ) : null}
        </View>

        {/* Phân vùng: Nét đứt giữa Mục đích & Số tiền */}
        <View style={[styles.sectionDivider, { borderBottomColor: dashedBorderColor }]} />

        {/* SECTION 2: Số tiền cần vay (VNĐ) */}
        <View style={[styles.fieldBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.fieldHeaderRow}>
            <View style={styles.flatRowLeft}>
              <Coins color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={13} />
              <AppText style={styles.rowLabel} variant="bodyStrong">
                {t('finance.loanApply.form.amount')}
              </AppText>
            </View>
            <AppText color="mutedForeground" style={{ fontSize: 13 }}>
              {formatVnd(principalMin, locale)} – {formatVnd(principalMax, locale)}
            </AppText>
          </View>

          <View
            style={[
              styles.flatInputShell,
              {
                backgroundColor: theme.input,
                borderColor: theme.border,
              },
            ]}
          >
            <CircleDollarSign color={theme.mutedForeground} size={15} />
            <TextInput
              keyboardType="numeric"
              onChangeText={handleAmountChange}
              placeholder="Nhập số tiền cần vay"
              placeholderTextColor={theme.placeholder}
              style={[
                styles.flatTextInput,
                { color: theme.foreground },
              ]}
              value={amount ? amount.replace(/\B(?=(\d{3})+(?!\d))/g, '.') : ''}
            />
            {amount ? (
              <Pressable hitSlop={6} onPress={() => handleAmountChange('')} style={{ padding: 2 }}>
                <X color={theme.mutedForeground} size={13} />
              </Pressable>
            ) : null}
            <View
              style={[
                styles.inlineSuffix,
                { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : modernBankingColors.surfaceSecondary },
              ]}
            >
              <AppText style={{ color: theme.foreground, fontSize: 13, fontWeight: '700' }}>
                VNĐ
              </AppText>
            </View>
          </View>

          <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: -2 }} variant="caption">
            Hạn mức cho phép: {formatVnd(principalMin, locale)} – {formatVnd(principalMax, locale)} · Bội số {formatVnd(principalStep, locale)}
          </AppText>

          <RangeSlider
            formatValue={(value) => formatVnd(value, locale)}
            hint={t('finance.loanApply.form.quickSelectHint')}
            max={principalSliderMax}
            min={principalSliderMin}
            onChange={(value) => handleAmountChange(String(Math.round(value)))}
            step={principalStep}
            value={amount}
          />
        </View>

        {/* Phân vùng: Nét đứt giữa Số tiền & Kỳ hạn */}
        <View style={[styles.sectionDivider, { borderBottomColor: dashedBorderColor }]} />

        {/* SECTION 3: Kỳ hạn (Term) */}
        <View style={[styles.fieldBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.fieldHeaderRow}>
            <View style={styles.flatRowLeft}>
              <Calendar color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={13} />
              <AppText style={styles.rowLabel} variant="bodyStrong">
                {t('finance.loanApply.form.term')}
              </AppText>
            </View>
            <AppText color="mutedForeground" style={{ fontSize: 13 }}>
              {termMin} – {termMax} {termUnit}
            </AppText>
          </View>

          {/* Flat Stepper Shell */}
          <View
            style={[
              styles.flatStepperShell,
              {
                backgroundColor: theme.input,
                borderColor: theme.border,
              },
            ]}
          >
            <Pressable
              disabled={Number(termMonths) <= termMin}
              hitSlop={6}
              onPress={() => handleAdjustTerm(-1)}
              style={({ pressed }) => [
                styles.stepperIconButton,
                {
                  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.surfaceSecondary,
                  opacity: Number(termMonths) <= termMin ? 0.3 : pressed ? 0.7 : 1,
                },
              ]}
            >
              <Minus color={theme.foreground} size={14} strokeWidth={2.4} />
            </Pressable>

            <View style={styles.stepperCenterRow}>
              <TextInput
                keyboardType="numeric"
                onChangeText={(t: string) => setTermMonths(t.replace(/[^0-9]/g, ''))}
                placeholder="0"
                placeholderTextColor={theme.placeholder}
                style={[styles.stepperInputSmall, { color: theme.foreground }]}
                value={termMonths}
              />
              <AppText style={{ fontSize: 13, color: theme.mutedForeground }} variant="body">
                {termUnit}
              </AppText>
            </View>

            <Pressable
              disabled={Number(termMonths) >= termMax}
              hitSlop={6}
              onPress={() => handleAdjustTerm(1)}
              style={({ pressed }) => [
                styles.stepperIconButton,
                {
                  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.surfaceSecondary,
                  opacity: Number(termMonths) >= termMax ? 0.3 : pressed ? 0.7 : 1,
                },
              ]}
            >
              <Plus color={theme.foreground} size={14} strokeWidth={2.4} />
            </Pressable>
          </View>

          <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: -2 }} variant="caption">
            Thời hạn cho vay cho phép: {termMin} – {termMax} {termUnit}
          </AppText>

          <RangeSlider
            formatValue={(value) => `${Math.round(value)} ${termUnit}`}
            hint={t('finance.loanApply.form.quickSelectHint')}
            max={termMax}
            min={termMin}
            onChange={(value) => setTermMonths(String(Math.round(value)))}
            step={termStep}
            value={termMonths}
          />
        </View>

        {/* Phân vùng: Nét đứt giữa Kỳ hạn & Lãi suất */}
        <View style={[styles.sectionDivider, { borderBottomColor: dashedBorderColor }]} />

        {/* SECTION 4: Mức lãi suất yêu cầu (Interest Rate) */}
        <View style={[styles.fieldBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.fieldHeaderRow}>
            <View style={styles.flatRowLeft}>
              <Percent color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={13} />
              <AppText style={styles.rowLabel} variant="bodyStrong">
                {t('finance.loanApply.form.interest')}
              </AppText>
            </View>
            <AppText color="mutedForeground" style={{ fontSize: 13 }}>
              {rateMin}% – {rateMax}% / {rateUnit}
            </AppText>
          </View>

          <View
            style={[
              styles.flatInputShell,
              {
                backgroundColor: theme.input,
                borderColor: theme.border,
              },
            ]}
          >
            <TextInput
              keyboardType="numeric"
              onChangeText={(value: string) =>
                setRequestedInterestRate(value.replace(/[^0-9.,]/g, '').replace(',', '.'))
              }
              placeholder="Nhập lãi suất"
              placeholderTextColor={theme.placeholder}
              style={[
                styles.flatTextInput,
                { color: theme.foreground },
              ]}
              value={requestedInterestRate}
            />
            <View
              style={[
                styles.inlineSuffix,
                { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : modernBankingColors.surfaceSecondary },
              ]}
            >
              <AppText style={{ color: theme.foreground, fontSize: 13, fontWeight: '700' }}>
                % / {rateUnit}
              </AppText>
            </View>
          </View>

          <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: -2 }} variant="caption">
            Khoảng lãi suất yêu cầu: {rateMin}% – {rateMax}% / {rateUnit}
          </AppText>

          <RangeSlider
            formatValue={(value) => `${Number(value.toFixed(2))}%`}
            hint={t('finance.loanApply.form.quickSelectHint')}
            max={rateMax}
            min={rateMin}
            onChange={(value) => setRequestedInterestRate(String(Number(value.toFixed(2))))}
            step={rateStep}
            value={requestedInterestRate}
          />
        </View>

        {/* Phân vùng: Nét đứt giữa Lãi suất & Tài liệu */}
        <View style={[styles.sectionDivider, { borderBottomColor: dashedBorderColor }]} />

        {/* SECTION 5: Tài liệu chứng minh (Supporting Documents) */}
        <View style={[styles.fieldBlock, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.fieldHeaderRow}>
            <View style={styles.flatRowLeft}>
              <FileText color={isDark ? modernBankingColors.textMuted : modernBankingColors.textSecondary} size={13} />
              <AppText style={styles.rowLabel} variant="bodyStrong">
                {t('finance.loanApply.form.supportingDocumentsTitle')}
              </AppText>
            </View>
            <AppText color="mutedForeground" style={{ fontSize: 13 }}>
              ({supportingDocuments.length}/{MAX_SUPPORTING_DOCUMENTS})
            </AppText>
          </View>

          <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: -2, marginBottom: 4 }} variant="caption">
            {t('finance.loanApply.form.supportingDocumentsSubtitle')}
          </AppText>

          <LoanSupportingDocumentGrid
            documents={supportingDocuments}
            maxFiles={MAX_SUPPORTING_DOCUMENTS}
            onAdd={() => void pickSupportingDocuments()}
            onRemove={(localId) =>
              setSupportingDocuments((current) => current.filter((item) => item.localId !== localId))
            }
          />
        </View>

        {/* Phân vùng: Nét đứt trước nút Xem dự toán */}
        <View style={[styles.sectionDivider, { borderBottomColor: dashedBorderColor }]} />

        {/* Error Notification nếu có */}
        {error ? (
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
            <AppText style={{ color: theme.destructive, flex: 1, fontSize: 13 }} variant="body">
              {error}
            </AppText>
          </View>
        ) : null}

        {/* Security Note */}
        <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: 6, paddingVertical: 2 }}>
          <TrendingUp color={theme.primary} size={13} style={{ marginTop: 1 }} />
          <AppText color="mutedForeground" style={{ flex: 1, fontSize: 13, lineHeight: 19 }} variant="caption">
            Dự toán khoản vay và lịch trả nợ định kỳ sẽ được tự động mô phỏng chi tiết ở bước kế tiếp.
          </AppText>
        </View>

        {/* Nút Xem dự toán ở cuối trang */}
        <View style={{ marginTop: 4, marginBottom: 8 }}>
          <AppButton
            disabled={!canonicalLoanIntent || previewing}
            loading={previewing}
            onPress={openPreview}
            style={styles.flatSubmitButton}
          >
            <AppText style={{ color: modernBankingColors.white, fontSize: 14, fontWeight: '700' }} variant="bodyStrong">
              {previewing ? 'Đang tạo dự toán...' : t('finance.loanApply.form.preview')}
            </AppText>
          </AppButton>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  readinessBar: {
    marginBottom: 8,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 11,
    paddingVertical: 9,
    width: '100%',
  },
  readinessRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  readinessTitleText: {
    fontSize: 13,
    fontWeight: '700',
  },
  readinessDescText: {
    fontSize: 13,
    lineHeight: 19,
    marginTop: 1,
  },
  readinessTag: {
    borderRadius: 6,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  sectionDivider: {
    borderBottomWidth: 1.5,
    borderStyle: 'dashed',
    marginVertical: 4,
    width: '100%',
  },
  productBlock: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    marginBottom: 8,
    gap: 6,
    width: '100%',
  },
  productHeaderRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  productIconBox: {
    alignItems: 'center',
    borderRadius: 7,
    height: 28,
    justifyContent: 'center',
    width: 28,
  },
  productTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  productDesc: {
    fontSize: 13,
    lineHeight: 19,
    marginTop: 0.5,
  },
  tagBadge: {
    borderRadius: 5,
    borderWidth: 1,
    paddingHorizontal: 6,
    paddingVertical: 2,
  },
  hairline: {
    borderRadius: 1,
    height: 2,
    marginBottom: 2,
    marginTop: 2,
    width: '100%',
  },
  dashedLine: {
    borderBottomWidth: 1.5,
    borderStyle: 'dashed',
    marginVertical: 4,
    width: '100%',
  },
  flatMetricRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 26,
    paddingVertical: 2,
  },
  flatMetricLeft: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  metricLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
  metricValuePrimary: {
    fontSize: 14,
    fontWeight: '800',
  },
  dualMetricRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 2,
    width: '100%',
  },
  metricCol: {
    flex: 1,
    gap: 2,
  },
  metricColHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
  },
  metricValue: {
    fontSize: 13,
    fontWeight: '600',
  },
  metricColDivider: {
    height: 24,
    marginHorizontal: 8,
    width: 1,
  },
  flatChooseButton: {
    alignItems: 'center',
    borderRadius: 8,
    flexDirection: 'row',
    justifyContent: 'center',
    minHeight: 40,
  },

  subtleDivider: {
    height: 1,
    marginHorizontal: -20,
    marginVertical: 18,
  },

  // Flat Minimalist Styles (View 1)
  flatItemBlock: {
    width: '100%',
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    marginBottom: 8,
  },
  flatItemHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  flatItemIconBox: {
    alignItems: 'center',
    borderRadius: 8,
    height: 34,
    justifyContent: 'center',
    width: 34,
  },
  flatItemTitle: {
    fontSize: 15,
    fontWeight: '700',
    letterSpacing: -0.2,
  },
  flatItemDesc: {
    fontSize: 14,
    lineHeight: 19,
    marginTop: 2,
  },
  flatItemBadge: {
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  flatMetricsGroup: {
    marginTop: 12,
    gap: 8,
    width: '100%',
  },
  flatLimitRow: {
    alignItems: 'flex-start',
    gap: 4,
    justifyContent: 'space-between',
  },
  flatLimitLeft: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  flatSubRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    width: '100%',
  },
  flatSubCol: {
    flex: 1,
    gap: 3,
  },
  flatSubLabelRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
  },
  flatSubLabel: {
    fontSize: 14,
    fontWeight: '500',
  },
  flatSubValue: {
    fontSize: 14,
    fontWeight: '600',
  },
  flatActionBtn: {
    alignItems: 'center',
    borderRadius: 10,
    flexDirection: 'row',
    justifyContent: 'center',
    marginHorizontal: 0,
    minHeight: 48,
    marginTop: 14,
  },

  // Flat Form Fields
  fieldBlock: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
    marginBottom: 8,
    gap: 6,
    width: '100%',
  },
  fieldHeaderRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  flatRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 28,
    paddingVertical: 2,
  },
  flatRowLeft: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  rowLabel: {
    fontSize: 13,
    fontWeight: '700',
  },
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
    fontSize: 14,
    fontWeight: '500',
    paddingVertical: 8,
  },
  inlineSuffix: {
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 5,
  },
  magicButton: {
    alignItems: 'center',
    backgroundColor: 'rgba(240, 167, 56, 0.14)',
    borderRadius: 6,
    flexDirection: 'row',
    gap: 4,
    paddingHorizontal: 9,
    paddingVertical: 6,
  },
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
    fontSize: 14,
    fontWeight: '600',
    minWidth: 26,
    padding: 0,
    textAlign: 'center',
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
  flatSubmitButton: {
    alignItems: 'center',
    borderRadius: 10,
    flexDirection: 'row',
    justifyContent: 'center',
    minHeight: 48,
  },
});
