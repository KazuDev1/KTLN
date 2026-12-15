import { modernBankingColors, spacing } from '@/theme/tokens';
import { useCallback, useMemo, useState } from 'react';
import {
RefreshControl,
ScrollView,
TouchableOpacity,
View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Href, useFocusEffect, useRouter } from 'expo-router';
import {
ArrowLeftRight,
Award,
BarChart3,
Bell,
CalendarDays,
CircleDollarSign,
Eye,
EyeOff,
FilePlus,
FolderKanban,
LockKeyhole,
ReceiptText,
RefreshCw,ShieldCheck,
Wallet
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { AppHeader } from '@/components/navigation/app-header';
import { HomeHeaderActions } from '@/components/navigation/home-header-actions';
import {
QuickFeaturesCategory,
QuickFeaturesGrid,
QuickFeatureItem,
} from '@/features/home/components/quick-features-grid';
import { SMOOTH_SCROLL_PROPS } from '@/components/ui/smooth-refresh-header';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import {
ApiLoan,
financeApi,
useFinanceResource,
} from '@/features/finance/api/finance.api';
import { formatVnd, fundingPercent } from '@/features/finance/utils/formatters';
import { useResponsive } from '@/hooks/use-responsive';
import { getCarouselCardWidth } from '@/theme/responsive';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';
import { styles } from '@/styles/home-screen.styles';

interface HighlightLoanItem {
  id: string;
  purpose: string;
  annualRate: number;
  termMonths: number;
  amount: number;
  percent: number;
  accentColor?: string;
}

export function InvestorDashboardScreen() {
  const router = useRouter();
  const { locale } = useI18n();
  const { theme, mode } = useAppTheme();
  const isDark = mode === 'dark';
  const responsive = useResponsive();
  const { contentMaxWidth, horizontalPadding, isCompact } = responsive;
  const cardWidth = getCarouselCardWidth(responsive, { gap: spacing.cardGap, maxCardWidth: 380 });
  const currentUser = useAuthStore((state) => state.currentUser);

  const [showBalance, setShowBalance] = useState(true);

  // Fetch dữ liệu tài chính từ API
  const bankAccountsResource = useFinanceResource(
    useCallback(() => financeApi.bankAccounts(), []),
    { autoLoad: false },
  );
  const summaryResource = useFinanceResource(
    useCallback(() => financeApi.investmentSummary(), []),
  );
  const marketplaceResource = useFinanceResource(
    useCallback(() => financeApi.marketplace(), []),
  );
  const notificationsResource = useFinanceResource(
    useCallback(() => financeApi.notifications(), []),
  );
  const reloadBankAccounts = bankAccountsResource.reload;

  // Tab screens remain mounted while navigating. Reload the linked Fineract
  // savings account whenever this screen becomes active so the displayed
  // balance is the account's current available balance, not stale UI state.
  useFocusEffect(
    useCallback(() => {
      reloadBankAccounts();
    }, [reloadBankAccounts]),
  );

  const isRefreshing =
    bankAccountsResource.loading ||
    summaryResource.loading ||
    marketplaceResource.loading;

  const handleRefresh = useCallback(() => {
    bankAccountsResource.reload();
    summaryResource.reload();
    marketplaceResource.reload();
  }, [bankAccountsResource, summaryResource, marketplaceResource]);

  // Số dư khả dụng
  const walletBalance = useMemo(() => {
    const accounts = bankAccountsResource.data?.accounts;
    if (accounts && accounts.length > 0) {
      const defaultAcc = accounts.find((a) => a.isDefault) ?? accounts[0];
      return typeof defaultAcc.availableBalance === 'number'
        ? defaultAcc.availableBalance
        : 0;
    }
    return 0;
  }, [bankAccountsResource.data]);

  // Tổng tiền lãi đã nhận
  const totalInterestEarned = useMemo(() => {
    return summaryResource.data?.interestEarned ?? 0;
  }, [summaryResource.data]);

  // Cơ hội đầu tư nổi bật
  const highlightLoans: HighlightLoanItem[] = useMemo(() => {
    const apiItems = marketplaceResource.data;
    if (Array.isArray(apiItems) && apiItems.length > 0) {
      return apiItems.slice(0, 5).map((loan: ApiLoan, idx: number) => {
        const amt = Number(loan.amount) || 0;
        const funded = Number(loan.fundedAmount || 0);
        const percent = fundingPercent(funded, amt);
        return {
          id: loan.id,
          purpose: loan.purpose?.trim() || loan.loanProductName || 'Khoản vay P2P',
          annualRate: Number(loan.annualInterestRate) || 0,
          termMonths: loan.termMonths || 0,
          amount: amt,
          percent: percent || 0,
          accentColor: idx % 2 === 0 ? modernBankingColors.success : modernBankingColors.warning,
        };
      });
    }

    return [];
  }, [marketplaceResource.data]);

  const handleAction = (type: string) => {
    switch (type) {
      case 'INVEST':
      case 'MARKETPLACE':
        router.push('/(app)/(tabs)/marketplace' as Href);
        break;
      case 'PORTFOLIO':
        router.push('/(app)/(tabs)/orders' as Href);
        break;
      case 'AUTO_INVEST':
        router.push('/(app)/investments/auto-invest' as Href);
        break;
      case 'SETTLEMENTS':
        router.push('/(app)/investor-settlements' as Href);
        break;
      case 'WALLET':
        router.push('/(app)/wallet' as Href);
        break;
      case 'TRANSACTIONS':
        router.push('/(app)/(tabs)/transactions' as Href);
        break;
      case 'EXITS':
        router.push('/(app)/investor-exits' as Href);
        break;
      case 'REPAYMENT_SCHEDULE':
        router.push('/(app)/(tabs)/orders' as Href);
        break;
      default:
        break;
    }
  };

  const handleInvestNow = (loanId: string) => {
    router.push({
      pathname: '/(app)/investments/invest',
      params: { loanId },
    } as Href);
  };

  const investorQuickFeatures: QuickFeatureItem[] = useMemo(
    () => [
      {
        id: 'invest',
        label: 'Thị trường\nđầu tư',
        icon: CircleDollarSign,
        color: '#0D9488',
        bgColorLight: '#E6FFFA',
        bgColorDark: 'rgba(13, 148, 136, 0.20)',
        badgeIcon: Award,
        badgeColor: modernBankingColors.warning,
        onPress: () => handleAction('INVEST'),
      },
      {
        id: 'portfolio',
        label: 'Danh mục\nđầu tư',
        icon: FolderKanban,
        color: modernBankingColors.success,
        bgColorLight: modernBankingColors.successBackground,
        bgColorDark: 'rgba(16, 185, 129, 0.20)',
        badgeIcon: BarChart3,
        badgeColor: modernBankingColors.success,
        onPress: () => handleAction('PORTFOLIO'),
      },
      {
        id: 'auto_invest',
        label: 'Tự động\nđầu tư',
        icon: RefreshCw,
        color: modernBankingColors.primary,
        bgColorLight: modernBankingColors.primaryLight,
        bgColorDark: 'rgba(59, 130, 246, 0.20)',
        onPress: () => handleAction('AUTO_INVEST'),
      },
      {
        id: 'settlements',
        label: 'Tất toán\nsớm',
        icon: ShieldCheck,
        color: '#F97316',
        bgColorLight: '#FFF7ED',
        bgColorDark: 'rgba(249, 115, 22, 0.20)',
        onPress: () => handleAction('SETTLEMENTS'),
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
        onPress: () => handleAction('WALLET'),
      },
      {
        id: 'transactions',
        label: 'Lịch sử\ngiao dịch',
        icon: ReceiptText,
        color: modernBankingColors.warning,
        bgColorLight: modernBankingColors.warningBackground,
        bgColorDark: 'rgba(245, 158, 11, 0.20)',
        onPress: () => handleAction('TRANSACTIONS'),
      },
      {
        id: 'exits',
        label: 'Chuyển\nnhượng',
        icon: ArrowLeftRight,
        color: '#6366F1',
        bgColorLight: '#EEF2FF',
        bgColorDark: 'rgba(99, 102, 241, 0.20)',
        onPress: () => handleAction('EXITS'),
      },
      {
        id: 'repayment_schedule',
        label: 'Lịch\nthu nợ',
        icon: CalendarDays,
        color: modernBankingColors.success,
        bgColorLight: modernBankingColors.successBackground,
        bgColorDark: 'rgba(16, 185, 129, 0.20)',
        onPress: () => handleAction('REPAYMENT_SCHEDULE'),
      },
    ],
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [],
  );

  const investorCategories: QuickFeaturesCategory[] = useMemo(
    () => [
      {
        title: 'Đầu tư P2P & Thị trường',
        items: [
          {
            id: 'invest',
            label: 'Thị trường đầu tư',
            description: 'Tìm kiếm khoản vay hấp dẫn với biên độ lợi nhuận cao',
            icon: CircleDollarSign,
            color: '#0D9488',
            bgColorLight: '#E6FFFA',
            bgColorDark: 'rgba(13, 148, 136, 0.20)',
            onPress: () => handleAction('INVEST'),
          },
          {
            id: 'portfolio',
            label: 'Danh mục đầu tư',
            description: 'Theo dõi tài sản, số tiền đã giải ngân và lợi nhuận',
            icon: FolderKanban,
            color: modernBankingColors.success,
            bgColorLight: modernBankingColors.successBackground,
            bgColorDark: 'rgba(16, 185, 129, 0.20)',
            onPress: () => handleAction('PORTFOLIO'),
          },
          {
            id: 'auto_invest',
            label: 'Tự động đầu tư',
            description: 'Tự động bắt cặp khoản vay theo quy tắc cá nhân hóa',
            icon: RefreshCw,
            color: modernBankingColors.primary,
            bgColorLight: modernBankingColors.primaryLight,
            bgColorDark: 'rgba(59, 130, 246, 0.20)',
            onPress: () => handleAction('AUTO_INVEST'),
          },
          {
            id: 'settlements',
            label: 'Tất toán sớm',
            description: 'Quản lý các đề nghị thu hồi vốn trước hạn',
            icon: ShieldCheck,
            color: '#F97316',
            bgColorLight: '#FFF7ED',
            bgColorDark: 'rgba(249, 115, 22, 0.20)',
            onPress: () => handleAction('SETTLEMENTS'),
          },
          {
            id: 'exits',
            label: 'Chuyển nhượng khoản vay',
            description: 'Thị trường thứ cấp chuyển nhượng hợp đồng đầu tư',
            icon: ArrowLeftRight,
            color: '#6366F1',
            bgColorLight: '#EEF2FF',
            bgColorDark: 'rgba(99, 102, 241, 0.20)',
            onPress: () => handleAction('EXITS'),
          },
        ],
      },
      {
        title: 'Tài chính & Ví đầu tư',
        items: [
          {
            id: 'wallet',
            label: 'Ví của tôi',
            description: 'Quản lý số dư, nạp vốn và rút tiền về tài khoản ngân hàng',
            icon: Wallet,
            color: '#0891B2',
            bgColorLight: '#ECFEFF',
            bgColorDark: 'rgba(6, 182, 212, 0.20)',
            onPress: () => handleAction('WALLET'),
          },
          {
            id: 'transactions',
            label: 'Lịch sử giao dịch',
            description: 'Lịch sử nạp, rút, nhận lãi và giải ngân chi tiết',
            icon: ReceiptText,
            color: modernBankingColors.warning,
            bgColorLight: modernBankingColors.warningBackground,
            bgColorDark: 'rgba(245, 158, 11, 0.20)',
            onPress: () => handleAction('TRANSACTIONS'),
          },
          {
            id: 'repayment_schedule',
            label: 'Lịch thu nợ',
            description: 'Chi tiết dòng tiền gốc và lãi định kỳ dự kiến',
            icon: CalendarDays,
            color: modernBankingColors.success,
            bgColorLight: modernBankingColors.successBackground,
            bgColorDark: 'rgba(16, 185, 129, 0.20)',
            onPress: () => handleAction('REPAYMENT_SCHEDULE'),
          },
        ],
      },
      {
        title: 'Tiện ích & Bảo mật',
        items: [
          {
            id: 'notifications',
            label: 'Thông báo',
            description: 'Tin tức cơ hội đầu tư và thông báo hoàn vốn',
            icon: Bell,
            color: modernBankingColors.warning,
            bgColorLight: modernBankingColors.warningBackground,
            bgColorDark: 'rgba(245, 158, 11, 0.20)',
            onPress: () => router.push('/(app)/notifications' as Href),
          },
          {
            id: 'ekyc',
            label: 'Xác thực eKYC',
            description: 'Nâng hạn mức đầu tư và xác minh pháp lý tài khoản',
            icon: ShieldCheck,
            color: '#0D9488',
            bgColorLight: '#E6FFFA',
            bgColorDark: 'rgba(13, 148, 136, 0.20)',
            onPress: () => router.push('/(app)/ekyc' as Href),
          },
          {
            id: 'security',
            label: 'Cài đặt & Bảo mật',
            description: 'Quản lý mã PIN, Smart OTP và mật khẩu giao dịch',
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
    [],
  );

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* 1. Chuẩn AppHeader với PERA và lời chào */}
      <AppHeader
        subtitle={
          currentUser?.fullName
            ? `Xin chào, ${currentUser.fullName}`
            : 'Xin chào, Nhà Đầu tư A'
        }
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

        <View style={[styles.heroCardShadow, { marginHorizontal: horizontalPadding }]}>
          <View style={[styles.heroCard, { backgroundColor: theme.surface, borderColor: theme.border, borderWidth: 1 }]}>
            <AppText style={[styles.heroCardTitle, { color: theme.foreground }]}>Số dư khả dụng</AppText>

            <View style={styles.balanceRow}>
              <AppText
                adjustsFontSizeToFit
                minimumFontScale={0.75}
                numberOfLines={1}
                style={[styles.balanceAmount, { color: theme.foreground }, isCompact && { fontSize: 23 }]}
              >
                {showBalance ? formatVnd(walletBalance, locale) : '•••••••• VNĐ'}
              </AppText>
              <TouchableOpacity
                activeOpacity={0.7}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
                onPress={() => setShowBalance(!showBalance)}
                style={styles.eyeButton}
              >
                {showBalance ? (
                  <Eye color={theme.primary} size={24} strokeWidth={2.2} />
                ) : (
                  <EyeOff color={theme.primary} size={24} strokeWidth={2.2} />
                )}
              </TouchableOpacity>
            </View>

            <AppText style={[styles.interestNote, { color: theme.mutedForeground }]}>
              Tổng tiền lãi đã nhận: {showBalance ? formatVnd(totalInterestEarned, locale) : '•••••••• VNĐ'}
            </AppText>
          </View>
        </View>

        {/* 3. Section: Tính năng thường dùng (Dạng Card 4x2) */}
        <QuickFeaturesGrid
          allCategories={investorCategories}
          items={investorQuickFeatures}
        />

        {/* 4. Section: Cơ hội đầu tư nổi bật (Không bọc khung card ngoài, scroll tràn viền) */}
        <View style={styles.sectionWrap}>
          <View style={[styles.sectionHeaderRow, { paddingHorizontal: horizontalPadding }]}>
            <AppText style={[styles.sectionHeading, { color: theme.foreground }]}>
              Cơ hội đầu tư nổi bật
            </AppText>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => router.push('/(app)/(tabs)/marketplace' as Href)}
              style={styles.seeAllButton}
            >
              <AppText style={[styles.seeAllText, { color: theme.primary }]}>
                Xem tất cả
              </AppText>
            </TouchableOpacity>
          </View>

          {highlightLoans.length > 0 ? (
            <ScrollView
              contentContainerStyle={[styles.horizontalScrollList, { paddingHorizontal: horizontalPadding }]}
              decelerationRate="fast"
              horizontal
              showsHorizontalScrollIndicator={false}
              snapToInterval={cardWidth + spacing.cardGap}
            >
              {highlightLoans.map((item) => (
                <View
                  key={item.id}
                  style={[
                    styles.opportunityCard,
                    {
                      backgroundColor: isDark ? 'rgba(255, 255, 255, 0.04)' : modernBankingColors.surface,
                      borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border,
                      width: cardWidth,
                    },
                  ]}
                >
                  {/* Header: Mục đích khoản vay + Badge */}
                  <View style={styles.cardHeaderRow}>
                    <AppText numberOfLines={1} style={[styles.loanTitle, { color: theme.foreground }]}>
                      {item.purpose}
                    </AppText>
                    <View
                      style={[
                        styles.badgePill,
                        { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.16)' : modernBankingColors.successBackground },
                      ]}
                    >
                      <AppText style={[styles.badgeText, { color: modernBankingColors.success }]}>
                        Đang gọi vốn
                      </AppText>
                    </View>
                  </View>

                  {/* 3 Cột chỉ số chính */}
                  <View
                    style={[
                      styles.statsBox,
                      {
                        backgroundColor: isDark ? 'rgba(255, 255, 255, 0.03)' : modernBankingColors.surfaceSecondary,
                        borderColor: isDark ? 'rgba(255, 255, 255, 0.06)' : modernBankingColors.border,
                      },
                    ]}
                  >
                    <View style={styles.statCol}>
                      <AppText style={[styles.statMicroLabel, { color: theme.mutedForeground }]}>
                        TIỀN GỌI VỐN
                      </AppText>
                      <AppText adjustsFontSizeToFit minimumFontScale={0.82} numberOfLines={1} style={[styles.statValue, { color: theme.foreground }]}>
                        {formatVnd(item.amount, locale)}
                      </AppText>
                    </View>

                    <View
                      style={[
                        styles.statDivider,
                        { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.disabled },
                      ]}
                    />

                    <View style={styles.statCol}>
                      <AppText style={[styles.statMicroLabel, { color: theme.mutedForeground }]}>
                        LÃI SUẤT
                      </AppText>
                      <AppText numberOfLines={1} style={[styles.statValue, { color: modernBankingColors.success }]}>
                        {item.annualRate}%/năm
                      </AppText>
                    </View>

                    <View
                      style={[
                        styles.statDivider,
                        { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.disabled },
                      ]}
                    />

                    <View style={styles.statCol}>
                      <AppText style={[styles.statMicroLabel, { color: theme.mutedForeground }]}>
                        KỲ HẠN
                      </AppText>
                      <AppText numberOfLines={1} style={[styles.statValue, { color: theme.foreground }]}>
                        {item.termMonths} tháng
                      </AppText>
                    </View>
                  </View>

                  {/* Tiến độ huy động vốn */}
                  <View style={styles.progressSection}>
                    <View style={styles.progressRow}>
                      <AppText style={[styles.progressLabel, { color: theme.mutedForeground }]}>
                        Tiến độ huy động
                      </AppText>
                      <AppText style={[styles.progressPercent, { color: theme.primary }]}>
                        {item.percent}%
                      </AppText>
                    </View>
                    <View
                      style={[
                        styles.progressBarTrack,
                        { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : modernBankingColors.disabled },
                      ]}
                    >
                      <View
                        style={[
                          styles.progressBarFill,
                          {
                            width: `${Math.min(100, Math.max(3, item.percent))}%`,
                            backgroundColor: item.accentColor || theme.primary,
                          },
                        ]}
                      />
                    </View>
                  </View>

                  <TouchableOpacity
                    activeOpacity={0.85}
                    onPress={() => handleInvestNow(item.id)}
                    style={[styles.investButton, { backgroundColor: theme.primary }]}
                  >
                    <AppText numberOfLines={1} style={styles.investButtonText}>
                      ĐẦU TƯ NGAY
                    </AppText>
                  </TouchableOpacity>
                </View>
              ))}
            </ScrollView>
          ) : (
            <View style={{ paddingVertical: 18, alignItems: 'center' }}>
              <AppText style={{ color: theme.mutedForeground, fontSize: 13 }}>
                Hiện chưa có cơ hội đầu tư nổi bật.
              </AppText>
            </View>
          )}
        </View>
      </ScrollView>
    </View>
  );
}
