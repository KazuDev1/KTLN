import React, { useState, useMemo, useCallback } from 'react';
import {
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  Minus,
  Plus,
  ShieldCheck,
  UserRound,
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

const UNIT_AMOUNT = 500000; // 500.000 VNĐ mỗi phần

export function InvestAmountScreen() {
  const router = useRouter();
  const { loanId } = useLocalSearchParams<{ loanId: string }>();
  const theme = useTheme();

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
  const termMonths = currentLoan ? currentLoan.termMonths : 12;
  const purpose = currentLoan?.purpose || 'Vay tiêu dùng';
  const borrowerName = currentLoan?.borrowerName || 'Người vay ẩn danh';
  const loanCode = currentLoan ? `#${currentLoan.id.slice(-4).toUpperCase()}` : '#0020';

  // Tính số lượng phần
  const totalParts = Math.max(1, Math.round(loanAmount / UNIT_AMOUNT));
  const fundedParts = Math.min(totalParts, Math.round(fundedAmount / UNIT_AMOUNT));
  const remainingParts = Math.max(1, totalParts - fundedParts);
  const fundingPercent = Math.min(100, Math.round((fundedParts / totalParts) * 100));

  // Tính toán số tiền đầu tư và lợi nhuận ước tính
  const totalInvestment = quantity * UNIT_AMOUNT;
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
      pathname: '/(app)/investments/preview',
      params: {
        loanId: loanId || '',
        quantity: String(quantity),
      },
    });
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />

      {/* Header Gradient đồng bộ hệ thống */}
      <GradientHeader
        onBack={() => router.back()}
        subtitle="Bước 1/4 · Xác định phần vốn đầu tư"
        title="Chọn số lượng đầu tư"
      />

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Card tóm tắt khoản vay đồng bộ Marketplace */}
        <View style={[styles.loanCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.loanCardHeader}>
            <View style={{ flex: 1, marginRight: 8 }}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>MỤC ĐÍCH VAY</AppText>
              <AppText numberOfLines={1} style={[styles.purposeTitle, { color: theme.foreground }]}>
                {purpose}
              </AppText>
              <View style={styles.borrowerRow}>
                <UserRound color={theme.mutedForeground} size={10} />
                <AppText numberOfLines={1} style={[styles.borrowerNameText, { color: theme.mutedForeground }]}>
                  Người vay: <AppText style={{ fontWeight: '600', color: theme.foreground, fontSize: 10 }}>{borrowerName}</AppText>
                </AppText>
              </View>
            </View>

            <View style={styles.verifiedBadge}>
              <ShieldCheck color="#10B981" size={12} />
              <AppText style={styles.verifiedText}>Mã {loanCode}</AppText>
            </View>
          </View>

          {/* 4 Cột thông số khoản vay */}
          <View style={styles.statsRow}>
            <View style={[styles.statCol, { alignItems: 'flex-start' }]}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>KHOẢN VAY</AppText>
              <AppText style={[styles.statValue, { color: theme.foreground }]}>
                {formatVnd(loanAmount)}
              </AppText>
            </View>

            <View style={[styles.statCol, { alignItems: 'center' }]}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>LÃI SUẤT</AppText>
              <AppText style={[styles.statValue, { color: theme.primary }]}>
                {annualRate.toFixed(1)}%/năm
              </AppText>
            </View>

            <View style={[styles.statCol, { alignItems: 'center' }]}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>KỲ HẠN</AppText>
              <AppText style={[styles.statValue, { color: theme.foreground }]}>
                {termMonths} tháng
              </AppText>
            </View>

            <View style={[styles.statCol, { alignItems: 'flex-end' }]}>
              <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>CÒN LẠI</AppText>
              <AppText style={[styles.statValue, { color: theme.foreground }]}>
                {remainingParts} phần
              </AppText>
            </View>
          </View>

          {/* Thanh tiến độ huy động */}
          <View style={styles.progressSection}>
            <View style={styles.progressLabels}>
              <AppText style={[styles.progressCountText, { color: theme.mutedForeground }]}>Tiến độ gọi vốn</AppText>
              <AppText style={[styles.progressCountText, { color: theme.foreground, fontWeight: '700' }]}>
                {fundingPercent}% ({fundedParts}/{totalParts} phần)
              </AppText>
            </View>
            <View style={[styles.progressBarTrack, { backgroundColor: theme.border }]}>
              <View
                style={[
                  styles.progressBarFill,
                  { width: `${Math.max(3, fundingPercent)}%`, backgroundColor: theme.primary },
                ]}
              />
            </View>
          </View>
        </View>

        {/* Khung chọn số lượng đầu tư */}
        <View style={[styles.selectorCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <AppText style={[styles.selectorTitle, { color: theme.foreground }]}>
            Số lượng phần đầu tư (500.000 đ/phần)
          </AppText>

          {/* Bộ điều khiển Stepper */}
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
              <Minus color={theme.foreground} size={18} />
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
              <Plus color={theme.foreground} size={18} />
            </TouchableOpacity>
          </View>

          {/* Các nút chọn nhanh */}
          <View style={styles.quickRow}>
            {[
              { label: '+1', action: () => handleAddQuick(1) },
              { label: '+5', action: () => handleAddQuick(5) },
              { label: '+10', action: () => handleAddQuick(10) },
              { label: 'Tối đa', action: handleSetMax },
            ].map((chip) => (
              <TouchableOpacity
                key={chip.label}
                activeOpacity={0.7}
                onPress={chip.action}
                style={[styles.quickChip, { backgroundColor: theme.input, borderColor: theme.border }]}
              >
                <AppText style={[styles.quickChipText, { color: theme.foreground }]}>
                  {chip.label}
                </AppText>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* Tóm tắt tài chính */}
        <View style={[styles.summaryCard, { backgroundColor: `${theme.primary}08`, borderColor: `${theme.primary}20` }]}>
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
              Lợi nhuận ước tính ({annualRate}%/năm)
            </AppText>
            <AppText style={[styles.summaryProfitValue, { color: '#10B981' }]}>
              +{formatVnd(estimatedProfit)}
            </AppText>
          </View>
        </View>

        {/* Nút Tiếp tục ngay dưới Card Vốn đầu tư */}
        <AppButton
          onPress={handleContinue}
          style={styles.continueButton}
        >
          <AppText style={styles.continueButtonText}>Tiếp tục bước 2</AppText>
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

  /* Loan Card */
  loanCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
    elevation: 1,
  },
  loanCardHeader: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
  },
  microLabel: {
    fontSize: 8.5,
    fontWeight: '600',
    letterSpacing: 0.2,
    marginBottom: 1,
  },
  purposeTitle: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: -0.1,
  },
  borrowerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    marginTop: 1.5,
  },
  borrowerNameText: {
    fontSize: 10,
    fontWeight: '500',
  },
  verifiedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 6,
    backgroundColor: '#10B98115',
  },
  verifiedText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#10B981',
  },

  /* Stats */
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  statCol: {
    flex: 1,
  },
  statValue: {
    fontSize: 11.5,
    fontWeight: '700',
  },

  /* Progress Section */
  progressSection: {
    marginTop: 8,
  },
  progressLabels: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 3,
  },
  progressCountText: {
    fontSize: 9.5,
    fontWeight: '500',
  },
  progressBarTrack: {
    height: 3,
    borderRadius: 1.5,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 1.5,
  },

  /* Selector Card */
  selectorCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 14,
    alignItems: 'center',
  },
  selectorTitle: {
    fontSize: 12,
    fontWeight: '600',
  },
  stepperRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 24,
    marginTop: 12,
  },
  stepperButton: {
    width: 38,
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepperDisplay: {
    alignItems: 'center',
    minWidth: 70,
  },
  stepperNumber: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  stepperUnit: {
    fontSize: 9,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginTop: -2,
  },

  /* Quick additions */
  quickRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 12,
  },
  quickChip: {
    paddingHorizontal: 12,
    paddingVertical: 5,
    borderRadius: 8,
    borderWidth: 1,
    minWidth: 44,
    alignItems: 'center',
    justifyContent: 'center',
  },
  quickChipText: {
    fontSize: 11,
    fontWeight: '600',
  },

  /* Summary Card */
  summaryCard: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 12,
    gap: 6,
  },
  summaryRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  summaryLabel: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  summaryValue: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  summaryProfitValue: {
    fontSize: 13.5,
    fontWeight: '700',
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
