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
import { Href, useFocusEffect, useRouter } from 'expo-router';
import {
  ArrowLeftRight,
  CalendarDays,
  CircleDollarSign,
  Eye,
  EyeOff,
  List,
  ReceiptText,
  RefreshCw,
  ShieldCheck,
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
  ApiLoan,
  financeApi,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { formatVnd, fundingPercent } from '@/features/finance/utils/formatters';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';
import { styles } from '@/styles/home-screen.styles';

const CARD_BACKGROUND = require('@/assets/backgrounds/card_background.png');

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
  const currentUser = useAuthStore((state) => state.currentUser);

  const [showBalance, setShowBalance] = useState(true);

  // Fetch dữ liệu tài chính từ API
  const bankAccountsResource = useFinanceResource(
    useCallback(() => financeApi.bankAccounts(), []),
  );
  const summaryResource = useFinanceResource(
    useCallback(() => financeApi.investmentSummary(), []),
  );
  const marketplaceResource = useFinanceResource(
    useCallback(() => financeApi.marketplace(), []),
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
          accentColor: idx % 2 === 0 ? '#10B981' : '#F59E0B',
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

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* 1. Chuẩn AppHeader với LENDMATE và lời chào */}
      <AppHeader
        subtitle={
          currentUser?.fullName
            ? `Xin chào, ${currentUser.fullName}`
            : 'Xin chào, Nhà Đầu tư A'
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

        <View style={styles.heroCardShadow}>
          <LinearGradient
            colors={['#9b4206ff', '#c8640cff', '#f39c12']} // Gradient cam sang vàng cam ấm, tươi sáng
            start={{ x: 0, y: 0 }}
            end={{ x: 1, y: 1 }}
            style={styles.heroCard}
          >
            {/* Lớp họa tiết vân chìm phủ lên trên gradient */}
            <Image
              source={CARD_BACKGROUND}
              resizeMode="cover"
              style={styles.cardPattern}
            />

            <AppText style={styles.heroCardTitle}>Số dư khả dụng</AppText>

            <View style={styles.balanceRow}>
              <AppText numberOfLines={1} style={styles.balanceAmount}>
                {showBalance ? formatVnd(walletBalance, locale) : '•••••••• VNĐ'}
              </AppText>
              <TouchableOpacity
                activeOpacity={0.7}
                hitSlop={{ top: 12, bottom: 12, left: 12, right: 12 }}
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

            <AppText style={styles.interestNote}>
              Tổng tiền lãi đã nhận: {showBalance ? formatVnd(totalInterestEarned, locale) : '•••••••• VNĐ'}
            </AppText>
          </LinearGradient>
        </View>

        {/* 3. Grid 8 nút tiện ích nhanh (4 icon / hàng, nhỏ gọn trên nền) */}
        <View style={styles.featuresWrap}>
          {/* Hàng 1 */}
          <View style={styles.featureRow}>
            {/* 1. Đầu tư */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => handleAction('INVEST')}
              style={styles.featureItem}
            >
              <View
                style={[
                  styles.featureIconBox,
                  { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.18)' : '#FEF3C7' },
                ]}
              >
                <CircleDollarSign color={isDark ? '#FBBF24' : '#1F2937'} size={21} strokeWidth={2.2} />
              </View>
              <AppText numberOfLines={2} style={[styles.featureLabel, { color: theme.foreground }]}>
                {'Đầu tư'}
              </AppText>
            </TouchableOpacity>

            {/* 2. Danh sách đầu tư */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => handleAction('PORTFOLIO')}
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
                {'Danh sách\nđầu tư'}
              </AppText>
            </TouchableOpacity>

            {/* 3. Tự động đầu tư */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => handleAction('AUTO_INVEST')}
              style={styles.featureItem}
            >
              <View
                style={[
                  styles.featureIconBox,
                  { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.18)' : '#FEF3C7' },
                ]}
              >
                <RefreshCw color={isDark ? '#FBBF24' : '#1F2937'} size={21} strokeWidth={2.2} />
              </View>
              <AppText numberOfLines={2} style={[styles.featureLabel, { color: theme.foreground }]}>
                {'Tự động\nđầu tư'}
              </AppText>
            </TouchableOpacity>

            {/* 4. Tất toán sớm */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => handleAction('SETTLEMENTS')}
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
                {'Tất toán\nsớm'}
              </AppText>
            </TouchableOpacity>
          </View>

          {/* Hàng 2 */}
          <View style={[styles.featureRow, { marginTop: 14 }]}>
            {/* 5. Ví của tôi */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => handleAction('WALLET')}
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
              onPress={() => handleAction('TRANSACTIONS')}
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

            {/* 7. Chuyển nhượng */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => handleAction('EXITS')}
              style={styles.featureItem}
            >
              <View
                style={[
                  styles.featureIconBox,
                  { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.18)' : '#FEF3C7' },
                ]}
              >
                <ArrowLeftRight color={isDark ? '#FBBF24' : '#1F2937'} size={21} strokeWidth={2.2} />
              </View>
              <AppText numberOfLines={2} style={[styles.featureLabel, { color: theme.foreground }]}>
                {'Chuyển\nnhượng'}
              </AppText>
            </TouchableOpacity>

            {/* 8. Lịch thu nợ */}
            <TouchableOpacity
              activeOpacity={0.75}
              onPress={() => handleAction('REPAYMENT_SCHEDULE')}
              style={styles.featureItem}
            >
              <View
                style={[
                  styles.featureIconBox,
                  { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.18)' : '#FEF3C7' },
                ]}
              >
                <CalendarDays color={isDark ? '#FBBF24' : '#1F2937'} size={21} strokeWidth={2.2} />
              </View>
              <AppText numberOfLines={2} style={[styles.featureLabel, { color: theme.foreground }]}>
                {'Lịch\nthu nợ'}
              </AppText>
            </TouchableOpacity>
          </View>
        </View>

        {/* 4. Section: Cơ hội đầu tư nổi bật (Không bọc khung card ngoài, scroll tràn viền) */}
        <View style={styles.sectionWrap}>
          <View style={styles.sectionHeaderRow}>
            <AppText style={[styles.sectionHeading, { color: theme.foreground }]}>
              Cơ hội đầu tư nổi bật
            </AppText>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => router.push('/(app)/(tabs)/marketplace' as Href)}
              style={styles.seeAllButton}
            >
              <AppText style={[styles.seeAllText, { color: theme.primary }]}>
                Xem tất cả &gt;
              </AppText>
            </TouchableOpacity>
          </View>

          {highlightLoans.length > 0 ? (
            <ScrollView
              contentContainerStyle={styles.horizontalScrollList}
              horizontal
              showsHorizontalScrollIndicator={false}
            >
              {highlightLoans.map((item) => (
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
                  {/* Header: Mục đích khoản vay + Badge */}
                  <View style={styles.cardHeaderRow}>
                    <AppText numberOfLines={1} style={[styles.loanTitle, { color: theme.foreground }]}>
                      {item.purpose}
                    </AppText>
                    <View
                      style={[
                        styles.badgePill,
                        { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.16)' : '#ECFDF5' },
                      ]}
                    >
                      <AppText style={[styles.badgeText, { color: '#10B981' }]}>
                        Đang gọi vốn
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
                    <View style={styles.statCol}>
                      <AppText style={[styles.statMicroLabel, { color: theme.mutedForeground }]}>
                        TIỀN GỌI VỐN
                      </AppText>
                      <AppText numberOfLines={1} style={[styles.statValue, { color: theme.foreground }]}>
                        {formatVnd(item.amount, locale)}
                      </AppText>
                    </View>

                    <View
                      style={[
                        styles.statDivider,
                        { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#E5E7EB' },
                      ]}
                    />

                    <View style={styles.statCol}>
                      <AppText style={[styles.statMicroLabel, { color: theme.mutedForeground }]}>
                        LÃI SUẤT
                      </AppText>
                      <AppText numberOfLines={1} style={[styles.statValue, { color: '#10B981' }]}>
                        {item.annualRate}%/năm
                      </AppText>
                    </View>

                    <View
                      style={[
                        styles.statDivider,
                        { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#E5E7EB' },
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
                        { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.08)' : '#E5E7EB' },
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
