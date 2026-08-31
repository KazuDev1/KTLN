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
  Calendar,
  Minus,
  Moon,
  PieChart,
  Plus,
  ShieldCheck,
  Sun,
  TrendingUp,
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

const UNIT_AMOUNT = 500000; // 500.000 VNĐ mỗi phần

export function InvestAmountScreen() {
  const router = useRouter();
  const { loanId } = useLocalSearchParams<{ loanId: string }>();
  const theme = useTheme();
  const { isDark, setMode } = useAppTheme();

  const [quantity, setQuantity] = useState<number>(1);

  // Tải thông tin khoản vay
  const resource = useFinanceResource(useCallback(() => financeApi.marketplace(), []));
  const currentLoan = useMemo(() => {
    return resource.data?.find((item) => item.id === loanId) ?? null;
  }, [resource.data, loanId]);

  // Các giá trị mặc định nếu API chưa trả về
  const loanAmount = currentLoan ? Number(currentLoan.amount) : 10000000;
  const fundedAmount = currentLoan ? Number(currentLoan.fundedAmount || 0) : 0;
  const annualRate = currentLoan ? Number(currentLoan.annualInterestRate) : 15.0;
  const termMonths = currentLoan ? currentLoan.termMonths : 9;
  const purpose = currentLoan?.purpose || 'Vay học phí';
  const loanCode = currentLoan ? `#${currentLoan.id.slice(-4).toUpperCase()}` : '#36EB';

  // Tính số lượng phần
  const totalParts = Math.max(1, Math.round(loanAmount / UNIT_AMOUNT));
  const fundedParts = Math.min(totalParts, Math.round(fundedAmount / UNIT_AMOUNT));
  const remainingParts = Math.max(1, totalParts - fundedParts);
  const fundingPercent = Math.min(100, Math.round((fundedParts / totalParts) * 100));

  // Tính toán số tiền đầu tư và lợi nhuận ước tính
  const totalInvestment = quantity * UNIT_AMOUNT;
  // Lợi nhuận ước tính = Vốn * Lãi suất năm * (Kỳ hạn / 12)
  const estimatedProfit = Math.round(totalInvestment * (annualRate / 100) * (termMonths / 12));

  const handleDecrease = () => {
    if (quantity > 1) {
      setQuantity((prev) => prev - 1);
    }
  };

  const handleIncrease = () => {
    if (quantity < remainingParts) {
      setQuantity((prev) => prev + 1);
    }
  };

  const handleAddQuick = (val: number) => {
    setQuantity((prev) => Math.min(remainingParts, prev + val));
  };

  const handleSetMax = () => {
    setQuantity(remainingParts);
  };

  const handleContinue = () => {
    router.push({
      pathname: '/investments/preview',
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
            Chọn số lượng
          </AppText>

          <View style={styles.headerRight}>
            <TouchableOpacity
              onPress={() => setMode(isDark ? 'light' : 'dark')}
              style={[styles.iconCircle, { backgroundColor: theme.input }]}
            >
              {isDark ? <Sun color={theme.primary} size={17} /> : <Moon color={theme.foreground} size={17} />}
            </TouchableOpacity>
            <AppText style={[styles.stepText, { color: theme.mutedForeground }]}>1/4</AppText>
          </View>
        </View>

        {/* Step Indicator Line (25% for step 1 of 4) */}
        <View style={[styles.stepTrack, { backgroundColor: theme.border }]}>
          <View style={[styles.stepFill, { backgroundColor: theme.primary, width: '25%' }]} />
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Card thông tin khoản vay */}
        <View style={[styles.loanCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.loanCardHeader}>
            <View style={[styles.pillBadge, { backgroundColor: theme.input }]}>
              <AppText style={[styles.pillBadgeText, { color: theme.mutedForeground }]}>
                KHOẢN VAY {loanCode}
              </AppText>
            </View>

            <View style={styles.verifiedRow}>
              <ShieldCheck color="#10B981" size={15} />
              <AppText style={styles.verifiedText}>Portfolio verified</AppText>
            </View>
          </View>

          <AppText style={[styles.purposeTitle, { color: theme.foreground }]}>
            {purpose}
          </AppText>

          {/* 3 stats: Lãi suất, Kỳ hạn, Huy động */}
          <View style={styles.statsRow}>
            {/* Lãi suất */}
            <View style={styles.statItem}>
              <View style={[styles.statIconBox, { backgroundColor: '#ECFDF5' }]}>
                <TrendingUp color="#10B981" size={18} />
              </View>
              <View>
                <AppText style={[styles.statSub, { color: theme.mutedForeground }]}>LÃI SUẤT</AppText>
                <AppText style={[styles.statMain, { color: '#10B981' }]}>
                  {annualRate.toFixed(1)}%
                </AppText>
              </View>
            </View>

            {/* Kỳ hạn */}
            <View style={styles.statItem}>
              <View style={[styles.statIconBox, { backgroundColor: '#EFF6FF' }]}>
                <Calendar color="#3B82F6" size={18} />
              </View>
              <View>
                <AppText style={[styles.statSub, { color: theme.mutedForeground }]}>KỲ HẠN</AppText>
                <AppText style={[styles.statMain, { color: theme.foreground }]}>
                  {termMonths} tháng
                </AppText>
              </View>
            </View>

            {/* Huy động */}
            <View style={styles.statItem}>
              <View style={[styles.statIconBox, { backgroundColor: '#FFFBEB' }]}>
                <PieChart color="#F59E0B" size={18} />
              </View>
              <View>
                <AppText style={[styles.statSub, { color: theme.mutedForeground }]}>HUY ĐỘNG</AppText>
                <AppText style={[styles.statMain, { color: theme.foreground }]}>
                  {fundingPercent}%
                </AppText>
              </View>
            </View>
          </View>

          {/* Thanh tiến độ phần */}
          <View style={styles.progressSection}>
            <View style={[styles.progressBarTrack, { backgroundColor: theme.border }]}>
              <View
                style={[
                  styles.progressBarFill,
                  { width: `${Math.max(3, fundingPercent)}%`, backgroundColor: theme.primary },
                ]}
              />
            </View>
            <View style={styles.progressLabels}>
              <AppText style={[styles.progressCountText, { color: theme.mutedForeground }]}>
                Còn lại: <AppText style={{ fontWeight: '700', color: theme.foreground }}>{remainingParts} phần</AppText>
              </AppText>
              <AppText style={[styles.progressCountText, { color: theme.mutedForeground }]}>
                {fundedParts}/{totalParts} phần
              </AppText>
            </View>
          </View>
        </View>

        {/* Khu vực chọn số lượng muốn đầu tư */}
        <View style={styles.selectorSection}>
          <AppText style={[styles.selectorTitle, { color: theme.foreground }]}>
            Số lượng muốn đầu tư
          </AppText>

          {/* Stepper counter */}
          <View style={styles.stepperRow}>
            <TouchableOpacity
              activeOpacity={0.7}
              disabled={quantity <= 1}
              onPress={handleDecrease}
              style={[
                styles.stepperButton,
                {
                  backgroundColor: theme.input,
                  borderColor: theme.border,
                  opacity: quantity <= 1 ? 0.35 : 1,
                },
              ]}
            >
              <Minus color={theme.foreground} size={22} />
            </TouchableOpacity>

            <View style={styles.stepperDisplay}>
              <AppText style={[styles.stepperNumber, { color: theme.foreground }]}>
                {quantity}
              </AppText>
              <AppText style={[styles.stepperUnit, { color: theme.mutedForeground }]}>
                PHẦN
              </AppText>
            </View>

            <TouchableOpacity
              activeOpacity={0.7}
              disabled={quantity >= remainingParts}
              onPress={handleIncrease}
              style={[
                styles.stepperButton,
                {
                  backgroundColor: theme.input,
                  borderColor: theme.border,
                  opacity: quantity >= remainingParts ? 0.35 : 1,
                },
              ]}
            >
              <Plus color={theme.foreground} size={22} />
            </TouchableOpacity>
          </View>

          {/* Quick additions row (+1, +5, +10, MAX) */}
          <View style={styles.quickRow}>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => handleAddQuick(1)}
              style={[styles.quickChip, { backgroundColor: theme.primary }]}
            >
              <AppText style={styles.quickChipTextActive}>+1</AppText>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => handleAddQuick(5)}
              style={[styles.quickChip, { backgroundColor: theme.surface, borderColor: theme.border }]}
            >
              <AppText style={[styles.quickChipText, { color: theme.foreground }]}>+5</AppText>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => handleAddQuick(10)}
              style={[styles.quickChip, { backgroundColor: theme.surface, borderColor: theme.border }]}
            >
              <AppText style={[styles.quickChipText, { color: theme.foreground }]}>+10</AppText>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={handleSetMax}
              style={[styles.quickChip, { backgroundColor: theme.surface, borderColor: theme.border }]}
            >
              <AppText style={[styles.quickChipText, { color: theme.mutedForeground }]}>MAX</AppText>
            </TouchableOpacity>
          </View>
        </View>

        {/* Tóm tắt tài chính (Vốn đầu tư & Lợi nhuận ước tính) */}
        <View style={styles.financialSummary}>
          <View style={styles.summaryRow}>
            <AppText style={[styles.summaryLabel, { color: theme.mutedForeground }]}>
              Vốn đầu tư
            </AppText>
            <AppText style={[styles.summaryValue, { color: theme.foreground }]}>
              {formatVnd(totalInvestment)}
            </AppText>
          </View>

          <View style={styles.summaryRow}>
            <AppText style={[styles.summaryLabel, { color: theme.mutedForeground }]}>
              Lợi nhuận ước tính
            </AppText>
            <AppText style={[styles.summaryProfitValue, { color: '#10B981' }]}>
              +{estimatedProfit.toLocaleString('vi-VN')} đ
            </AppText>
          </View>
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

  /* Loan Card */
  loanCard: {
    borderRadius: 22,
    borderWidth: 1,
    padding: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 3,
  },
  loanCardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  pillBadge: {
    paddingHorizontal: 10,
    paddingVertical: 4,
    borderRadius: 8,
  },
  pillBadgeText: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  verifiedRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  verifiedText: {
    fontSize: 11,
    fontWeight: '700',
    color: '#10B981',
  },
  purposeTitle: {
    fontSize: 20,
    fontWeight: '800',
    marginTop: 14,
  },
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
  },
  statItem: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  statIconBox: {
    width: 34,
    height: 34,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  statSub: {
    fontSize: 9.5,
    fontWeight: '700',
    letterSpacing: 0.4,
  },
  statMain: {
    fontSize: 14,
    fontWeight: '800',
    marginTop: 1,
  },
  progressSection: {
    marginTop: 18,
  },
  progressBarTrack: {
    height: 6,
    borderRadius: 3,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 3,
  },
  progressLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  progressCountText: {
    fontSize: 11.5,
  },

  /* Selector Section */
  selectorSection: {
    alignItems: 'center',
    marginTop: 36,
  },
  selectorTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 32,
    marginTop: 20,
  },
  stepperButton: {
    width: 52,
    height: 52,
    borderRadius: 16,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
    elevation: 2,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 4,
  },
  stepperDisplay: {
    alignItems: 'center',
    minWidth: 80,
  },
  stepperNumber: {
    fontSize: 40,
    fontWeight: '900',
    letterSpacing: -1,
  },
  stepperUnit: {
    fontSize: 10.5,
    fontWeight: '800',
    letterSpacing: 0.8,
    marginTop: -2,
  },

  /* Quick additions */
  quickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 24,
  },
  quickChip: {
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 14,
    borderWidth: 1,
    minWidth: 54,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickChipText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  quickChipTextActive: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '800',
  },

  /* Financial Summary */
  financialSummary: {
    marginTop: 36,
    gap: 12,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryLabel: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  summaryValue: {
    fontSize: 18,
    fontWeight: '800',
  },
  summaryProfitValue: {
    fontSize: 16,
    fontWeight: '800',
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
