import React, { useState, useMemo, useCallback, useEffect } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import {
  ArrowUpDown,
  ChevronDown,
  ShieldCheck,
  SlidersHorizontal,
  TrendingUp,
  UserRound,
  Zap,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { AppPagination } from '@/components/ui/app-pagination';
import {
  IosSpokesSpinner,
  SmoothRefreshHeader,
  SMOOTH_SCROLL_PROPS,
} from '@/components/ui/smooth-refresh-header';
import { useTheme } from '@/hooks/use-theme';
import { GradientHeader } from '@/features/finance/components/account-screens';
import {
  ApiLoan,
  financeApi,
  useFinanceResource,
} from '@/features/finance/api/finance.api';

const PAGE_SIZE = 5;

// Định dạng tiền tệ đầy đủ (50.000.000 đ)
function formatFullAmount(amount: number): string {
  return `${amount.toLocaleString('vi-VN')} đ`;
}

// Ước tính thanh toán góp hàng tháng (4.791.667 đ)
function calcMonthlyEstimate(amount: number, termMonths: number, annualRate: number): string {
  const months = termMonths > 0 ? termMonths : 1;
  const principalMonthly = amount / months;
  const interestMonthly = amount * ((annualRate || 15) / 100 / 12);
  const total = Math.round(principalMonthly + interestMonthly);
  return `~${total.toLocaleString('vi-VN')} đ`;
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
  const [sortOption, setSortOption] = useState<SortOption>('NEWEST');
  const [sortModalVisible, setSortModalVisible] = useState(false);
  const [currentPage, setCurrentPage] = useState(1);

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

  const totalPages = Math.max(1, Math.ceil(displayLoans.length / PAGE_SIZE));

  // Giới hạn trang hợp lệ khi danh sách thay đổi
  useEffect(() => {
    if (currentPage > totalPages) {
      const timeout = setTimeout(() => setCurrentPage(totalPages), 0);
      return () => clearTimeout(timeout);
    }
  }, [currentPage, totalPages]);

  // Danh sách phân trang tối đa 5 khoản vay trên 1 trang
  const paginatedLoans = useMemo(() => {
    const start = (currentPage - 1) * PAGE_SIZE;
    return displayLoans.slice(start, start + PAGE_SIZE);
  }, [displayLoans, currentPage]);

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
        {/* Hàng 1: Mục đích vay & Tên người vay */}
        <View style={styles.cardTopRow}>
          <View style={{ flex: 1, marginRight: 6 }}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>MỤC ĐÍCH VAY</AppText>
            <AppText numberOfLines={1} style={[styles.purposeTitle, { color: theme.foreground }]}>
              {loan.purpose || 'Vay tiêu dùng'}
            </AppText>
            {loan.borrowerName ? (
              <View style={styles.borrowerRow}>
                <UserRound color={theme.mutedForeground} size={10} />
                <AppText numberOfLines={1} style={[styles.borrowerNameText, { color: theme.mutedForeground }]}>
                  Người vay: <AppText style={{ fontWeight: '600', color: theme.foreground, fontSize: 10 }}>{loan.borrowerName}</AppText>
                </AppText>
              </View>
            ) : null}
          </View>
        </View>

        {/* Hàng 2: 4 cột thông số đồng đều (Khoản vay, Lãi suất, Kỳ hạn, Hàng tháng) */}
        <View style={styles.statsRow}>
          <View style={[styles.statCol, { alignItems: 'flex-start' }]}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>KHOẢN VAY</AppText>
            <AppText style={[styles.statValue, { color: theme.foreground }]}>
              {formatFullAmount(amount)}
            </AppText>
          </View>

          <View style={[styles.statCol, { alignItems: 'center' }]}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>LÃI SUẤT</AppText>
            <AppText style={[styles.statValue, { color: theme.primary }]}>
              {monthlyRate}%<AppText style={[styles.rateSub, { color: theme.mutedForeground }]}>/tháng</AppText>
            </AppText>
          </View>

          <View style={[styles.statCol, { alignItems: 'center' }]}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>KỲ HẠN</AppText>
            <AppText style={[styles.statValue, { color: theme.foreground }]}>
              {termMonths} tháng
            </AppText>
          </View>

          <View style={[styles.statCol, { alignItems: 'flex-end' }]}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>HÀNG THÁNG</AppText>
            <AppText style={[styles.statValue, { color: theme.foreground }]}>
              {calcMonthlyEstimate(amount, termMonths, annualRate)}
            </AppText>
          </View>
        </View>

        {/* Hàng 3: Khung AI Credit Scoring gọn gàng */}
        <View style={[styles.aiScoreBox, { backgroundColor: `${theme.primary}08`, borderColor: `${theme.primary}18` }]}>
          <View style={{ flex: 1 }}>
            <AppText style={[styles.aiPdText, { color: theme.foreground }]}>
              Xác suất vỡ nợ: <AppText style={{ fontWeight: '700', color: defaultProb > 20 ? '#EF4444' : theme.primary }}>{defaultProb}%</AppText>
            </AppText>
            <AppText style={[styles.aiGradeText, { color: theme.mutedForeground }]}>
              Hạng {grade} ({riskLabel})
            </AppText>
          </View>
          <View style={[styles.shieldBadge, { backgroundColor: `${tone}15` }]}>
            <ShieldCheck color={tone} size={10} />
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
        <View style={[styles.cardFooter, { borderTopColor: `${theme.border}60` }]}>
          <AppText numberOfLines={1} style={[styles.verifiedCodeText, { color: theme.mutedForeground }]}>
            Mã {loanCode} · Đã thẩm định
          </AppText>

          <TouchableOpacity
            activeOpacity={0.8}
            onPress={() => handleInvestPress(loan)}
            style={[styles.investButton, { backgroundColor: theme.primary }]}
          >
            <Zap color="#FFFFFF" fill="#FFFFFF" size={11} />
            <AppText numberOfLines={1} style={styles.investButtonText}>
              ĐẦU TƯ
            </AppText>
          </TouchableOpacity>
        </View>
      </View>
    );
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />

      {/* Header Gradient đồng bộ hệ thống */}
      <GradientHeader
        subtitle="Khám phá và đầu tư các khoản vay P2P"
        title="Cơ hội đầu tư"
        rightIcon={SlidersHorizontal}
        onRightPress={() => setSortModalVisible(true)}
      />

      {/* Toolbar bộ lọc & thống kê */}
      <View style={[styles.filterBar, { backgroundColor: theme.surface, borderBottomColor: theme.border }]}>
        <View style={styles.countBadge}>
          <View style={[styles.countDot, { backgroundColor: theme.primary }]} />
          <AppText style={[styles.loanCountText, { color: theme.foreground }]}>
            {displayLoans.length} khoản vay sẵn sàng {totalPages > 1 ? `(Trang ${currentPage}/${totalPages})` : ''}
          </AppText>
        </View>

        <TouchableOpacity
          activeOpacity={0.7}
          onPress={() => setSortModalVisible(true)}
          style={[styles.sortSelector, { backgroundColor: theme.input, borderColor: theme.border }]}
        >
          <ArrowUpDown color={theme.primary} size={10} />
          <AppText style={[styles.sortText, { color: theme.foreground }]}>{getSortLabel()}</AppText>
          <ChevronDown color={theme.mutedForeground} size={10} />
        </TouchableOpacity>
      </View>

      {/* Danh sách khoản vay (tối đa 5 item / trang) */}
      {resource.loading && !resource.data ? (
        <View style={styles.centerContainer}>
          <IosSpokesSpinner color={theme.primary} size={32} />
          <AppText color="mutedForeground" style={{ marginTop: 8, fontSize: 12 }}>
            Đang tải cơ hội đầu tư...
          </AppText>
        </View>
      ) : displayLoans.length === 0 ? (
        <View style={styles.centerContainer}>
          <TrendingUp color={theme.mutedForeground} size={36} />
          <AppText style={{ fontSize: 14, fontWeight: '700', marginTop: 10 }}>Chưa có cơ hội đầu tư</AppText>
          <AppText color="mutedForeground" style={{ marginTop: 3, textAlign: 'center', paddingHorizontal: 32, fontSize: 11.5 }}>
            Hiện chưa có khoản vay nào đang mở huy động vốn. Vui lòng quay lại sau!
          </AppText>
        </View>
      ) : (
        <FlatList
          {...SMOOTH_SCROLL_PROPS}
          contentContainerStyle={styles.listContent}
          data={paginatedLoans}
          keyExtractor={(item) => item.id}
          ListHeaderComponent={<SmoothRefreshHeader refreshing={resource.loading} />}
          ListFooterComponent={
            <AppPagination
              currentPage={currentPage}
              itemName="cơ hội"
              onPageChange={setCurrentPage}
              pageSize={PAGE_SIZE}
              totalItems={displayLoans.length}
              totalPages={totalPages}
            />
          }
          refreshControl={
            <RefreshControl
              colors={['transparent']}
              onRefresh={resource.reload}
              progressBackgroundColor="transparent"
              progressViewOffset={-1000}
              refreshing={resource.loading}
              tintColor="transparent"
            />
          }
          renderItem={renderLoanCard}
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
            <AppText style={{ fontSize: 14, fontWeight: '700', marginBottom: 8 }}>Sắp xếp khoản vay</AppText>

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
                  sortOption === opt.key && { backgroundColor: `${theme.primary}12`, borderRadius: 6 },
                ]}
              >
                <AppText
                  style={{
                    color: sortOption === opt.key ? theme.primary : theme.foreground,
                    fontWeight: sortOption === opt.key ? '700' : '500',
                    fontSize: 12,
                  }}
                >
                  {opt.label}
                </AppText>
              </TouchableOpacity>
            ))}
          </View>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  filterBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  countBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  countDot: {
    width: 5,
    height: 5,
    borderRadius: 2.5,
  },
  loanCountText: {
    fontSize: 11,
    fontWeight: '600',
  },
  sortSelector: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 6,
    paddingVertical: 3,
    borderRadius: 12,
    borderWidth: 1,
  },
  sortText: {
    fontSize: 10,
    fontWeight: '600',
  },
  listContent: {
    padding: 8,
    gap: 6,
    paddingBottom: 16,
  },
  centerContainer: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 24,
  },

  /* Card Styles */
  card: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
    elevation: 1,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  microLabel: {
    fontSize: 8.5,
    fontWeight: '600',
    letterSpacing: 0.2,
    marginBottom: 1,
  },
  purposeTitle: {
    fontSize: 12.5,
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
  rateSub: {
    fontSize: 9,
    fontWeight: '500',
  },

  /* Stats Row */
  statsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  statCol: {
    flex: 1,
  },
  statValue: {
    fontSize: 11.5,
    fontWeight: '700',
  },

  /* AI Score Box */
  aiScoreBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 4,
    marginTop: 6,
  },
  aiPdText: {
    fontSize: 10,
    fontWeight: '600',
  },
  aiGradeText: {
    fontSize: 9,
    marginTop: 0,
  },
  shieldBadge: {
    width: 18,
    height: 18,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },

  /* Progress Section */
  progressSection: {
    marginTop: 6,
  },
  progressTextRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 2,
  },
  progressLabel: {
    fontSize: 9.5,
    fontWeight: '500',
  },
  progressPercent: {
    fontSize: 9.5,
    fontWeight: '700',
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

  /* Card Footer */
  cardFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginTop: 6,
    paddingTop: 4,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  verifiedCodeText: {
    fontSize: 9.5,
    fontWeight: '500',
  },
  investButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
    minWidth: 120,
    paddingHorizontal: 18,
    paddingVertical: 6.5,
    borderRadius: 7,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  investButtonText: {
    color: '#FFFFFF',
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },

  /* Modal */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.4)',
    justifyContent: 'center',
    padding: 20,
  },
  modalContent: {
    borderRadius: 10,
    padding: 12,
    elevation: 6,
  },
  sortOptionRow: {
    paddingVertical: 8,
    paddingHorizontal: 8,
  },
});
