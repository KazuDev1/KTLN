import React, { useState, useMemo, useCallback } from 'react';
import {
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  ArrowRight,
  Moon,
  Sun,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { AppButton } from '@/components/ui/app-button';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import {
  financeApi,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';

const UNIT_AMOUNT = 500000; // 500.000 VNĐ / phần

export function InvestPreviewScreen() {
  const router = useRouter();
  const { loanId, quantity: quantityParam } = useLocalSearchParams<{
    loanId?: string;
    quantity?: string;
  }>();

  const theme = useTheme();
  const { isDark, setMode } = useAppTheme();

  const quantity = Math.max(1, Number(quantityParam) || 1);
  const investmentAmount = quantity * UNIT_AMOUNT;

  // Lấy dữ liệu khoản vay từ API
  const resource = useFinanceResource(useCallback(() => financeApi.marketplace(), []));
  const currentLoan = useMemo(() => {
    return resource.data?.find((item) => item.id === loanId) ?? null;
  }, [resource.data, loanId]);

  const totalLoanPrincipal = currentLoan ? Number(currentLoan.amount) : 10000000;
  const annualRate = currentLoan ? Number(currentLoan.annualInterestRate) : 15.0;
  const termMonths = currentLoan ? currentLoan.termMonths : 9;

  // Tỉ lệ góp vốn của nhà đầu tư
  const shareRatio = totalLoanPrincipal > 0 ? investmentAmount / totalLoanPrincipal : 1;
  const sharePercentage = (shareRatio * 100).toFixed(1);

  // Tính toán lịch trả nợ của người vay (Dư nợ giảm dần, Trả góp đều cố định hàng tháng)
  // Và suy ra phần gốc + lãi nhà đầu tư nhận được theo tỉ lệ góp vốn
  const { totalProfit, totalIncome, schedule } = useMemo(() => {
    const n = termMonths;
    const r = annualRate / 100 / 12; // Lãi suất tháng
    const L = totalLoanPrincipal;

    // Tính số tiền người vay trả cố định mỗi kỳ (PMT)
    let pmt = 0;
    if (r > 0) {
      const compound = Math.pow(1 + r, n);
      pmt = (L * r * compound) / (compound - 1);
    } else {
      pmt = L / n;
    }

    // 1. Lập bảng trả nợ đầy đủ của Người vay
    let remainingBalance = L;
    let totalBorrowerInterest = 0;
    const borrowerSchedule = [];

    for (let i = 1; i <= n; i++) {
      const isLast = i === n;
      // Tiền lãi kỳ này tính trên dư nợ còn lại
      const interest = remainingBalance * r;
      totalBorrowerInterest += interest;

      // Tiền gốc kỳ này
      let principal = isLast ? remainingBalance : pmt - interest;
      if (principal > remainingBalance) {
        principal = remainingBalance;
      }
      remainingBalance = Math.max(0, remainingBalance - principal);

      borrowerSchedule.push({
        period: i,
        principal,
        interest,
        total: principal + interest,
      });
    }

    // 2. Tính số tiền gốc và lãi Nhà đầu tư nhận được theo % góp vốn
    const totalInvestorProfit = Math.round(totalBorrowerInterest * shareRatio);
    let accInvestorPrincipal = 0;
    let accInvestorInterest = 0;
    const investorSchedule = [];

    for (let i = 1; i <= n; i++) {
      const isLast = i === n;
      const bItem = borrowerSchedule[i - 1];

      let investorPrincipal = 0;
      let investorInterest = 0;

      if (isLast) {
        // Đảm bảo không bị lệch do làm tròn số học
        investorPrincipal = Math.max(0, investmentAmount - accInvestorPrincipal);
        investorInterest = Math.max(0, totalInvestorProfit - accInvestorInterest);
      } else {
        investorPrincipal = Math.round(bItem.principal * shareRatio);
        investorInterest = Math.round(bItem.interest * shareRatio);

        accInvestorPrincipal += investorPrincipal;
        accInvestorInterest += investorInterest;
      }

      const investorTotal = investorPrincipal + investorInterest;

      investorSchedule.push({
        period: i,
        principal: investorPrincipal,
        interest: investorInterest,
        total: investorTotal,
        isLast,
      });
    }

    const income = investmentAmount + totalInvestorProfit;

    return { totalProfit: totalInvestorProfit, totalIncome: income, schedule: investorSchedule };
  }, [investmentAmount, totalLoanPrincipal, annualRate, termMonths, shareRatio]);

  const handleContinue = () => {
    router.push({
      pathname: '/investments/payment-source',
      params: {
        loanId: loanId || '',
        quantity: String(quantity),
      },
    });
  };

  return (
    <SafeAreaView edges={['top', 'bottom']} style={[styles.container, { backgroundColor: theme.background }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: theme.surface }]}>
        <View style={styles.headerTop}>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => router.back()}
            style={styles.backButton}
          >
            <ArrowLeft color={theme.foreground} size={22} />
          </TouchableOpacity>

          <AppText style={[styles.headerTitle, { color: theme.foreground }]}>
            Xem trước lợi nhuận
          </AppText>

          <View style={styles.headerRight}>
            <TouchableOpacity
              onPress={() => setMode(isDark ? 'light' : 'dark')}
              style={[styles.iconCircle, { backgroundColor: theme.input }]}
            >
              {isDark ? <Sun color={theme.primary} size={17} /> : <Moon color={theme.foreground} size={17} />}
            </TouchableOpacity>
            <AppText style={[styles.stepText, { color: theme.mutedForeground }]}>2/4</AppText>
          </View>
        </View>

        {/* Step Indicator Line (50% for step 2 of 4) */}
        <View style={[styles.stepTrack, { backgroundColor: theme.border }]}>
          <View style={[styles.stepFill, { backgroundColor: theme.primary, width: '50%' }]} />
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Top Card: Tổng thu nhập dự kiến */}
        <View style={[styles.summaryCard, { backgroundColor: isDark ? '#142E26' : '#193B32' }]}>
          <View style={styles.cardHeaderRow}>
            <AppText style={styles.summaryCardSub}>
              TỔNG THU NHẬP DỰ KIẾN
            </AppText>
            <View style={styles.shareBadge}>
              <AppText style={styles.shareBadgeText}>
                Tỉ lệ góp: {sharePercentage}%
              </AppText>
            </View>
          </View>

          <AppText style={styles.summaryCardAmount}>
            {formatVnd(totalIncome)}
          </AppText>

          <View style={styles.summaryCardColumns}>
            <View style={styles.summaryCardCol}>
              <AppText style={styles.summaryCardColLabel}>Vốn gốc</AppText>
              <AppText style={styles.summaryCardColValue}>
                {formatVnd(investmentAmount)}
              </AppText>
            </View>

            <View style={[styles.summaryCardCol, { alignItems: 'flex-end' }]}>
              <AppText style={styles.summaryCardColLabel}>Lợi nhuận</AppText>
              <AppText style={styles.summaryCardProfitValue}>
                +{formatVnd(totalProfit)}
              </AppText>
            </View>
          </View>
        </View>

        {/* Danh sách các kỳ thu nhập */}
        <View style={styles.scheduleHeader}>
          <AppText style={[styles.scheduleTitle, { color: theme.foreground }]}>
            Chi tiết các kỳ thu nhập
          </AppText>
          <AppText style={[styles.scheduleCount, { color: theme.mutedForeground }]}>
            {termMonths} kỳ
          </AppText>
        </View>

        <View style={styles.scheduleList}>
          {schedule.map((item) => (
            <View
              key={item.period}
              style={[
                styles.scheduleItem,
                { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              {/* Cột trái: Số kỳ + Chi tiết Tiền Gốc */}
              <View style={styles.periodLeft}>
                <View style={[styles.periodBadge, { backgroundColor: theme.input }]}>
                  <AppText style={[styles.periodBadgeText, { color: theme.foreground }]}>
                    {item.period}
                  </AppText>
                </View>
                <View>
                  <AppText style={[styles.periodTitle, { color: theme.foreground }]}>
                    Kỳ thứ {item.period}
                  </AppText>
                  <AppText style={[styles.periodSub, { color: theme.mutedForeground }]}>
                    Gốc: {formatVnd(item.principal)}
                  </AppText>
                </View>
              </View>

              {/* Cột phải: Tổng kỳ + Tiền lãi */}
              <View style={styles.periodRight}>
                <AppText style={[styles.periodTotalText, { color: theme.foreground }]}>
                  {formatVnd(item.total)}
                </AppText>
                <AppText style={styles.periodInterestText}>
                  Lãi: +{formatVnd(item.interest)}
                </AppText>
              </View>
            </View>
          ))}
        </View>
      </ScrollView>

      {/* Footer: Nút Tiếp tục */}
      <View style={[styles.footer, { backgroundColor: theme.surface, borderTopColor: theme.border }]}>
        <AppButton
          onPress={handleContinue}
          style={styles.continueButton}
        >
          <View style={styles.buttonContent}>
            <AppText style={styles.continueButtonText}>Tiếp tục</AppText>
            <ArrowRight color="#FFFFFF" size={18} />
          </View>
        </AppButton>
      </View>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingTop: 8,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingBottom: 12,
  },
  backButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  headerRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconCircle: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepText: {
    fontSize: 13,
    fontWeight: '600',
  },
  stepTrack: {
    height: 2.5,
    width: '100%',
  },
  stepFill: {
    height: '100%',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 32,
  },

  /* Top Card */
  summaryCard: {
    borderRadius: 22,
    padding: 20,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.1,
    shadowRadius: 10,
    elevation: 4,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  shareBadge: {
    paddingHorizontal: 10,
    paddingVertical: 3,
    borderRadius: 8,
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
  },
  shareBadgeText: {
    color: '#A7F3D0',
    fontSize: 11,
    fontWeight: '800',
  },
  summaryCardSub: {
    fontSize: 11,
    fontWeight: '700',
    letterSpacing: 0.8,
    color: 'rgba(255, 255, 255, 0.75)',
  },
  summaryCardAmount: {
    fontSize: 30,
    fontWeight: '900',
    color: '#FFFFFF',
    marginTop: 10,
    letterSpacing: -0.5,
  },
  summaryCardColumns: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 22,
    paddingTop: 16,
    borderTopWidth: 1,
    borderTopColor: 'rgba(255, 255, 255, 0.15)',
  },
  summaryCardCol: {
    gap: 4,
  },
  summaryCardColLabel: {
    fontSize: 12,
    color: 'rgba(255, 255, 255, 0.75)',
    fontWeight: '500',
  },
  summaryCardColValue: {
    fontSize: 16,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  summaryCardProfitValue: {
    fontSize: 16,
    fontWeight: '800',
    color: '#34D399',
  },

  /* Schedule */
  scheduleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 26,
    marginBottom: 14,
  },
  scheduleTitle: {
    fontSize: 16,
    fontWeight: '800',
  },
  scheduleCount: {
    fontSize: 13,
    fontWeight: '600',
  },
  scheduleList: {
    gap: 10,
  },
  scheduleItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 14,
    borderRadius: 18,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 4,
    elevation: 1,
  },
  periodLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  periodBadge: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodBadgeText: {
    fontSize: 15,
    fontWeight: '800',
  },
  periodTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  periodSub: {
    fontSize: 11.5,
    marginTop: 2,
  },
  periodRight: {
    alignItems: 'flex-end',
    gap: 3,
  },
  periodTotalText: {
    fontSize: 15,
    fontWeight: '800',
  },
  periodInterestText: {
    fontSize: 11.5,
    fontWeight: '700',
    color: '#10B981',
  },

  /* Footer */
  footer: {
    padding: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  continueButton: {
    borderRadius: 16,
    minHeight: 52,
    alignItems: 'center',
    justifyContent: 'center',
  },
  buttonContent: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  continueButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },

  /* Modal */
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    paddingBottom: 36,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  modalSubtitle: {
    fontSize: 13,
    marginTop: 4,
    marginBottom: 16,
    lineHeight: 18,
  },
  modalButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 18,
  },
  modalCancelBtn: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
