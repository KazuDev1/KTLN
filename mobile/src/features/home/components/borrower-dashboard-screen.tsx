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
  Calculator,
  Eye,
  EyeOff,
  Folder,
  List,
  ReceiptText,
  ShoppingBag,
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

const CARD_BACKGROUND = require('@/assets/images/card_background.png');

interface DueRepaymentItem {
  id: string;
  title: string;
  code: string;
  dueAmount: number;
  dueDateFormatted: string;
  remainingDaysText: string;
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
        ['ACTIVE', 'OVERDUE'].includes(loan.status),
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

  const isRefreshing =
    loansResource.loading ||
    productsResource.loading ||
    creditSummaryResource.loading;

  const handleRefresh = useCallback(() => {
    setReferenceTime(Date.now());
    loansResource.reload();
    productsResource.reload();
    creditSummaryResource.reload();
  }, [loansResource, productsResource, creditSummaryResource]);

  // Hạn mức khả dụng
  const availableCreditLimit = useMemo(() => {
    return creditSummaryResource.data?.maxLoanAmount ?? 0;
  }, [creditSummaryResource.data]);

  // Tổng dư nợ hiện tại
  const totalDebt = useMemo(() => {
    const items = loansResource.data?.items;
    if (Array.isArray(items) && items.length > 0) {
      const active = items.filter((l) =>
        ['ACTIVE', 'OVERDUE'].includes(l.status),
      );
      if (active.length > 0) {
        return active.reduce(
          (sum, l) => sum + (Number(l.outstandingPrincipal || l.amount) || 0),
          0,
        );
      }
    }
    return 0;
  }, [loansResource.data]);

  // Danh sách khoản vay đang hoạt động / cần thanh toán (chỉ hiển thị khi đã giải ngân)
  const activeLoans: DueRepaymentItem[] = useMemo(() => {
    const items = loansResource.data?.items;
    if (Array.isArray(items) && items.length > 0) {
      const filtered = items.filter((l) =>
        ['ACTIVE', 'OVERDUE'].includes(l.status),
      );
      if (filtered.length > 0) {
        return filtered.map((loan) => {
          const officialSchedule = loansResource.data?.scheduleByLoanId[loan.id];
          const nextInstallment = officialSchedule?.nextInstallment;
          const dueDateRaw = nextInstallment?.dueDate;
          const parsedDueDate = dueDateRaw ? new Date(dueDateRaw) : null;
          const isValidDueDate = Boolean(parsedDueDate && !Number.isNaN(parsedDueDate.getTime()));

          const dayDiff = isValidDueDate && parsedDueDate
            ? Math.ceil((parsedDueDate.getTime() - referenceTime) / (1000 * 60 * 60 * 24))
            : null;

          return {
            id: loan.id,
            title: loan.purpose?.trim() || loan.loanProductName || 'Khoản vay',
            code: loan.referenceCode ? `#${loan.referenceCode}` : `#${loan.id.slice(0, 5).toUpperCase()}`,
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

  // Điều hướng 6 tiện ích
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
        alert('Chức năng đang được phát triển')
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
      case 'WALLET':
        router.push('/(app)/wallet' as Href);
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

        {/* 3. Grid 6 nút tiện ích nhanh */}
        <View
          style={[
            styles.featuresCard,
            {
              backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : '#FFFFFF',
              borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border,
            },
          ]}
        >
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
                <ShoppingBag color={isDark ? '#FBBF24' : '#1F2937'} size={25} strokeWidth={2.2} />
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
                <List color={isDark ? '#FBBF24' : '#1F2937'} size={26} strokeWidth={2.4} />
              </View>
              <AppText numberOfLines={2} style={[styles.featureLabel, { color: theme.foreground }]}>
                {'Khoản vay\ncủa tôi'}
              </AppText>
            </TouchableOpacity>

            {/* 3. Lịch sử giao dịch */}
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
                <ReceiptText color={isDark ? '#FBBF24' : '#1F2937'} size={25} strokeWidth={2.2} />
              </View>
              <AppText numberOfLines={2} style={[styles.featureLabel, { color: theme.foreground }]}>
                {'Lịch sử\ngiao dịch'}
              </AppText>
            </TouchableOpacity>
          </View>

          {/* Hàng 2 */}
          <View style={[styles.featureRow, { marginTop: 18 }]}>
            {/* 4. Hồ sơ tài chính */}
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
                <Folder color={isDark ? '#FBBF24' : '#1F2937'} size={24} strokeWidth={2.2} />
              </View>
              <AppText numberOfLines={2} style={[styles.featureLabel, { color: theme.foreground }]}>
                {'Hồ sơ\ntài chính'}
              </AppText>
            </TouchableOpacity>

            {/* 5. Lịch trả nợ */}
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
                <Calculator color={isDark ? '#FBBF24' : '#1F2937'} size={25} strokeWidth={2.2} />
              </View>
              <AppText numberOfLines={2} style={[styles.featureLabel, { color: theme.foreground }]}>
                {'Lịch\ntrả nợ'}
              </AppText>
            </TouchableOpacity>

            {/* 6. Ví của tôi */}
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
                <Wallet color={isDark ? '#FBBF24' : '#1F2937'} size={24} strokeWidth={2.2} />
              </View>
              <AppText numberOfLines={2} style={[styles.featureLabel, { color: theme.foreground }]}>
                Ví của tôi
              </AppText>
            </TouchableOpacity>
          </View>
        </View>

        {/* 4. Section: Hiển thị có điều kiện */}
        <View
          style={[
            styles.opportunitiesSection,
            {
              backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : '#FFFFFF',
              borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border,
            },
          ]}
        >
          {/* Header hàng tiêu đề */}
          <AppText style={[styles.sectionHeading, { color: theme.foreground }]}>
            {hasActiveLoans ? 'Khoản cần thanh toán sắp tới' : 'Gói vay đề xuất'}
          </AppText>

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
                    styles.cardItem,
                    {
                      backgroundColor: isDark ? 'rgba(245, 158, 11, 0.08)' : '#FEF3C7',
                      borderColor: isDark ? 'rgba(245, 158, 11, 0.25)' : '#FDE68A',
                    },
                  ]}
                >
                  <View>
                    <AppText
                      numberOfLines={2}
                      style={[styles.cardItemTitle, { color: theme.foreground }]}
                    >
                      {item.title} {item.code}
                    </AppText>

                    <View style={styles.metaRow}>
                      <AppText style={[styles.metaLabel, { color: theme.mutedForeground }]}>
                        Số tiền đến hạn:
                      </AppText>
                      <AppText style={[styles.metaVal, { color: theme.foreground }]}>
                        {formatVnd(item.dueAmount, locale)}
                      </AppText>
                    </View>

                    <View style={styles.metaRow}>
                      <AppText style={[styles.metaLabel, { color: theme.mutedForeground }]}>
                        Ngày đến hạn:
                      </AppText>
                      <View style={{ alignItems: 'flex-end' }}>
                        <AppText style={[styles.metaVal, { color: theme.foreground }]}>
                          {item.dueDateFormatted}
                        </AppText>
                        <AppText
                          style={[
                            styles.dueDaysText,
                            { color: isDark ? '#F59E0B' : '#D97706', marginTop: 2 },
                          ]}
                        >
                          ({item.remainingDaysText})
                        </AppText>
                      </View>
                    </View>
                  </View>

                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => handlePayNow(item.id)}
                    style={[styles.cardActionButton, { backgroundColor: '#F59E0B' }]}
                  >
                    <AppText numberOfLines={1} style={styles.cardActionButtonText}>THANH TOÁN NGAY</AppText>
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
                    styles.cardItem,
                    {
                      backgroundColor: isDark ? 'rgba(245, 158, 11, 0.08)' : '#FEF3C7',
                      borderColor: isDark ? 'rgba(245, 158, 11, 0.25)' : '#FDE68A',
                    },
                  ]}
                >
                  <View>
                    <AppText
                      numberOfLines={1}
                      style={[styles.cardItemTitle, { color: theme.foreground }]}
                    >
                      {item.name}
                    </AppText>

                    <View style={styles.metaRow}>
                      <AppText style={[styles.metaLabel, { color: theme.mutedForeground }]}>
                        Hạn mức:
                      </AppText>
                      <AppText style={[styles.metaVal, { color: theme.foreground }]}>
                        {item.limitText}
                      </AppText>
                    </View>

                    <View style={styles.metaRow}>
                      <AppText style={[styles.metaLabel, { color: theme.mutedForeground }]}>
                        Lãi suất:
                      </AppText>
                      <AppText style={[styles.metaVal, { color: theme.foreground }]}>
                        {item.interestText}
                      </AppText>
                    </View>

                    <View style={styles.metaRow}>
                      <AppText style={[styles.metaLabel, { color: theme.mutedForeground }]}>
                        Thời hạn:
                      </AppText>
                      <AppText style={[styles.metaVal, { color: theme.foreground }]}>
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

