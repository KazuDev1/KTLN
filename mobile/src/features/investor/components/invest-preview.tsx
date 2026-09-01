import React, { useState, useMemo, useCallback } from 'react';
import {
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { AppText } from '@/components/ui/app-text';
import { AppButton } from '@/components/ui/app-button';
import { useTheme } from '@/hooks/use-theme';
import { GradientHeader } from '@/features/finance/components/account-screens';
import {
  financeApi,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';

const UNIT_AMOUNT = 100000; // 100.000 VNĐ / phần

export function InvestPreviewScreen() {
  const router = useRouter();
  const {
    loanId,
    quantity: quantityParam,
    amount: amountParam,
  } = useLocalSearchParams<{
    loanId?: string;
    quantity?: string;
    amount?: string;
  }>();

  const theme = useTheme();

  const investmentAmount = amountParam
    ? Math.max(0, Number(amountParam))
    : Math.max(1, Number(quantityParam) || 1) * UNIT_AMOUNT;
  const quantity = Math.max(1, Math.round(investmentAmount / UNIT_AMOUNT));

  // Lấy dữ liệu khoản vay từ API
  const resource = useFinanceResource(useCallback(() => financeApi.marketplace(), []));
  const currentLoan = useMemo(() => {
    return resource.data?.find((item) => item.id === loanId) ?? null;
  }, [resource.data, loanId]);

  const totalLoanPrincipal = currentLoan ? Number(currentLoan.amount) : 10000000;
  const annualRate = currentLoan ? Number(currentLoan.annualInterestRate) : 15.0;
  const termMonths = currentLoan ? currentLoan.termMonths : 12;

  // Tỉ lệ góp vốn của nhà đầu tư
  const shareRatio = totalLoanPrincipal > 0 ? investmentAmount / totalLoanPrincipal : 1;
  const sharePercentage = (shareRatio * 100).toFixed(1);

  // Tính toán lịch trả nợ của người vay & phần nhận của nhà đầu tư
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
      const interest = remainingBalance * r;
      totalBorrowerInterest += interest;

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
      pathname: '/(app)/investments/payment-source',
      params: {
        loanId: loanId || '',
        quantity: String(quantity),
        amount: String(investmentAmount),
      },
    });
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />

      {/* Header Gradient đồng bộ hệ thống */}
      <GradientHeader
        onBack={() => router.back()}
        subtitle="Bước 2/4 · Lịch thu hồi vốn & lãi"
        title="Xem trước thu nhập"
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Top Card: Tổng thu nhập dự kiến */}
        <View style={[styles.summaryCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.cardHeaderRow}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
              TỔNG THU NHẬP DỰ KIẾN
            </AppText>
            <View style={[styles.shareBadge, { backgroundColor: `${theme.primary}12` }]}>
              <AppText style={[styles.shareBadgeText, { color: theme.primary }]}>
                {quantity} phần ({sharePercentage}%)
              </AppText>
            </View>
          </View>

          <AppText style={[styles.summaryCardAmount, { color: theme.foreground }]}>
            {formatVnd(totalIncome)}
          </AppText>

          <View style={[styles.summaryCardColumns, { borderTopColor: `${theme.border}50` }]}>
            <View style={styles.summaryCardCol}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>Vốn gốc</AppText>
              <AppText style={[styles.statValue, { color: theme.foreground }]}>
                {formatVnd(investmentAmount)}
              </AppText>
            </View>

            <View style={[styles.summaryCardCol, { alignItems: 'flex-end' }]}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>Lợi nhuận</AppText>
              <AppText style={[styles.statValue, { color: '#10B981' }]}>
                +{formatVnd(totalProfit)}
              </AppText>
            </View>
          </View>
        </View>

        {/* Tiêu đề danh sách các kỳ thu nhập */}
        <View style={styles.scheduleHeader}>
          <AppText style={[styles.scheduleTitle, { color: theme.foreground }]}>
            Chi tiết {termMonths} kỳ thu nhập
          </AppText>
          <AppText style={[styles.scheduleCount, { color: theme.mutedForeground }]}>
            Trả đều hàng tháng
          </AppText>
        </View>

        {/* Danh sách các kỳ thu nhập */}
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

        {/* Nút Tiếp tục ngay dưới danh sách */}
        <AppButton
          onPress={handleContinue}
          style={styles.continueButton}
        >
          <AppText style={styles.continueButtonText}>Tiếp tục bước 3</AppText>
        </AppButton>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    padding: 12,
    gap: 10,
    paddingBottom: 24,
  },

  /* Top Card */
  summaryCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
    elevation: 1,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  microLabel: {
    fontSize: 8.5,
    fontWeight: '600',
    letterSpacing: 0.2,
    marginBottom: 1,
  },
  shareBadge: {
    paddingHorizontal: 8,
    paddingVertical: 2.5,
    borderRadius: 6,
  },
  shareBadgeText: {
    fontSize: 10,
    fontWeight: '700',
  },
  summaryCardAmount: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
    marginTop: 6,
    marginBottom: 8,
  },
  summaryCardColumns: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  summaryCardCol: {
    flex: 1,
  },
  statValue: {
    fontSize: 12.5,
    fontWeight: '700',
  },

  /* Schedule List */
  scheduleHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 4,
    paddingHorizontal: 2,
  },
  scheduleTitle: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  scheduleCount: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  scheduleList: {
    gap: 6,
  },
  scheduleItem: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 10,
    borderRadius: 10,
    borderWidth: 1,
  },
  periodLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  periodBadge: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  periodBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  periodTitle: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  periodSub: {
    fontSize: 10,
    fontWeight: '500',
    marginTop: 1,
  },
  periodRight: {
    alignItems: 'flex-end',
  },
  periodTotalText: {
    fontSize: 12,
    fontWeight: '700',
  },
  periodInterestText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#10B981',
    marginTop: 1,
  },

  continueButton: {
    height: 46,
    borderRadius: 9,
    paddingHorizontal: 16,
    marginTop: 8,
    alignItems: 'center',
    justifyContent: 'center',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1.5 },
    shadowOpacity: 0.1,
    shadowRadius: 2.5,
    elevation: 2.5,
  },
  continueButtonText: {
    color: '#FFFFFF',
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
