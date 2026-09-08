import React, { useMemo, useCallback, useState } from 'react';
import {
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ChevronDown,
  ChevronUp,
  Layers,
} from 'lucide-react-native';
import { AppText } from '@/components/ui/app-text';
import { AppButton } from '@/components/ui/app-button';
import { useTheme } from '@/hooks/use-theme';
import { GradientHeader } from '@/features/finance/components/account-screens';
import {
  financeApi,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';
import { SMOOTH_SCROLL_PROPS } from '@/components/ui/smooth-refresh-header';

const UNIT_AMOUNT = 100000; // 100.000 VNĐ / phần

export function InvestPreviewScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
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

  // Trạng thái thu gọn / mở rộng danh sách kỳ thu nhập
  const [isExpanded, setIsExpanded] = useState(false);
  const [selectedYear, setSelectedYear] = useState<string>('all');

  const investmentAmount = amountParam
    ? Math.max(0, Number(amountParam))
    : quantityParam
      ? Math.max(0, Number(quantityParam)) * UNIT_AMOUNT
      : 0;
  const quantity = Math.max(0, Math.round(investmentAmount / UNIT_AMOUNT));

  // Lấy dữ liệu khoản vay từ API
  const resource = useFinanceResource(useCallback(() => financeApi.marketplace(), []));
  const currentLoan = useMemo(() => {
    return resource.data?.find((item) => item.id === loanId) ?? null;
  }, [resource.data, loanId]);

  const totalLoanPrincipal = currentLoan ? Number(currentLoan.amount) : 0;
  const annualRate = currentLoan ? Number(currentLoan.annualInterestRate) : 0;
  const termMonths = currentLoan?.termMonths ?? 0;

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
      pmt = n > 0 ? L / n : 0;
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
        investorPrincipal = Math.round((bItem?.principal ?? 0) * shareRatio);
        investorInterest = Math.round((bItem?.interest ?? 0) * shareRatio);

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

  // Thu về định kỳ hàng tháng (lấy kỳ đầu tiên làm mốc biểu thị)
  const monthlyPayout = schedule[0]?.total ?? 0;

  // Nếu số kỳ > 6 thì hỗ trợ cơ chế thu gọn thông minh
  const isCollapsible = schedule.length > 6;

  // Lọc theo năm khi khoản vay dài hạn (> 12 kỳ)
  const yearFilters = useMemo(() => {
    if (schedule.length <= 12) return [];
    const list = [{ id: 'all', label: `Tất cả (${schedule.length})` }];
    const totalYears = Math.ceil(schedule.length / 12);
    for (let y = 1; y <= totalYears; y++) {
      const startM = (y - 1) * 12 + 1;
      const endM = Math.min(y * 12, schedule.length);
      list.push({
        id: String(y),
        label: `Năm ${y} (Kỳ ${startM}-${endM})`,
      });
    }
    return list;
  }, [schedule.length]);

  // Các kỳ hiển thị
  const displayedItems = useMemo(() => {
    if (!isCollapsible || isExpanded) {
      if (selectedYear === 'all') return schedule;
      const yNum = Number(selectedYear);
      return schedule.filter((item) => Math.ceil(item.period / 12) === yNum);
    }
    // Trạng thái thu gọn: hiển thị 3 kỳ đầu tiên
    return schedule.slice(0, 3);
  }, [isCollapsible, isExpanded, selectedYear, schedule]);

  // Kỳ cuối cùng khi ở chế độ thu gọn
  const lastItem = useMemo(() => {
    if (!isCollapsible || isExpanded) return null;
    return schedule[schedule.length - 1] ?? null;
  }, [isCollapsible, isExpanded, schedule]);

  // Số lượng kỳ ở giữa được gộp lại
  const hiddenCount = Math.max(0, schedule.length - 4); // 3 kỳ đầu + 1 kỳ cuối = 4

  const handleContinue = () => {
    if (!currentLoan || investmentAmount <= 0) return;
    router.push({
      pathname: '/(app)/investments/payment-source',
      params: {
        loanId: loanId || '',
        quantity: String(quantity),
        amount: String(investmentAmount),
      },
    });
  };

  // Render 1 hàng trong bảng lịch thu nhập
  const renderScheduleRow = (item: (typeof schedule)[0], isLastInList: boolean) => {
    return (
      <View
        key={item.period}
        style={[
          styles.tableRow,
          !isLastInList && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: `${theme.border}80` },
          item.isLast && { backgroundColor: `${theme.primary}06` },
        ]}
      >
        {/* Cột trái: Số kỳ + Chi tiết Gốc */}
        <View style={styles.rowLeft}>
          <View
            style={[
              styles.periodBadge,
              {
                backgroundColor: item.isLast ? `${theme.primary}18` : theme.input,
                borderColor: item.isLast ? theme.primary : 'transparent',
                borderWidth: item.isLast ? 1 : 0,
              },
            ]}
          >
            <AppText
              style={[
                styles.periodBadgeText,
                { color: item.isLast ? theme.primary : theme.foreground },
              ]}
            >
              {item.period}
            </AppText>
          </View>

          <View>
            <View style={styles.periodTitleRow}>
              <AppText style={[styles.periodTitle, { color: theme.foreground }]}>
                Kỳ thứ {item.period}
              </AppText>
              {item.isLast ? (
                <View style={[styles.lastPeriodTag, { backgroundColor: '#10B98118' }]}>
                  <AppText style={[styles.lastPeriodTagText, { color: '#10B981' }]}>
                    Kỳ cuối · Tất toán
                  </AppText>
                </View>
              ) : null}
            </View>
            <AppText style={[styles.periodSub, { color: theme.mutedForeground }]}>
              Gốc: {formatVnd(item.principal)}
            </AppText>
          </View>
        </View>

        {/* Cột phải: Tổng thu kỳ + Tiền Lãi */}
        <View style={styles.rowRight}>
          <AppText style={[styles.periodTotalText, { color: theme.foreground }]}>
            {formatVnd(item.total)}
          </AppText>
          <AppText style={styles.periodInterestText}>
            Lãi: +{formatVnd(item.interest)}
          </AppText>
        </View>
      </View>
    );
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

      <ScrollView
        contentContainerStyle={[
          styles.scrollContent,
          { paddingBottom: Math.max(insets.bottom + 16, 28) },
        ]}
        style={styles.scrollView}
        {...SMOOTH_SCROLL_PROPS}
      >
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

          {/* 3 cột tóm tắt: Vốn gốc, Lợi nhuận, Thu về mỗi tháng */}
          <View style={[styles.summaryCardColumns, { borderTopColor: `${theme.border}50` }]}>
            <View style={styles.summaryCardCol}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>Vốn gốc</AppText>
              <AppText style={[styles.statValue, { color: theme.foreground }]}>
                {formatVnd(investmentAmount)}
              </AppText>
            </View>

            <View style={[styles.summaryCardCol, { alignItems: 'center' }]}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>Lợi nhuận</AppText>
              <AppText style={[styles.statValue, { color: '#10B981' }]}>
                +{formatVnd(totalProfit)}
              </AppText>
            </View>

            <View style={[styles.summaryCardCol, { alignItems: 'flex-end' }]}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>Định kỳ / tháng</AppText>
              <AppText style={[styles.statValue, { color: theme.primary }]}>
                ~{formatVnd(monthlyPayout)}
              </AppText>
            </View>
          </View>
        </View>

        {/* Tiêu đề danh sách các kỳ thu nhập + Nút thu gọn/mở rộng nhanh */}
        <View style={styles.scheduleHeader}>
          <View>
            <AppText style={[styles.scheduleTitle, { color: theme.foreground }]}>
              Chi tiết {termMonths} kỳ thu nhập
            </AppText>
            <AppText style={[styles.scheduleCount, { color: theme.mutedForeground }]}>
              Trả đều gốc & lãi hàng tháng
            </AppText>
          </View>

          {isCollapsible ? (
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => setIsExpanded(!isExpanded)}
              style={[styles.headerToggleBtn, { backgroundColor: `${theme.primary}12` }]}
            >
              <AppText style={[styles.headerToggleText, { color: theme.primary }]}>
                {isExpanded ? 'Thu gọn' : `Xem tất cả (${schedule.length})`}
              </AppText>
              {isExpanded ? (
                <ChevronUp color={theme.primary} size={13} />
              ) : (
                <ChevronDown color={theme.primary} size={13} />
              )}
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Bộ lọc theo Năm khi mở rộng danh sách dài hạn */}
        {isExpanded && yearFilters.length > 0 ? (
          <ScrollView
            contentContainerStyle={styles.yearTabsContainer}
            horizontal
            showsHorizontalScrollIndicator={false}
          >
            {yearFilters.map((tab) => {
              const active = selectedYear === tab.id;
              return (
                <TouchableOpacity
                  activeOpacity={0.75}
                  key={tab.id}
                  onPress={() => setSelectedYear(tab.id)}
                  style={[
                    styles.yearChip,
                    {
                      backgroundColor: active ? theme.primary : theme.surface,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <AppText
                    style={[
                      styles.yearChipText,
                      { color: active ? '#FFFFFF' : theme.mutedForeground, fontWeight: active ? '700' : '500' },
                    ]}
                  >
                    {tab.label}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
        ) : null}

        {/* Bảng danh sách kỳ thu nhập gọn gàng thống nhất trong một Card */}
        <View style={[styles.tableCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          {/* Header cột của bảng */}
          <View style={[styles.tableHeaderRow, { borderBottomColor: `${theme.border}60`, backgroundColor: `${theme.primary}04` }]}>
            <AppText style={[styles.tableHeaderLabel, { color: theme.mutedForeground }]}>
              KỲ / TIỀN GỐC
            </AppText>
            <AppText style={[styles.tableHeaderLabel, { color: theme.mutedForeground, textAlign: 'right' }]}>
              TỔNG NHẬN / TIỀN LÃI
            </AppText>
          </View>

          {/* Các kỳ đầu tiên */}
          {displayedItems.map((item, index) =>
            renderScheduleRow(
              item,
              !lastItem && index === displayedItems.length - 1 && !isExpanded,
            ),
          )}

          {/* Banner thu gọn thông minh cho các kỳ ở giữa */}
          {isCollapsible && !isExpanded ? (
            <>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setIsExpanded(true)}
                style={[
                  styles.collapsedIntervalCard,
                  {
                    backgroundColor: `${theme.primary}07`,
                    borderColor: `${theme.primary}25`,
                  },
                ]}
              >
                <View style={styles.collapsedIntervalLeft}>
                  <View style={[styles.collapsedIconBox, { backgroundColor: `${theme.primary}16` }]}>
                    <Layers color={theme.primary} size={15} />
                  </View>
                  <View style={{ flex: 1, paddingRight: 6 }}>
                    <AppText style={[styles.collapsedTitle, { color: theme.foreground }]}>
                      {hiddenCount} kỳ ở giữa (Kỳ 4 → Kỳ {schedule.length - 1})
                    </AppText>
                    <AppText style={[styles.collapsedSubtitle, { color: theme.mutedForeground }]}>
                      Nhận đều đặn ~{formatVnd(monthlyPayout)}/kỳ · Dư nợ giảm dần
                    </AppText>
                  </View>
                </View>

                <View style={[styles.expandPill, { backgroundColor: theme.primary }]}>
                  <AppText style={styles.expandPillText}>Xem hết</AppText>
                  <ChevronDown color="#FFFFFF" size={11} />
                </View>
              </TouchableOpacity>

              {/* Kỳ cuối cùng */}
              {lastItem ? renderScheduleRow(lastItem, true) : null}

              {/* Nút mở rộng toàn bộ ở đáy Card */}
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => setIsExpanded(true)}
                style={[styles.toggleExpandButton, { borderTopColor: `${theme.border}60` }]}
              >
                <AppText style={[styles.toggleExpandButtonText, { color: theme.primary }]}>
                  Xem toàn bộ {schedule.length} kỳ thu nhập
                </AppText>
                <ChevronDown color={theme.primary} size={13} />
              </TouchableOpacity>
            </>
          ) : null}

          {/* Nút thu gọn lại khi đang mở rộng */}
          {isCollapsible && isExpanded ? (
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => {
                setIsExpanded(false);
                setSelectedYear('all');
              }}
              style={[styles.toggleExpandButton, { borderTopColor: `${theme.border}60` }]}
            >
              <AppText style={[styles.toggleExpandButtonText, { color: theme.primary }]}>
                Thu gọn danh sách (chỉ xem tóm tắt)
              </AppText>
              <ChevronUp color={theme.primary} size={13} />
            </TouchableOpacity>
          ) : null}
        </View>

        {/* Nút Tiếp tục ngay dưới thẻ lịch thu hồi vốn */}
        <AppButton
          disabled={!currentLoan || investmentAmount <= 0}
          hitSlop={8}
          onPress={handleContinue}
          style={styles.continueButton}
          textStyle={styles.continueButtonText}
        >
          Tiếp tục bước 3
        </AppButton>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollView: {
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
    marginBottom: 2,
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

  /* Schedule Header */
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
  headerToggleBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 6,
  },
  headerToggleText: {
    fontSize: 11,
    fontWeight: '600',
  },

  /* Year filter tabs */
  yearTabsContainer: {
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 2,
  },
  yearChip: {
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 16,
    borderWidth: 1,
  },
  yearChipText: {
    fontSize: 11,
  },

  /* Single Table Card */
  tableCard: {
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
    elevation: 1,
  },
  tableHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  tableHeaderLabel: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.3,
  },

  /* Table Row */
  tableRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  rowLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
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
  periodTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  periodTitle: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  lastPeriodTag: {
    paddingHorizontal: 5,
    paddingVertical: 1.5,
    borderRadius: 4,
  },
  lastPeriodTagText: {
    fontSize: 9,
    fontWeight: '700',
  },
  periodSub: {
    fontSize: 10,
    fontWeight: '500',
    marginTop: 1,
  },
  rowRight: {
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

  /* Collapsed Interval Card in middle */
  collapsedIntervalCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 10,
    borderTopWidth: 1,
    borderBottomWidth: 1,
    borderStyle: 'dashed',
  },
  collapsedIntervalLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  collapsedIconBox: {
    width: 26,
    height: 26,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
  },
  collapsedTitle: {
    fontSize: 11,
    fontWeight: '700',
  },
  collapsedSubtitle: {
    fontSize: 9.5,
    fontWeight: '500',
    marginTop: 1,
  },
  expandPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 7,
    paddingVertical: 4,
    borderRadius: 12,
  },
  expandPillText: {
    fontSize: 9.5,
    fontWeight: '700',
    color: '#FFFFFF',
  },

  /* Toggle Expand / Collapse Button */
  toggleExpandButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    paddingVertical: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  toggleExpandButtonText: {
    fontSize: 11.5,
    fontWeight: '700',
  },

  continueButton: {
    alignSelf: 'center',
    height: 44,
    minHeight: 44,
    width: '94%',
    borderRadius: 9,
    justifyContent: 'center',
    alignItems: 'center',
    marginTop: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1.5 },
    shadowOpacity: 0.1,
    shadowRadius: 2.5,
    elevation: 2.5,
  },
  continueButtonText: {
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
