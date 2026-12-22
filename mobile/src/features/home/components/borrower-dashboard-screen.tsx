import { cardLayout, modernBankingColors, spacing } from '@/theme/tokens';
import React,{ useCallback, useMemo, useState } from 'react';
import {
RefreshControl,
ScrollView,
StyleSheet,
TouchableOpacity,
View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Href, useFocusEffect, useRouter } from 'expo-router';
import {
AlertCircle,
Award,
BadgeCheck,
BarChart3,
Bell,
CalendarDays,
ChevronRight,
ClipboardCheck,
Clock,
FileCheck2,
FilePlus,FolderKanban,
Gauge,LockKeyhole,
ReceiptText,
ShieldAlert,
ShieldCheck,Tag,
UserCheck,
Wallet
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { AppHeader } from '@/components/navigation/app-header';
import { HomeHeaderActions } from '@/components/navigation/home-header-actions';
import {
HomeAssetHeroCard,
HomeAssetHeroMetric,
formatGreetingName,
} from '@/features/home/components/home-asset-hero-card';
import {
QuickFeaturesCategory,
QuickFeaturesGrid,
QuickFeatureItem,
} from '@/features/home/components/quick-features-grid';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { SMOOTH_SCROLL_PROPS } from '@/components/ui/smooth-refresh-header';
import {
financeApi,
useFinanceResource,
} from '@/features/finance/api/finance.api';
import { creditScoreApi } from '@/features/credit-score/api/credit-score.api';
import { formatLocaleDate, formatVnd } from '@/features/finance/utils/formatters';
import { getLoanProductNameTranslationKey } from '@/features/finance/utils/loan-product-translations';
import { useResponsive } from '@/hooks/use-responsive';
import { getCarouselCardWidth } from '@/theme/responsive';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';
import { styles } from '@/styles/home-screen.styles';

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
  const responsive = useResponsive();
  const { contentMaxWidth, horizontalPadding, isCompact } = responsive;
  const cardWidth = getCarouselCardWidth(responsive, { gap: spacing.cardGap, maxCardWidth: 380 });

  const [showBalance, setShowBalance] = useState(true);
  const [referenceTime, setReferenceTime] = useState(() => Date.now());
  const currentUser = useAuthStore((state) => state.currentUser);
  const displayName = formatGreetingName(currentUser?.fullName);

  // Fetch danh sách khoản vay của người vay
  const loansResource = useFinanceResource(
    useCallback(async () => {
      const loans = await financeApi.borrowerLoans({ page: 1, limit: 20 });
      const activeLoans = loans.items.filter((loan) =>
        ['ACTIVE', 'OVERDUE'].includes(loan.status),
      );
      const scheduleResults = await Promise.allSettled(
        activeLoans.map((loan) => financeApi.scheduleSummary(loan)),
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
    { autoLoad: false },
  );
  const borrowingCapacityResource = useFinanceResource(
    useCallback(() => financeApi.checkEligibility(), []),
    { autoLoad: false },
  );
  const notificationsResource = useFinanceResource(
    useCallback(() => financeApi.notifications(), []),
  );

  const isRefreshing =
    loansResource.loading ||
    productsResource.loading ||
    creditSummaryResource.loading ||
    borrowingCapacityResource.loading ||
    notificationsResource.loading;

  const handleRefresh = useCallback(() => {
    setReferenceTime(Date.now());
    loansResource.reload();
    productsResource.reload();
    creditSummaryResource.reload();
    borrowingCapacityResource.reload();
    notificationsResource.reload();
  }, [loansResource, productsResource, creditSummaryResource, borrowingCapacityResource, notificationsResource]);

  const creditSummary = creditSummaryResource.data;
  const reloadCreditSummary = creditSummaryResource.reload;
  const reloadBorrowingCapacity = borrowingCapacityResource.reload;
  const reloadNotifications = notificationsResource.reload;
  useFocusEffect(useCallback(() => {
    reloadCreditSummary();
    reloadBorrowingCapacity();
    reloadNotifications();
  }, [reloadCreditSummary, reloadBorrowingCapacity, reloadNotifications]));
  const missingCreditSteps = [
    creditSummary?.needsEkyc ? 'eKYC' : null,
    creditSummary?.needsFinancialProfile ? (locale === 'vi' ? 'hồ sơ tài chính' : 'your financial profile') : null,
  ].filter(Boolean).join(locale === 'vi' ? ' và ' : ' and ');
  const creditSetupMessage = missingCreditSteps
    ? locale === 'vi'
      ? `Vui lòng hoàn tất ${missingCreditSteps} để xem hạn mức vay.`
      : `Complete ${missingCreditSteps} to see your borrowing limit.`
    : null;

  // Hạn mức khả dụng
  const availableCreditLimit = useMemo(() => {
    return borrowingCapacityResource.data?.availableBorrowingLimit ?? 0;
  }, [borrowingCapacityResource.data]);

  // Tổng dư nợ hiện tại
  const totalDebt = useMemo(() => {
    const reportedExposure = borrowingCapacityResource.data?.outstandingExposure;
    if (reportedExposure !== undefined) return reportedExposure;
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
  }, [borrowingCapacityResource.data, loansResource.data]);

  const borrowerHeroMetrics = useMemo<HomeAssetHeroMetric[]>(() => [
    {
      key: 'debt',
      label: locale === 'vi' ? 'Tổng dư nợ' : 'Total debt',
      value: formatVnd(totalDebt, locale),
    },
    {
      key: 'totalLimit',
      label: locale === 'vi' ? 'Tổng hạn mức' : 'Total limit',
      value:
        creditSummary && !creditSetupMessage
          ? formatVnd(
              borrowingCapacityResource.data?.totalBorrowingLimit ??
                creditSummary.maxLoanAmount ??
                availableCreditLimit,
              locale,
            )
          : '--',
    },
    {
      key: 'creditScore',
      label: locale === 'vi' ? 'Điểm tín dụng' : 'Credit score',
      value:
        creditSummary && !creditSetupMessage
          ? `${creditSummary.score}`
          : '--',
    },
  ], [
    availableCreditLimit,
    borrowingCapacityResource.data?.totalBorrowingLimit,
    creditSetupMessage,
    creditSummary,
    locale,
    totalDebt,
  ]);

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
  const latestNotifications = useMemo(
    () => [...(notificationsResource.data ?? [])]
      .sort((left, right) => Date.parse(right.createdAt) - Date.parse(left.createdAt))
      .slice(0, 3),
    [notificationsResource.data],
  );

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

  const borrowerQuickFeatures: QuickFeatureItem[] = useMemo(
    () => [
      {
        id: 'apply_loan',
        label: 'Đăng ký\nkhoản vay',
        icon: FileCheck2,
        color: '#0D9488',
        bgColorLight: '#E6FFFA',
        bgColorDark: 'rgba(13, 148, 136, 0.20)',
        badgeIcon: Award,
        badgeColor: modernBankingColors.warning,
        onPress: () => handleQuickAction('APPLY_LOAN'),
      },
      {
        id: 'my_loans',
        label: 'Khoản vay\ncủa tôi',
        icon: FolderKanban,
        color: modernBankingColors.success,
        bgColorLight: modernBankingColors.successBackground,
        bgColorDark: 'rgba(16, 185, 129, 0.20)',
        badgeIcon: BarChart3,
        badgeColor: modernBankingColors.success,
        onPress: () => handleQuickAction('MY_LOANS'),
      },
      {
        id: 'repayment_schedule',
        label: 'Lịch\ntrả nợ',
        icon: ClipboardCheck,
        color: modernBankingColors.primary,
        bgColorLight: modernBankingColors.primaryLight,
        bgColorDark: 'rgba(59, 130, 246, 0.20)',
        badgeIcon: CalendarDays,
        badgeColor: '#6366F1',
        onPress: () => handleQuickAction('REPAYMENT_SCHEDULE'),
      },
      {
        id: 'payoff',
        label: 'Tất toán\nkhoản vay',
        icon: ShieldCheck,
        color: '#F97316',
        bgColorLight: '#FFF7ED',
        bgColorDark: 'rgba(249, 115, 22, 0.20)',
        onPress: () => handleQuickAction('PAYOFF'),
      },
      {
        id: 'wallet',
        label: 'Ví\ncủa tôi',
        icon: Wallet,
        color: '#0891B2',
        bgColorLight: '#ECFEFF',
        bgColorDark: 'rgba(6, 182, 212, 0.20)',
        badgeIcon: FilePlus,
        badgeColor: '#0891B2',
        onPress: () => handleQuickAction('WALLET'),
      },
      {
        id: 'transactions',
        label: 'Lịch sử\ngiao dịch',
        icon: ReceiptText,
        color: modernBankingColors.warning,
        bgColorLight: modernBankingColors.warningBackground,
        bgColorDark: 'rgba(245, 158, 11, 0.20)',
        onPress: () => handleQuickAction('TRANSACTIONS'),
      },
      {
        id: 'financial_profile',
        label: 'Hồ sơ\ntài chính',
        icon: UserCheck,
        color: '#6366F1',
        bgColorLight: '#EEF2FF',
        bgColorDark: 'rgba(99, 102, 241, 0.20)',
        badgeIcon: BadgeCheck,
        badgeColor: modernBankingColors.primary,
        onPress: () => handleQuickAction('FINANCIAL_PROFILE'),
      },
      {
        id: 'credit_score',
        label: 'Điểm\ntín dụng',
        icon: Gauge,
        color: modernBankingColors.success,
        bgColorLight: modernBankingColors.successBackground,
        bgColorDark: 'rgba(16, 185, 129, 0.20)',
        badgeIcon: ShieldAlert,
        badgeColor: modernBankingColors.success,
        onPress: () => handleQuickAction('CREDIT_SCORE'),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeLoans.length],
  );

  const borrowerCategories: QuickFeaturesCategory[] = useMemo(
    () => [
      {
        title: 'Vay vốn & Thanh toán',
        items: [
          {
            id: 'apply_loan',
            label: 'Đăng ký khoản vay',
            description: 'Khởi tạo hồ sơ vay vốn lãi suất ưu đãi',
            icon: FileCheck2,
            color: '#0D9488',
            bgColorLight: '#E6FFFA',
            bgColorDark: 'rgba(13, 148, 136, 0.20)',
            onPress: () => handleQuickAction('APPLY_LOAN'),
          },
          {
            id: 'my_loans',
            label: 'Khoản vay của tôi',
            description: 'Theo dõi tiến độ giải ngân & dư nợ hiện tại',
            icon: FolderKanban,
            color: modernBankingColors.success,
            bgColorLight: modernBankingColors.successBackground,
            bgColorDark: 'rgba(16, 185, 129, 0.20)',
            onPress: () => handleQuickAction('MY_LOANS'),
          },
          {
            id: 'repayment_schedule',
            label: 'Lịch trả nợ',
            description: 'Chi tiết các kỳ hạn thanh toán sắp tới',
            icon: ClipboardCheck,
            color: modernBankingColors.primary,
            bgColorLight: modernBankingColors.primaryLight,
            bgColorDark: 'rgba(59, 130, 246, 0.20)',
            onPress: () => handleQuickAction('REPAYMENT_SCHEDULE'),
          },
          {
            id: 'payoff',
            label: 'Tất toán khoản vay',
            description: 'Tất toán toàn bộ nợ gốc và phí trước hạn',
            icon: ShieldCheck,
            color: '#F97316',
            bgColorLight: '#FFF7ED',
            bgColorDark: 'rgba(249, 115, 22, 0.20)',
            onPress: () => handleQuickAction('PAYOFF'),
          },
        ],
      },
      {
        title: 'Tài chính & Ví điện tử',
        items: [
          {
            id: 'wallet',
            label: 'Ví của tôi',
            description: 'Quản lý số dư, nạp tiền và liên kết ngân hàng',
            icon: Wallet,
            color: '#0891B2',
            bgColorLight: '#ECFEFF',
            bgColorDark: 'rgba(6, 182, 212, 0.20)',
            onPress: () => handleQuickAction('WALLET'),
          },
          {
            id: 'transactions',
            label: 'Lịch sử giao dịch',
            description: 'Nhật ký biến động số dư và giao dịch ví',
            icon: ReceiptText,
            color: modernBankingColors.warning,
            bgColorLight: modernBankingColors.warningBackground,
            bgColorDark: 'rgba(245, 158, 11, 0.20)',
            onPress: () => handleQuickAction('TRANSACTIONS'),
          },
          {
            id: 'financial_profile',
            label: 'Hồ sơ tài chính',
            description: 'Thông tin thu nhập và năng lực chi trả',
            icon: UserCheck,
            color: '#6366F1',
            bgColorLight: '#EEF2FF',
            bgColorDark: 'rgba(99, 102, 241, 0.20)',
            onPress: () => handleQuickAction('FINANCIAL_PROFILE'),
          },
        ],
      },
      {
        title: 'Tiện ích & Bảo mật',
        items: [
          {
            id: 'credit_score',
            label: 'Điểm tín dụng',
            description: 'Xếp hạng uy tín tín dụng và hạn mức khả dụng',
            icon: Gauge,
            color: modernBankingColors.success,
            bgColorLight: modernBankingColors.successBackground,
            bgColorDark: 'rgba(16, 185, 129, 0.20)',
            onPress: () => handleQuickAction('CREDIT_SCORE'),
          },
          {
            id: 'notifications',
            label: 'Thông báo',
            description: 'Tin tức giải ngân, nhắc nợ và khuyến mại',
            icon: Bell,
            color: modernBankingColors.warning,
            bgColorLight: modernBankingColors.warningBackground,
            bgColorDark: 'rgba(245, 158, 11, 0.20)',
            onPress: () => router.push('/(app)/notifications' as Href),
          },
          {
            id: 'ekyc',
            label: 'Xác thực eKYC',
            description: 'Định danh CCCD và cập nhật sinh trắc học',
            icon: ShieldCheck,
            color: '#0D9488',
            bgColorLight: '#E6FFFA',
            bgColorDark: 'rgba(13, 148, 136, 0.20)',
            onPress: () => router.push('/(app)/ekyc' as Href),
          },
          {
            id: 'security',
            label: 'Cài đặt & Bảo mật',
            description: 'Quản lý mã PIN, Smart OTP và mật khẩu',
            icon: LockKeyhole,
            color: '#6366F1',
            bgColorLight: '#EEF2FF',
            bgColorDark: 'rgba(99, 102, 241, 0.20)',
            onPress: () => router.push('/(app)/settings/security' as Href),
          },
        ],
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [activeLoans.length],
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <AppHeader
        title={locale === 'en' ? 'Home & Overview' : 'Trang chủ & Tổng quan'}
        rightAction={(
          <HomeHeaderActions
            hasUnreadNotifications={
              (notificationsResource.data ?? []).some((notification) => !notification.readAt)
            }
          />
        )}
      />

      <ScrollView
        {...SMOOTH_SCROLL_PROPS}
        contentContainerStyle={[
          styles.scrollContent,
          { alignSelf: 'center', maxWidth: contentMaxWidth, width: '100%' },
        ]}
        refreshControl={
          <RefreshControl
            colors={[theme.primary]}
            onRefresh={handleRefresh}
            progressBackgroundColor={theme.surface}
            refreshing={isRefreshing}
            tintColor={theme.primary}
          />
        }
        showsVerticalScrollIndicator={false}
      >

        {/* 2. Hero Card: Hạn mức khả dụng & Tổng dư nợ */}
        <HomeAssetHeroCard
          actionLabel={locale === 'vi' ? 'Tín dụng' : 'Credit'}
          formattedTotalValue={formatVnd(availableCreditLimit, locale)}
          greeting={
            displayName
              ? locale === 'vi'
                ? `Xin chào, ${displayName}`
                : `Hello, ${displayName}`
              : locale === 'vi'
                ? 'Xin chào!'
                : 'Hello!'
          }
          hideBalance={!showBalance}
          holderName={displayName || undefined}
          horizontalMargin={horizontalPadding}
          isCompact={isCompact}
          metrics={borrowerHeroMetrics}
          noticeMessage={
            creditSetupMessage ??
            (!creditSummary
              ? locale === 'vi'
                ? 'Chưa tải được hạn mức vay.'
                : 'Borrowing limit unavailable.'
              : undefined)
          }
          noticeTitle={
            creditSetupMessage
              ? locale === 'vi'
                ? 'Chưa có hạn mức vay'
                : 'No borrowing limit yet'
              : undefined
          }
          onActionPress={() => router.push('/(app)/(tabs)/credit-score' as Href)}
          onToggleHideBalance={() => setShowBalance((visible) => !visible)}
          roleBadge={locale === 'vi' ? 'NGƯỜI VAY' : 'BORROWER'}
          totalValueLabel={locale === 'vi' ? 'Hạn mức khả dụng' : 'Available limit'}
        />

        {/* 3. Section: Tính năng thường dùng (Dạng Card 4x2) */}
        <QuickFeaturesGrid
          allCategories={borrowerCategories}
          items={borrowerQuickFeatures}
        />

        {/* 4. Section: Hiển thị có điều kiện (Không bọc khung card ngoài, scroll tràn viền) */}
        <View style={styles.sectionWrap}>
          {/* Trường hợp 1: Người vay đang có khoản vay -> Hiển thị "Khoản cần thanh toán sắp tới" */}
          {hasActiveLoans ? (
            <ScrollView
              contentContainerStyle={[styles.horizontalScrollList, { paddingHorizontal: horizontalPadding }]}
              decelerationRate="fast"
              horizontal
              showsHorizontalScrollIndicator={false}
              snapToInterval={cardWidth + spacing.cardGap}
            >
              {activeLoans.map((item) => (
                <View
                  key={item.id}
                  style={[
                    styles.opportunityCard,
                    {
                      backgroundColor: theme.surface,
                      borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border,
                      width: cardWidth,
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
                            ? (isDark ? 'rgba(239, 68, 68, 0.16)' : modernBankingColors.errorBackground)
                            : (isDark ? 'rgba(245, 158, 11, 0.16)' : modernBankingColors.warningBackground),
                          borderColor: item.isOverdue
                            ? (isDark ? 'rgba(239, 68, 68, 0.3)' : modernBankingColors.border)
                            : (isDark ? 'rgba(245, 158, 11, 0.3)' : modernBankingColors.border),
                        },
                      ]}
                    >
                      {item.isOverdue ? (
                        <AlertCircle color={modernBankingColors.error} size={11} strokeWidth={2.4} />
                      ) : (
                        <Clock color={isDark ? '#FBBF24' : modernBankingColors.warning} size={11} strokeWidth={2.4} />
                      )}
                      <AppText
                        style={[
                          styles.badgeText,
                          { color: item.isOverdue ? modernBankingColors.error : (isDark ? '#FBBF24' : modernBankingColors.warning) },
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
                        backgroundColor: theme.surfaceSecondary,
                        borderColor: isDark ? 'rgba(255, 255, 255, 0.06)' : modernBankingColors.border,
                      },
                    ]}
                  >
                    {/* Cột 1: Số tiền cần trả */}
                    <View style={styles.statColLeft}>
                      <AppText style={[styles.statMicroLabel, { color: theme.foreground }]}>
                        SỐ TIỀN CẦN TRẢ
                      </AppText>
                      <AppText
                        numberOfLines={1}
                        style={[
                          styles.statValue,
                          {
                            color: item.isOverdue ? modernBankingColors.error : (isDark ? '#FBBF24' : modernBankingColors.warning),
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
                        { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.disabled },
                      ]}
                    />

                    {/* Cột 2: Hạn thanh toán */}
                    <View style={styles.statColCenter}>
                      <AppText style={[styles.statMicroLabel, { color: theme.foreground }]}>
                        HẠN THANH TOÁN
                      </AppText>
                      <AppText
                        numberOfLines={1}
                        style={[
                          styles.statValue,
                          { color: item.isOverdue ? modernBankingColors.error : theme.foreground },
                        ]}
                      >
                        {item.dueDateFormatted}
                      </AppText>
                    </View>

                    <View
                      style={[
                        styles.statDivider,
                        { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.disabled },
                      ]}
                    />

                    {/* Cột 3: Kỳ thanh toán */}
                    <View style={styles.statColRight}>
                      <AppText style={[styles.statMicroLabel, { color: theme.foreground }]}>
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
                      { backgroundColor: item.isOverdue ? modernBankingColors.error : theme.primary },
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
              contentContainerStyle={[styles.horizontalScrollList, { paddingHorizontal: horizontalPadding }]}
              decelerationRate="fast"
              horizontal
              showsHorizontalScrollIndicator={false}
              snapToInterval={cardWidth + spacing.cardGap}
            >
              {recommendedPackages.map((item) => (
                <View
                  key={item.id}
                  style={[
                    styles.opportunityCard,
                    {
                      backgroundColor: theme.surface,
                      borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border,
                      width: cardWidth,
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
                        { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.16)' : modernBankingColors.successBackground },
                      ]}
                    >
                      <AppText style={[styles.badgeText, { color: theme.foreground }]}>
                        Lãi suất tốt
                      </AppText>
                    </View>
                  </View>

                  {/* 3 Cột chỉ số chính */}
                  <View
                    style={[
                      styles.statsBox,
                      {
                        backgroundColor: theme.surfaceSecondary,
                        borderColor: isDark ? 'rgba(255, 255, 255, 0.06)' : modernBankingColors.border,
                      },
                    ]}
                  >
                    <View style={styles.statColLeft}>
                      <AppText style={[styles.statMicroLabel, { color: theme.foreground }]}>
                        HẠN MỨC TỐI ĐA
                      </AppText>
                      <AppText numberOfLines={1} style={[styles.statValue, { color: theme.foreground }]}>
                        {item.limitText}
                      </AppText>
                    </View>

                    <View
                      style={[
                        styles.statDivider,
                        { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.disabled },
                      ]}
                    />

                    <View style={styles.statColCenter}>
                      <AppText style={[styles.statMicroLabel, { color: theme.foreground }]}>
                        LÃI SUẤT TỪ
                      </AppText>
                      <AppText numberOfLines={1} style={[styles.statValue, { color: theme.foreground }]}>
                        {item.interestText}
                      </AppText>
                    </View>

                    <View
                      style={[
                        styles.statDivider,
                        { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.disabled },
                      ]}
                    />

                    <View style={styles.statColRight}>
                      <AppText style={[styles.statMicroLabel, { color: theme.foreground }]}>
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

        {/* Section: Ba thông báo mới nhất từ API */}
        <View style={styles.sectionWrap}>
          <View
            style={{
              backgroundColor: theme.surface,
              borderColor: theme.border,
              borderRadius: cardLayout.radius,
              borderWidth: StyleSheet.hairlineWidth,
              marginHorizontal: horizontalPadding,
              paddingHorizontal: cardLayout.inset,
              paddingTop: 10,
            }}
          >
            <View style={[styles.sectionHeaderRow, { marginBottom: 8, paddingHorizontal: 0 }]}>
              <AppText style={[styles.sectionHeading, { color: theme.foreground }]}>Thông báo gần đây</AppText>
              <TouchableOpacity
                accessibilityRole="button"
                activeOpacity={0.7}
                onPress={() => router.push('/(app)/notifications' as Href)}
                style={styles.seeAllButton}
              >
                <AppText style={[styles.seeAllText, { color: theme.primary }]}>Xem tất cả</AppText>
              </TouchableOpacity>
            </View>
            <View style={{ backgroundColor: theme.border, height: StyleSheet.hairlineWidth }} />
            {latestNotifications.length > 0 ? latestNotifications.map((notification, index) => (
              <React.Fragment key={notification.id}>
                <TouchableOpacity
                  accessibilityRole="button"
                  activeOpacity={0.7}
                  onPress={() => router.push({
                    pathname: '/(app)/notifications/[id]',
                    params: { id: String(notification.id) },
                  } as Href)}
                  style={{ alignItems: 'center', flexDirection: 'row', gap: 10, paddingVertical: 12 }}
                >
                  <Bell color={notification.readAt ? theme.mutedForeground : theme.primary} size={18} strokeWidth={1.8} />
                  <View style={{ flex: 1 }}>
                    <AppText numberOfLines={1} style={{ color: theme.foreground, fontSize: 13, fontWeight: '600' }}>
                      {notification.title}
                    </AppText>
                    <AppText numberOfLines={2} style={{ color: theme.mutedForeground, fontSize: 12, marginTop: 2 }}>
                      {notification.body}
                    </AppText>
                  </View>
                  <ChevronRight color={theme.mutedForeground} size={16} />
                </TouchableOpacity>
                {index < latestNotifications.length - 1 ? (
                  <View style={{ backgroundColor: theme.border, height: StyleSheet.hairlineWidth, marginLeft: 28 }} />
                ) : null}
              </React.Fragment>
            )) : (
              <AppText style={{ color: theme.mutedForeground, fontSize: 13, paddingVertical: 14, textAlign: 'center' }}>
                {notificationsResource.loading
                  ? 'Đang tải thông báo...'
                  : notificationsResource.error
                    ? 'Chưa tải được thông báo.'
                    : 'Chưa có thông báo.'}
              </AppText>
            )}
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
