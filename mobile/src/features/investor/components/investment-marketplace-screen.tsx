import React, { useState, useMemo, useCallback } from 'react';
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useRouter } from 'expo-router';
import {
  ArrowUpDown,
  ChevronDown,
  Moon,
  ShieldCheck,
  SlidersHorizontal,
  Sun,
  TrendingUp,
  Zap,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import {
  ApiLoan,
  financeApi,
  useFinanceResource,
} from '@/features/finance/api/finance.api';

// Định dạng tiền tệ ngắn gọn (10M, 7,5M, 1.2M...)
function formatShortAmount(amount: number): string {
  if (amount >= 1000000) {
    const millions = amount / 1000000;
    const formatted = millions % 1 === 0 ? millions.toString() : millions.toFixed(1).replace('.', ',');
    return `${formatted}M`;
  }
  return `${amount.toLocaleString('vi-VN')} đ`;
}

// Ước tính thanh toán góp hàng tháng (~1,196M)
function calcMonthlyEstimate(amount: number, termMonths: number, annualRate: number): string {
  const months = termMonths > 0 ? termMonths : 1;
  const principalMonthly = amount / months;
  const interestMonthly = amount * ((annualRate || 15) / 100 / 12);
  const total = principalMonthly + interestMonthly;
  const millions = total / 1000000;
  return `~${millions.toFixed(3).replace('.', ',')}M`;
}

// Lấy thông tin AI Credit Scoring (xác suất vỡ nợ, hạng tín nhiệm)
function getAiScoringDetails(loan: ApiLoan) {
  let defaultProb = 12;
  if (loan.aiProbabilityOfDefault !== null && loan.aiProbabilityOfDefault !== undefined) {
    const val = Number(loan.aiProbabilityOfDefault);
    defaultProb = val <= 1 ? Math.round(val * 100) : Math.round(val);
  } else if (loan.aiRiskScore) {
    // Ước lượng hợp lý nếu chưa có PD cụ thể
    defaultProb = Math.max(5, Math.min(45, Math.round((850 - loan.aiRiskScore) / 12)));
  }

  let grade = 'D';
  let label = 'Ổn định';
  let tone = '#0284C7';

  const riskLevel = String(loan.aiRiskLevel || '').toUpperCase();
  const score = loan.aiRiskScore ?? 0;

  if (riskLevel === 'A' || score >= 720 || defaultProb < 15) {
    grade = 'A';
    label = 'Rủi ro thấp';
    tone = '#10B981';
  } else if (riskLevel === 'B' || score >= 620 || defaultProb < 25) {
    grade = 'B';
    label = 'Rủi ro vừa';
    tone = '#F59E0B';
  } else if (riskLevel === 'C' || defaultProb >= 25) {
    grade = 'C';
    label = 'Lợi nhuận cao';
    tone = '#EF4444';
  } else {
    grade = 'D';
    label = 'Ổn định';
    tone = '#8B5CF6';
  }

  return { defaultProb, grade, label, tone };
}

type SortOption = 'NEWEST' | 'RATE_DESC' | 'AMOUNT_ASC' | 'RISK_LOW';

export function InvestmentMarketplaceScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { isDark, setMode } = useAppTheme();
  const [sortOption, setSortOption] = useState<SortOption>('NEWEST');
  const [sortModalVisible, setSortModalVisible] = useState(false);

  // Tải danh sách khoản vay từ API
  const resource = useFinanceResource(useCallback(() => financeApi.marketplace(), []));

  // Lấy dữ liệu khoản vay thực tế từ API
  const displayLoans = useMemo(() => {
    const list = resource.data ? [...resource.data] : [];

    // Sắp xếp danh sách
    switch (sortOption) {
      case 'RATE_DESC':
        return list.sort((a, b) => Number(b.annualInterestRate) - Number(a.annualInterestRate));
      case 'AMOUNT_ASC':
        return list.sort((a, b) => Number(a.amount) - Number(b.amount));
      case 'RISK_LOW':
        return list.sort((a, b) => {
          const pdA = a.aiProbabilityOfDefault ?? 0.5;
          const pdB = b.aiProbabilityOfDefault ?? 0.5;
          return Number(pdA) - Number(pdB);
        });
      case 'NEWEST':
      default:
        return list.sort((a, b) => new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime());
    }
  }, [resource.data, sortOption]);

  const toggleTheme = () => {
    setMode(isDark ? 'light' : 'dark');
  };

  const getSortLabel = () => {
    switch (sortOption) {
      case 'RATE_DESC':
        return 'Lãi suất cao nhất';
      case 'AMOUNT_ASC':
        return 'Khoản vay nhỏ nhất';
      case 'RISK_LOW':
        return 'Rủi ro thấp nhất';
      case 'NEWEST':
      default:
        return 'Mới nhất';
    }
  };

  const handleInvestPress = (loan: ApiLoan) => {
    router.push({
      pathname: '/(app)/investments/invest',
      params: { loanId: loan.id },
    });
  };

  const renderLoanCard = ({ item: loan }: { item: ApiLoan }) => {
    const amount = Number(loan.amount) || 0;
    const funded = Number(loan.fundedAmount) || 0;
    const termMonths = loan.termMonths || 12;
    const annualRate = Number(loan.annualInterestRate) || 15;
    const monthlyRate = (annualRate / 12).toFixed(2);
    const progressPercent = amount > 0 ? Math.min(100, Math.round((funded / amount) * 100)) : 0;
    const loanCode = `#${loan.id.slice(-4).toUpperCase()}`;

    const { defaultProb, grade, label: riskLabel, tone } = getAiScoringDetails(loan);

    return (
      <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
        {/* Hàng 1: Mục đích vay & Lãi suất */}
        <View style={styles.cardTopRow}>
          <View style={{ flex: 1 }}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>MỤC ĐÍCH VAY</AppText>
            <AppText numberOfLines={1} style={[styles.purposeTitle, { color: theme.foreground }]}>
              {loan.purpose || 'Vay tiêu dùng'}
            </AppText>
          </View>

          <View style={{ alignItems: 'flex-end' }}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>LÃI SUẤT</AppText>
            <AppText style={[styles.rateTitle, { color: theme.foreground }]}>
              {monthlyRate}%<AppText style={styles.rateSub}>/tháng</AppText>
            </AppText>
          </View>
        </View>

        {/* Hàng 2: Ba cột thông số (Khoản vay, Kỳ hạn, Hàng tháng) */}
        <View style={styles.statsRow}>
          <View style={styles.statCol}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>KHOẢN VAY</AppText>
            <AppText style={[styles.statValue, { color: theme.foreground }]}>
              {formatShortAmount(amount)}
            </AppText>
          </View>

          <View style={styles.statCol}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>KỲ HẠN</AppText>
            <AppText style={[styles.statValue, { color: theme.foreground }]}>
              {termMonths} Tháng
            </AppText>
          </View>

          <View style={[styles.statCol, { alignItems: 'flex-end' }]}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>HÀNG THÁNG</AppText>
            <AppText style={[styles.statValue, { color: theme.foreground }]}>
              {calcMonthlyEstimate(amount, termMonths, annualRate)}
            </AppText>
          </View>
        </View>

        {/* Hàng 3: Khung AI Credit Scoring */}
        <View style={[styles.aiScoreBox, { backgroundColor: `${theme.primary}0A`, borderColor: `${theme.primary}20` }]}>
          <View style={{ flex: 1 }}>
            <AppText style={[styles.aiPdText, { color: theme.foreground }]}>
              Xác suất vỡ nợ: <AppText style={{ fontWeight: '800', color: defaultProb > 20 ? '#EF4444' : theme.primary }}>{defaultProb}%</AppText>
            </AppText>
            <AppText style={[styles.aiGradeText, { color: theme.mutedForeground }]}>
              Hạng {grade} ({riskLabel})
            </AppText>
          </View>
          <View style={[styles.shieldBadge, { backgroundColor: `${tone}15` }]}>
            <ShieldCheck color={tone} size={20} />
          </View>
        </View>

        {/* Hàng 4: Tiến độ gọi vốn */}
        <View style={styles.progressSection}>
          <View style={styles.progressTextRow}>
            <AppText style={[styles.progressLabel, { color: theme.mutedForeground }]}>Tiến độ gọi vốn</AppText>
            <AppText style={[styles.progressPercent, { color: theme.foreground }]}>{progressPercent}%</AppText>
          </View>
          <View style={[styles.progressBarTrack, { backgroundColor: theme.border }]}>
            <View
              style={[
                styles.progressBarFill,
                { width: `${Math.max(4, progressPercent)}%`, backgroundColor: theme.primary },
              ]}
            />
          </View>
        </View>

        {/* Hàng 5: Footer & Nút Đầu tư ngay */}
        <View style={styles.cardFooter}>
          <AppText style={[styles.verifiedCodeText, { color: theme.mutedForeground }]}>
            Mã {loanCode} · Đã thẩm định
          </AppText>

          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => handleInvestPress(loan)}
            style={[styles.investButton, { backgroundColor: theme.primary }]}
          >
            <Zap color="#FFFFFF" fill="#FFFFFF" size={14} />
            <AppText style={styles.investButtonText}>ĐẦU TƯ NGAY</AppText>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      {/* Header */}
      <View style={[styles.header, { backgroundColor: theme.surface, borderBottomColor: theme.border }]}>
        <View style={styles.headerTop}>
          <AppText style={[styles.screenTitle, { color: theme.foreground }]}>Cơ hội đầu tư</AppText>
          <View style={styles.headerActions}>
            <TouchableOpacity onPress={toggleTheme} style={[styles.headerIconBtn, { backgroundColor: theme.input }]}>
              {isDark ? <Sun color={theme.primary} size={18} /> : <Moon color={theme.foreground} size={18} />}
            </TouchableOpacity>
            <TouchableOpacity onPress={() => setSortModalVisible(true)} style={[styles.headerIconBtn, { backgroundColor: theme.input }]}>
              <SlidersHorizontal color={theme.foreground} size={18} />
            </TouchableOpacity>
          </View>
        </View>

        {/* Subheader: Số lượng khoản vay & Sắp xếp */}
        <View style={styles.headerSub}>
          <AppText style={[styles.loanCountText, { color: theme.mutedForeground }]}>
            {displayLoans.length} khoản vay
          </AppText>

          <TouchableOpacity
            onPress={() => setSortModalVisible(true)}
            style={styles.sortSelector}
          >
            <AppText style={[styles.sortText, { color: theme.foreground }]}>{getSortLabel()}</AppText>
            <ChevronDown color={theme.mutedForeground} size={14} />
          </TouchableOpacity>
        </View>
      </View>

      {/* Danh sách khoản vay */}
      {resource.loading && !resource.data ? (
        <View style={styles.centerContainer}>
          <ActivityIndicator color={theme.primary} size="large" />
          <AppText color="mutedForeground" style={{ marginTop: 12 }}>
            Đang tải cơ hội đầu tư...
          </AppText>
        </View>
      ) : displayLoans.length === 0 ? (
        <View style={styles.centerContainer}>
          <TrendingUp color={theme.mutedForeground} size={48} />
          <AppText style={{ fontSize: 16, fontWeight: '700', marginTop: 16 }}>Chưa có cơ hội đầu tư</AppText>
          <AppText color="mutedForeground" style={{ marginTop: 6, textAlign: 'center', paddingHorizontal: 32 }}>
            Hiện chưa có khoản vay nào đang mở huy động vốn. Vui lòng quay lại sau!
          </AppText>
        </View>
      ) : (
        <FlatList
          contentContainerStyle={styles.listContent}
          data={displayLoans}
          keyExtractor={(item) => item.id}
          refreshControl={
            <RefreshControl
              colors={[theme.primary]}
              onRefresh={resource.reload}
              refreshing={resource.loading}
              tintColor={theme.primary}
            />
          }
          renderItem={renderLoanCard}
          showsVerticalScrollIndicator={false}
        />
      )}

      {/* Modal chọn sắp xếp */}
      <Modal
        animationType="fade"
        onRequestClose={() => setSortModalVisible(false)}
        transparent
        visible={sortModalVisible}
      >
        <Pressable onPress={() => setSortModalVisible(false)} style={styles.modalOverlay}>
          <View style={[styles.modalContent, { backgroundColor: theme.surface }]}>
            <AppText style={{ fontSize: 16, fontWeight: '700', marginBottom: 12 }}>Sắp xếp khoản vay</AppText>

            {[
              { key: 'NEWEST' as SortOption, label: 'Mới nhất' },
              { key: 'RATE_DESC' as SortOption, label: 'Lãi suất cao nhất' },
              { key: 'AMOUNT_ASC' as SortOption, label: 'Khoản vay nhỏ nhất' },
              { key: 'RISK_LOW' as SortOption, label: 'Rủi ro thấp nhất (AI Score)' },
            ].map((opt) => (
              <TouchableOpacity
                key={opt.key}
                onPress={() => {
                  setSortOption(opt.key);
                  setSortModalVisible(false);
                }}
                style={[
                  styles.sortOptionRow,
                  sortOption === opt.key && { backgroundColor: `${theme.primary}12`, borderRadius: 8 },
                ]}
              >
                <AppText
                  style={{
                    color: sortOption === opt.key ? theme.primary : theme.foreground,
                    fontWeight: sortOption === opt.key ? '700' : '500',
                  }}
                >
                  {opt.label}
                </AppText>
              </TouchableOpacity>
            ))}
          </View>
        </Pressable>
      </Modal>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  headerTop: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  screenTitle: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  headerActions: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  headerIconBtn: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerSub: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 14,
  },
  loanCountText: {
    fontSize: 13,
    fontWeight: '500',
  },
  sortSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
  },
  sortText: {
    fontSize: 13,
    fontWeight: '600',
  },
  listContent: {
    padding: 16,
    gap: 16,
    paddingBottom: 32,
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Card Styles */
  card: {
    borderRadius: 20,
    borderWidth: 1,
    padding: 18,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 3,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  microLabel: {
    fontSize: 10,
    fontWeight: '700',
    letterSpacing: 0.6,
    marginBottom: 4,
  },
  purposeTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  rateTitle: {
    fontSize: 18,
    fontWeight: '800',
    letterSpacing: -0.2,
  },
  rateSub: {
    fontSize: 12,
    fontWeight: '500',
  },

  /* Stats Row */
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 16,
  },
  statCol: {
    flex: 1,
  },
  statValue: {
    fontSize: 16,
    fontWeight: '800',
  },

  /* AI Score Box */
  aiScoreBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 14,
    borderWidth: 1,
    paddingHorizontal: 14,
    paddingVertical: 10,
    marginTop: 16,
  },
  aiPdText: {
    fontSize: 13,
    fontWeight: '600',
  },
  aiGradeText: {
    fontSize: 11.5,
    marginTop: 2,
  },
  shieldBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Progress Section */
  progressSection: {
    marginTop: 14,
  },
  progressTextRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  progressLabel: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  progressPercent: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  progressBarTrack: {
    height: 5,
    borderRadius: 2.5,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 2.5,
  },

  /* Card Footer */
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 16,
    paddingTop: 8,
  },
  verifiedCodeText: {
    fontSize: 11.5,
    fontWeight: '500',
  },
  investButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 16,
    paddingVertical: 10,
    borderRadius: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.12,
    shadowRadius: 4,
    elevation: 3,
  },
  investButtonText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },

  /* Modal */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    padding: 24,
  },
  modalContent: {
    borderRadius: 16,
    padding: 18,
    elevation: 8,
  },
  sortOptionRow: {
    paddingVertical: 12,
    paddingHorizontal: 12,
  },
});
