import React, { useCallback, useMemo, useState } from 'react';
import {
  Image,
  RefreshControl,
  ScrollView,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import { Href, useRouter } from 'expo-router';
import {
  AlertCircle,
  Calculator,
  Clock,
  Eye,
  EyeOff,
  Folder,
  Gauge,
  List,
  ReceiptText,
  ShieldCheck,
  ShoppingBag,
  Tag,
  Wallet,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { AppHeader } from '@/components/navigation/app-header';
import {
  SmoothRefreshHeader,
  SMOOTH_SCROLL_PROPS,
} from '@/components/ui/smooth-refresh-header';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import {
  financeApi,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { creditScoreApi } from '@/features/credit-score/api/credit-score.api';
import { formatLocaleDate, formatVnd } from '@/features/finance/utils/formatters';
import { getLoanProductNameTranslationKey } from '@/features/finance/utils/loan-product-translations';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';
import { styles } from '@/styles/home-screen.styles';

const CARD_BACKGROUND = require('@/assets/backgrounds/card_background.png');

interface DueRepaymentItem {
  id: string;
  title: string;
  code: string;
  dueAmount: number;
  dueDateFormatted: string;
  remainingDaysText: string;
  isOverdue: boolean;
}

interface LoanPackageItem {
  id: string;
  name: string;
  limitText: string;
  interestText: string;
  termText: string;
}

export function BorrowerDashboardScreen() {
  const router = useRouter();
  const { locale, t } = useI18n();
  const { theme, mode } = useAppTheme();
  const isDark = mode === 'dark';
  const currentUser = useAuthStore((state) => state.currentUser);

  const [showBalance, setShowBalance] = useState(true);
  const [referenceTime, setReferenceTime] = useState(() => Date.now());

  // Fetch danh sách khoản vay của người vay
  const loansResource = useFinanceResource(
    useCallback(async () => {
      const loans = await financeApi.borrowerLoans({ page: 1, limit: 20 });
      const activeLoans = loans.items.filter((loan) =>
        ['ACTIVE', 'RESCHEDULED', 'OVERDUE'].includes(loan.status),
      );
      const scheduleResults = await Promise.allSettled(
        activeLoans.map((loan) => financeApi.officialSchedule(loan.id)),
      );
      const scheduleByLoanId = Object.fromEntries(
        activeLoans.map((loan, index) => [
          loan.id,
          scheduleResults[index].status === 'fulfilled'
            ? scheduleResults[index].value
            : null,
        ]),
      );

      return { ...loans, scheduleByLoanId };
    }, []),
  );

  // Fetch gói vay sản phẩm
  const productsResource = useFinanceResource(
    useCallback(() => financeApi.loanProducts(), []),
  );

  // Fetch hạn mức tín dụng
  const creditSummaryResource = useFinanceResource(
    useCallback(() => creditScoreApi.getSummary(), []),
  );
  const borrowingCapacityResource = useFinanceResource(
    useCallback(() => financeApi.checkEligibility(), []),
  );

  const isRefreshing =
    loansResource.loading ||
    productsResource.loading ||
    creditSummaryResource.loading ||
    borrowingCapacityResource.loading;

  const handleRefresh = useCallback(() => {
    setReferenceTime(Date.now());
    loansResource.reload();
    productsResource.reload();
    creditSummaryResource.reload();
    borrowingCapacityResource.reload();
  }, [loansResource, productsResource, creditSummaryResource, borrowingCapacityResource]);

  // Hạn mức khả dụng
  const availableCreditLimit = useMemo(() => {
    return borrowingCapacityResource.data?.availableBorrowingLimit ??
      creditSummaryResource.data?.maxLoanAmount ?? 0;
  }, [borrowingCapacityResource.data, creditSummaryResource.data]);

  // Tổng dư nợ hiện tại
  const totalDebt = useMemo(() => {
    const reportedExposure = borrowingCapacityResource.data?.outstandingExposure;
    if (reportedExposure !== undefined) return reportedExposure;
    const items = loansResource.data?.items;
    if (Array.isArray(items) && items.length > 0) {
      const active = items.filter((l) =>
        ['ACTIVE', 'RESCHEDULED', 'OVERDUE'].includes(l.status),
      );
      if (active.length > 0) {
        return active.reduce(
          (sum, l) => sum + (Number(l.outstandingPrincipal || l.amount) || 0),
          0,
        );
      }
    }
    return 0;
  }, [borrowingCapacityResource.data, loansResource.data]);

  // Danh sách khoản vay đang hoạt động / cần thanh toán (chỉ hiển thị khi đã giải ngân)
  const activeLoans: DueRepaymentItem[] = useMemo(() => {
    const items = loansResource.data?.items;
    if (Array.isArray(items) && items.length > 0) {
      const filtered = items.filter((l) =>
        ['ACTIVE', 'RESCHEDULED', 'OVERDUE'].includes(l.status),
      );
      if (filtered.length > 0) {
        return filtered.map((loan) => {
          const officialSchedule = loansResource.data?.scheduleByLoanId[loan.id];
          const nextInstallment = officialSchedule?.nextInstallment;

          const dueDateRaw = nextInstallment?.dueDate;
          const parsedDueDate = dueDateRaw ? new Date(dueDateRaw) : null;

          const isValidDueDate = Boolean(
            parsedDueDate && !Number.isNaN(parsedDueDate.getTime())
          );

          const dayDiff =
            isValidDueDate && parsedDueDate
              ? Math.ceil(
                  (parsedDueDate.getTime() - referenceTime) /
                    (1000 * 60 * 60 * 24),
                )
              : null;

          const isOverdue =
            loan.status === 'OVERDUE' ||
            (dayDiff !== null && dayDiff < 0);

          return {
            id: loan.id,
            title: loan.purpose?.trim() || loan.loanProductName || 'Khoản vay',
            code: loan.referenceCode
              ? `#${loan.referenceCode}`
              : `#${loan.id.slice(0, 5).toUpperCase()}`,

            dueAmount: nextInstallment?.remainingTotal ?? 0,

            dueDateFormatted:
              isValidDueDate && parsedDueDate
                ? formatLocaleDate(parsedDueDate, locale)
                : officialSchedule && !nextInstallment
                  ? 'Đã hoàn tất'
                  : 'Chờ cập nhật',

            remainingDaysText:
              officialSchedule && !nextInstallment
                ? 'Không còn kỳ phải trả'
                : dayDiff === null
                  ? 'Chờ cập nhật'
                  : dayDiff > 0
                    ? `Còn ${dayDiff} ngày`
                    : dayDiff === 0
                      ? 'Hôm nay'
                      : `Quá hạn ${Math.abs(dayDiff)} ngày`,

            isOverdue,
          };
        });
      }
    }

    return [];
  }, [loansResource.data, locale, referenceTime]);

  // Danh sách gói vay đề xuất
  const recommendedPackages: LoanPackageItem[] = useMemo(() => {
    const products = productsResource.data;
    if (Array.isArray(products) && products.length > 0) {
      return products
        .filter((product) => product.eligibleForProduct)
        .map((product) => {
          const nameTranslationKey = getLoanProductNameTranslationKey(product.shortName);

          return {
            id: String(product.id),
            name: nameTranslationKey ? t(nameTranslationKey) : product.name || 'Gói vay',
            limitText: formatVnd(product.effectiveMaxPrincipal, locale),
            interestText: `Từ ${product.interest?.min ?? product.interest?.default ?? 0}%/năm`,
            termText: `${product.term?.min ?? 1}-${product.term?.max ?? 12} tháng`,
          };
        });
    }

    return [];
  }, [productsResource.data, locale, t]);

  // Có khoản vay đang hoạt động hay không
  const hasActiveLoans = activeLoans.length > 0;

  // Điều hướng 8 tiện ích
  const handleQuickAction = (action: string) => {
    switch (action) {
      case 'APPLY_LOAN':
        router.push('/(app)/loans/apply' as Href);
        break;
      case 'MY_LOANS':
        router.push('/(app)/(tabs)/loans' as Href);
        break;
      case 'TRANSACTIONS':
        // router.push('/(app)/wallet' as Href);
        alert('Chức năng đang được phát triển');
        break;
      case 'FINANCIAL_PROFILE':
        router.push('/(app)/profile/financial-risk' as Href);
        break;
      case 'REPAYMENT_SCHEDULE':
        if (activeLoans.length > 0) {
          router.push('/(app)/loans/repayment-schedule' as Href);
        } else {
          router.push('/(app)/(tabs)/loans' as Href);
        }
        break;
      case 'PAYOFF':
        router.push('/(app)/loans/payoff' as Href);
        break;
      case 'WALLET':
        router.push('/(app)/wallet' as Href);
        break;
      case 'CREDIT_SCORE':
        router.push('/(app)/(tabs)/credit-score' as Href);
        break;
      default:
        break;
    }
  };

  // Nút Thanh toán ngay
  const handlePayNow = (loanId: string) => {
    router.push({
      pathname: '/(app)/loans/make-payment',
      params: { loanId },
    } as Href);
  };

  // Đăng ký trực tiếp gói vay được đề xuất
  const handleApplyLoan = (productId: string) => {
    router.push({
      pathname: '/(app)/loans/apply',
      params: { productId },
    } as Href);
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* 1. AppHeader chuẩn với LENDMATE và lời chào */}
      <AppHeader
        subtitle={
          currentUser?.fullName
            ? `Xin chào, ${currentUser.fullName}`
            : 'Xin chào, Người vay A'
        }
      />

      <ScrollView
        {...SMOOTH_SCROLL_PROPS}
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            colors={['transparent']}
            onRefresh={handleRefresh}
            progressBackgroundColor="transparent"
            progressViewOffset={-1000}
            refreshing={isRefreshing}
            tintColor="transparent"
          />
        }
        showsVerticalScrollIndicator={false}
      >
        <SmoothRefreshHeader refreshing={isRefreshing} />

        {/* 2. Hero Card: Hạn mức khả dụng & Tổng dư nợ */}
        <View style={styles.heroCardShadow}>
          <LinearGradient
            colors={['#9b4206ff', '#c8640cff', '#f39c12']}
            end={{ x: 1, y: 1 }}
            start={{ x: 0, y: 0 }}
            style={styles.heroCard}
          >
            {/* Vân nền họa tiết chìm */}
            <Image
              resizeMode="cover"
              source={CARD_BACKGROUND}
              style={styles.cardPattern}
            />

            <AppText style={styles.heroCardTitle}>Hạn mức khả dụng</AppText>

            <View style={styles.balanceRow}>
              <AppText numberOfLines={1} style={styles.balanceAmount}>
                {showBalance ? formatVnd(availableCreditLimit, locale) : '•••••••• VNĐ'}
              </AppText>
              <TouchableOpacity
                activeOpacity={0.7}
                hitSlop={{ bottom: 12, left: 12, right: 12, top: 12 }}
                onPress={() => setShowBalance(!showBalance)}
                style={styles.eyeButton}
              >
                {showBalance ? (
                  <Eye color="#f9f1d4ff" size={24} strokeWidth={2.2} />
                ) : (
                  <EyeOff color="#f9f1d4ff" size={24} strokeWidth={2.2} />
                )}
              </TouchableOpacity>
            </View>

            <AppText style={styles.heroSubtitleNote}>
              Tổng dư nợ hiện tại: {showBalance ? formatVnd(totalDebt, locale) : '•••••••• VNĐ'}
            </AppText>
          </LinearGradient>
        </View>

        {/* 3. Grid 8 nút tiện ích nhanh (4 icon / hàng, nhỏ gọn trên nền) */}
        <View style={styles.featuresWrap}>
          {/* Hàng 1 */}
          <View style={styles.featureRow}>
            {/* 1. Đăng ký khoản vay */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => handleQuickAction('APPLY_LOAN')}
              style={styles.featureItem}
            >
              <View
                style={[
                  styles.featureIconBox,
                  { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.18)' : '#FEF3C7' },
                ]}
              >
                <ShoppingBag color={isDark ? '#FBBF24' : '#1F2937'} size={21} strokeWidth={2.2} />
              </View>
              <AppText numberOfLines={2} style={[styles.featureLabel, { color: theme.foreground }]}>
                {'Đăng ký\nkhoản vay'}
              </AppText>
            </TouchableOpacity>

            {/* 2. Khoản vay của tôi */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => handleQuickAction('MY_LOANS')}
              style={styles.featureItem}
            >
              <View
                style={[
                  styles.featureIconBox,
                  { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.18)' : '#FEF3C7' },
                ]}
              >
                <List color={isDark ? '#FBBF24' : '#1F2937'} size={21} strokeWidth={2.4} />
              </View>
              <AppText numberOfLines={2} style={[styles.featureLabel, { color: theme.foreground }]}>
                {'Khoản vay\ncủa tôi'}
              </AppText>
            </TouchableOpacity>

            {/* 3. Lịch trả nợ */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => handleQuickAction('REPAYMENT_SCHEDULE')}
              style={styles.featureItem}
            >
              <View
                style={[
                  styles.featureIconBox,
                  { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.18)' : '#FEF3C7' },
                ]}
              >
                <Calculator color={isDark ? '#FBBF24' : '#1F2937'} size={21} strokeWidth={2.2} />
              </View>
              <AppText numberOfLines={2} style={[styles.featureLabel, { color: theme.foreground }]}>
                {'Lịch\ntrả nợ'}
              </AppText>
            </TouchableOpacity>

            {/* 4. Tất toán khoản vay */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => handleQuickAction('PAYOFF')}
              style={styles.featureItem}
            >
              <View
                style={[
                  styles.featureIconBox,
                  { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.18)' : '#FEF3C7' },
                ]}
              >
                <ShieldCheck color={isDark ? '#FBBF24' : '#1F2937'} size={21} strokeWidth={2.2} />
              </View>
              <AppText numberOfLines={2} style={[styles.featureLabel, { color: theme.foreground }]}>
                {'Tất toán\nkhoản vay'}
              </AppText>
            </TouchableOpacity>
          </View>

          {/* Hàng 2 */}
          <View style={[styles.featureRow, { marginTop: 14 }]}>
            {/* 5. Ví của tôi */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => handleQuickAction('WALLET')}
              style={styles.featureItem}
            >
              <View
                style={[
                  styles.featureIconBox,
                  { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.18)' : '#FEF3C7' },
                ]}
              >
                <Wallet color={isDark ? '#FBBF24' : '#1F2937'} size={21} strokeWidth={2.2} />
              </View>
              <AppText numberOfLines={2} style={[styles.featureLabel, { color: theme.foreground }]}>
                {'Ví\ncủa tôi'}
              </AppText>
            </TouchableOpacity>

            {/* 6. Lịch sử giao dịch */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => handleQuickAction('TRANSACTIONS')}
              style={styles.featureItem}
            >
              <View
                style={[
                  styles.featureIconBox,
                  { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.18)' : '#FEF3C7' },
                ]}
              >
                <ReceiptText color={isDark ? '#FBBF24' : '#1F2937'} size={21} strokeWidth={2.2} />
              </View>
              <AppText numberOfLines={2} style={[styles.featureLabel, { color: theme.foreground }]}>
                {'Lịch sử\ngiao dịch'}
              </AppText>
            </TouchableOpacity>

            {/* 7. Hồ sơ tài chính */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => handleQuickAction('FINANCIAL_PROFILE')}
              style={styles.featureItem}
            >
              <View
                style={[
                  styles.featureIconBox,
                  { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.18)' : '#FEF3C7' },
                ]}
              >
                <Folder color={isDark ? '#FBBF24' : '#1F2937'} size={21} strokeWidth={2.2} />
              </View>
              <AppText numberOfLines={2} style={[styles.featureLabel, { color: theme.foreground }]}>
                {'Hồ sơ\ntài chính'}
              </AppText>
            </TouchableOpacity>

            {/* 8. Điểm tín dụng */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => handleQuickAction('CREDIT_SCORE')}
              style={styles.featureItem}
            >
              <View
                style={[
                  styles.featureIconBox,
                  { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.18)' : '#FEF3C7' },
                ]}
              >
                <Gauge color={isDark ? '#FBBF24' : '#1F2937'} size={21} strokeWidth={2.2} />
              </View>
              <AppText numberOfLines={2} style={[styles.featureLabel, { color: theme.foreground }]}>
                {'Điểm\ntín dụng'}
              </AppText>
            </TouchableOpacity>
          </View>
        </View>

        {/* 4. Section: Hiển thị có điều kiện (Không bọc khung card ngoài, scroll tràn viền) */}
        <View style={styles.sectionWrap}>
          {/* Header hàng tiêu đề */}
          <View style={styles.sectionHeaderRow}>
            <AppText style={[styles.sectionHeading, { color: theme.foreground }]}>
              {hasActiveLoans ? 'Khoản cần thanh toán sắp tới' : 'Gói vay đề xuất'}
            </AppText>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => {
                if (hasActiveLoans) {
                  router.push('/(app)/loans/my-loans' as Href);
                } else {
                  router.push('/(app)/loans/apply' as Href);
                }
              }}
              style={styles.seeAllButton}
            >
              <AppText style={[styles.seeAllText, { color: theme.primary }]}>
                Xem tất cả &gt;
              </AppText>
            </TouchableOpacity>
          </View>

          {/* Trường hợp 1: Người vay đang có khoản vay -> Hiển thị "Khoản cần thanh toán sắp tới" */}
          {hasActiveLoans ? (
            <ScrollView
              contentContainerStyle={styles.horizontalScrollList}
              horizontal
              showsHorizontalScrollIndicator={false}
            >
              {activeLoans.map((item) => (
                <View
                  key={item.id}
                  style={[
                    styles.opportunityCard,
                    {
                      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : '#FFFFFF',
                      borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border,
                    },
                  ]}
                >
                  {/* Header: Tên khoản vay & Mã hồ sơ + Badge trạng thái */}
                  <View style={styles.cardHeaderRow}>
                    <View style={{ flex: 1, marginRight: 8 }}>
                      <AppText
                        numberOfLines={1}
                        style={[styles.loanTitle, { color: theme.foreground }]}
                      >
                        {item.title}
                      </AppText>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 2 }}>
                        <Tag color={theme.mutedForeground} size={11} />
                        <AppText style={{ fontSize: 11, color: theme.mutedForeground, fontWeight: '500' }}>
                          {item.code}
                        </AppText>
                      </View>
                    </View>

                    <View
                      style={[
                        styles.badgePill,
                        {
                          backgroundColor: item.isOverdue
                            ? (isDark ? 'rgba(239, 68, 68, 0.16)' : '#FEF2F2')
                            : (isDark ? 'rgba(245, 158, 11, 0.16)' : '#FEF3C7'),
                          borderColor: item.isOverdue
                            ? (isDark ? 'rgba(239, 68, 68, 0.3)' : '#FECACA')
                            : (isDark ? 'rgba(245, 158, 11, 0.3)' : '#FDE68A'),
                        },
                      ]}
                    >
                      {item.isOverdue ? (
                        <AlertCircle color="#EF4444" size={11} strokeWidth={2.4} />
                      ) : (
                        <Clock color={isDark ? '#FBBF24' : '#D97706'} size={11} strokeWidth={2.4} />
                      )}
                      <AppText
                        style={[
                          styles.badgeText,
                          { color: item.isOverdue ? '#EF4444' : (isDark ? '#FBBF24' : '#D97706') },
                        ]}
                      >
                        {item.remainingDaysText}
                      </AppText>
                    </View>
                  </View>

                  {/* 3 Cột chỉ số chuẩn app: Rộng rãi, không bao giờ bị cắt chữ */}
                  <View
                    style={[
                      styles.statsBox,
                      {
                        backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : '#F9FAFB',
                        borderColor: isDark ? 'rgba(255, 255, 255, 0.06)' : '#F3F4F6',
                      },
                    ]}
                  >
                    {/* Cột 1: Số tiền cần trả */}
                    <View style={styles.statColLeft}>
                      <AppText style={[styles.statMicroLabel, { color: theme.mutedForeground }]}>
                        SỐ TIỀN CẦN TRẢ
                      </AppText>
                      <AppText
                        numberOfLines={1}
                        style={[
                          styles.statValue,
                          {
                            color: item.isOverdue ? '#EF4444' : (isDark ? '#FBBF24' : '#D97706'),
                            fontSize: 13.5,
                          },
                        ]}
                      >
                        {formatVnd(item.dueAmount, locale)}
                      </AppText>
                    </View>

                    <View
                      style={[
                        styles.statDivider,
                        { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#E5E7EB' },
                      ]}
                    />

                    {/* Cột 2: Hạn thanh toán */}
                    <View style={styles.statColCenter}>
                      <AppText style={[styles.statMicroLabel, { color: theme.mutedForeground }]}>
                        HẠN THANH TOÁN
                      </AppText>
                      <AppText
                        numberOfLines={1}
                        style={[
                          styles.statValue,
                          { color: item.isOverdue ? '#EF4444' : theme.foreground },
                        ]}
                      >
                        {item.dueDateFormatted}
                      </AppText>
                    </View>

                    <View
                      style={[
                        styles.statDivider,
                        { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#E5E7EB' },
                      ]}
                    />

                    {/* Cột 3: Kỳ thanh toán */}
                    <View style={styles.statColRight}>
                      <AppText style={[styles.statMicroLabel, { color: theme.mutedForeground }]}>
                        KỲ THANH TOÁN
                      </AppText>
                      <AppText numberOfLines={1} style={[styles.statValue, { color: theme.foreground }]}>
                        Định kỳ
                      </AppText>
                    </View>
                  </View>

                  {/* Nút hành động Thanh toán ngay */}
                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => handlePayNow(item.id)}
                    style={[
                      styles.investButton,
                      { backgroundColor: item.isOverdue ? '#DC2626' : theme.primary },
                    ]}
                  >
                    <AppText style={styles.investButtonText}>
                      THANH TOÁN NGAY
                    </AppText>
                  </TouchableOpacity>
                </View>
              ))}
            </ScrollView>
          ) : recommendedPackages.length > 0 ? (
            /* Trường hợp 2: Người vay không có khoản vay -> Hiển thị "Gói vay đề xuất" */
            <ScrollView
              contentContainerStyle={styles.horizontalScrollList}
              horizontal
              showsHorizontalScrollIndicator={false}
            >
              {recommendedPackages.map((item) => (
                <View
                  key={item.id}
                  style={[
                    styles.opportunityCard,
                    {
                      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : '#FFFFFF',
                      borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border,
                    },
                  ]}
                >
                  {/* Header: Tên gói vay + Badge ưu đãi */}
                  <View style={styles.cardHeaderRow}>
                    <AppText
                      numberOfLines={1}
                      style={[styles.loanTitle, { color: theme.foreground }]}
                    >
                      {item.name}
                    </AppText>
                    <View
                      style={[
                        styles.badgePill,
                        { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.16)' : '#ECFDF5' },
                      ]}
                    >
                      <AppText style={[styles.badgeText, { color: '#10B981' }]}>
                        Lãi suất tốt
                      </AppText>
                    </View>
                  </View>

                  {/* 3 Cột chỉ số chính */}
                  <View
                    style={[
                      styles.statsBox,
                      {
                        backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : '#F9FAFB',
                        borderColor: isDark ? 'rgba(255, 255, 255, 0.06)' : '#F3F4F6',
                      },
                    ]}
                  >
                    <View style={styles.statColLeft}>
                      <AppText style={[styles.statMicroLabel, { color: theme.mutedForeground }]}>
                        HẠN MỨC TỐI ĐA
                      </AppText>
                      <AppText numberOfLines={1} style={[styles.statValue, { color: theme.foreground }]}>
                        {item.limitText}
                      </AppText>
                    </View>

                    <View
                      style={[
                        styles.statDivider,
                        { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#E5E7EB' },
                      ]}
                    />

                    <View style={styles.statColCenter}>
                      <AppText style={[styles.statMicroLabel, { color: theme.mutedForeground }]}>
                        LÃI SUẤT TỪ
                      </AppText>
                      <AppText numberOfLines={1} style={[styles.statValue, { color: '#10B981' }]}>
                        {item.interestText}
                      </AppText>
                    </View>

                    <View
                      style={[
                        styles.statDivider,
                        { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#E5E7EB' },
                      ]}
                    />

                    <View style={styles.statColRight}>
                      <AppText style={[styles.statMicroLabel, { color: theme.mutedForeground }]}>
                        THỜI HẠN
                      </AppText>
                      <AppText numberOfLines={1} style={[styles.statValue, { color: theme.foreground }]}>
                        {item.termText}
                      </AppText>
                    </View>
                  </View>

                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => handleApplyLoan(item.id)}
                    style={[styles.cardActionButton, { backgroundColor: theme.primary }]}
                  >
                    <AppText numberOfLines={1} style={styles.cardActionButtonText}>ĐĂNG KÝ VAY</AppText>
                  </TouchableOpacity>
                </View>
              ))}
            </ScrollView>
          ) : (
            <View style={{ paddingVertical: 18, alignItems: 'center' }}>
              <AppText style={{ color: theme.mutedForeground, fontSize: 13 }}>
                Hiện chưa có gói vay đề xuất nào khả dụng.
              </AppText>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}
