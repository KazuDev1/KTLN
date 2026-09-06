import React, { useState, useMemo, useCallback } from 'react';
import {
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { Href, useRouter } from 'expo-router';
import {
  ArrowUpRight,
  BriefcaseBusiness,
  Calendar,
  CheckCircle2,
  ChevronRight,
  CircleDollarSign,
  Clock,
  Eye,
  EyeOff,
  FileCheck,
  FileText,
  Percent,
  RefreshCw,
  Search,
  ShieldCheck,
  TrendingUp,
  UserRound,
  Wallet,
  X,
  Zap,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import {
  IosSpokesSpinner,
  SmoothRefreshHeader,
  SMOOTH_SCROLL_PROPS,
} from '@/components/ui/smooth-refresh-header';
import { GradientHeader } from '@/features/finance/components/account-screens';
import {
  ApiInvestment,
  apiErrorMessage,
  financeApi,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { typography } from '@/theme/tokens';

type FilterTab = 'ALL' | 'ACTIVE' | 'FUNDING' | 'COMPLETED';

function calcInvestmentProfit(amount: number, annualRate: number, termMonths: number): number {
  if (!amount || !termMonths || !annualRate) return 0;
  // Ước tính lợi nhuận đơn giản: Gốc * (Lãi suất năm / 12) * Số tháng
  return Math.round(amount * (annualRate / 100 / 12) * termMonths);
}

function getStatusDisplay(status: string) {
  const normalized = (status || '').toUpperCase();
  switch (normalized) {
    case 'ACTIVE':
    case 'CONFIRMED':
      return {
        label: 'Đang sinh lời',
        bg: '#10B98118',
        border: '#10B98135',
        color: '#10B981',
        icon: CheckCircle2,
      };
    case 'COMMITTED':
    case 'PENDING':
    case 'FUNDING':
      return {
        label: 'Đang huy động',
        bg: '#F59E0B18',
        border: '#F59E0B35',
        color: '#F59E0B',
        icon: Clock,
      };
    case 'COMPLETED':
    case 'REPAID':
    case 'SETTLED':
      return {
        label: 'Đã tất toán',
        bg: '#3B82F618',
        border: '#3B82F635',
        color: '#3B82F6',
        icon: FileCheck,
      };
    default:
      return {
        label: status || 'Hoạt động',
        bg: '#8B5CF618',
        border: '#8B5CF635',
        color: '#8B5CF6',
        icon: CheckCircle2,
      };
  }
}

export function PortfolioScreen() {
  const router = useRouter();
  const theme = useTheme();

  const [activeTab, setActiveTab] = useState<FilterTab>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [showBalance, setShowBalance] = useState(true);
  const [selectedContract, setSelectedContract] = useState<ApiInvestment | null>(null);

  // Tải danh sách hợp đồng / khoản đầu tư từ API
  const resource = useFinanceResource(useCallback(() => financeApi.investments(), []));
  const rawInvestments = resource.data ?? [];

  // Tổng hợp dữ liệu thống kê danh mục (Metrics)
  const stats = useMemo(() => {
    let totalInvested = 0;
    let totalExpectedProfit = 0;
    let activeContracts = 0;
    let weightedRateSum = 0;

    for (const item of rawInvestments) {
      const amt = Number(item.amount) || 0;
      const rate = Number(item.loan?.annualInterestRate) || 15.0;
      const term = item.loan?.termMonths || 12;

      totalInvested += amt;
      const profit = calcInvestmentProfit(amt, rate, term);
      totalExpectedProfit += profit;

      const normStatus = (item.status || '').toUpperCase();
      if (normStatus === 'ACTIVE' || normStatus === 'CONFIRMED' || normStatus === 'COMMITTED') {
        activeContracts++;
      }

      weightedRateSum += rate * amt;
    }

    const avgRate = totalInvested > 0 ? weightedRateSum / totalInvested : 15.0;

    return {
      totalInvested,
      totalExpectedProfit,
      activeContracts,
      totalContracts: rawInvestments.length,
      avgRate,
    };
  }, [rawInvestments]);

  // Bộ lọc danh sách theo Tab & Từ khóa tìm kiếm
  const filteredInvestments = useMemo(() => {
    return rawInvestments.filter((item) => {
      const normStatus = (item.status || '').toUpperCase();

      // Tab lọc trạng thái
      if (activeTab === 'ACTIVE') {
        if (normStatus !== 'ACTIVE' && normStatus !== 'CONFIRMED') return false;
      } else if (activeTab === 'FUNDING') {
        if (normStatus !== 'COMMITTED' && normStatus !== 'PENDING' && normStatus !== 'FUNDING') return false;
      } else if (activeTab === 'COMPLETED') {
        if (normStatus !== 'COMPLETED' && normStatus !== 'REPAID' && normStatus !== 'SETTLED') return false;
      }

      // Tìm kiếm theo từ khóa
      if (searchQuery.trim()) {
        const query = searchQuery.toLowerCase().trim();
        const refCode = (item.referenceCode || item.id || '').toLowerCase();
        const purpose = (item.loan?.purpose || '').toLowerCase();
        const borrower = (item.loan?.borrowerName || '').toLowerCase();
        const loanCode = (item.loan?.referenceCode || item.loanId || '').toLowerCase();

        return (
          refCode.includes(query) ||
          purpose.includes(query) ||
          borrower.includes(query) ||
          loanCode.includes(query)
        );
      }

      return true;
    });
  }, [rawInvestments, activeTab, searchQuery]);

  // Đếm số lượng hợp đồng cho từng Tab
  const counts = useMemo(() => {
    let active = 0;
    let funding = 0;
    let completed = 0;

    for (const item of rawInvestments) {
      const s = (item.status || '').toUpperCase();
      if (s === 'ACTIVE' || s === 'CONFIRMED') active++;
      else if (s === 'COMMITTED' || s === 'PENDING' || s === 'FUNDING') funding++;
      else if (s === 'COMPLETED' || s === 'REPAID' || s === 'SETTLED') completed++;
    }

    return {
      all: rawInvestments.length,
      active,
      funding,
      completed,
    };
  }, [rawInvestments]);

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />

      {/* Header đồng bộ phong cách với toàn app */}
      <GradientHeader
        subtitle="Quản lý hợp đồng & dòng tiền sinh lời"
        title="Danh mục đầu tư"
      />

      <ScrollView
        {...SMOOTH_SCROLL_PROPS}
        contentContainerStyle={styles.scrollContent}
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
      >
        <SmoothRefreshHeader refreshing={resource.loading} />
        {/* 1. THẺ TỔNG QUAN DANH MỤC ĐẦU TƯ (PORTFOLIO OVERVIEW CARD) */}
        <View
          style={[
            styles.overviewCard,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
            },
          ]}
        >
          {/* Hàng trên: Tiêu đề + Icon ẩn/hiện số dư */}
          <View style={styles.overviewTopRow}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
              <View style={[styles.cardIconWrapper, { backgroundColor: `${theme.primary}15` }]}>
                <Wallet color={theme.primary} size={15} />
              </View>
              <AppText color="mutedForeground" style={styles.overviewLabel} variant="caption">
                TỔNG VỐN ĐẦU TƯ
              </AppText>
            </View>

            <TouchableOpacity
              activeOpacity={0.7}
              hitSlop={8}
              onPress={() => setShowBalance(!showBalance)}
              style={styles.eyeBtn}
            >
              {showBalance ? (
                <Eye color={theme.mutedForeground} size={17} />
              ) : (
                <EyeOff color={theme.mutedForeground} size={17} />
              )}
            </TouchableOpacity>
          </View>

          {/* Giá trị tổng vốn */}
          <View style={styles.amountWrap}>
            <AppText style={[styles.mainAmount, { color: theme.foreground }]}>
              {showBalance ? formatVnd(stats.totalInvested) : '•••••••• ₫'}
            </AppText>
          </View>

          {/* Dải phân cách mờ */}
          <View style={[styles.divider, { backgroundColor: `${theme.border}70` }]} />

          {/* 3 Thông số phụ của danh mục */}
          <View style={styles.subStatsRow}>
            {/* Lợi nhuận dự kiến */}
            <View style={styles.subStatItem}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                <TrendingUp color="#10B981" size={11} />
                <AppText color="mutedForeground" style={styles.subStatLabel}>
                  Lợi nhuận dự kiến
                </AppText>
              </View>
              <AppText style={[styles.subStatValue, { color: '#10B981' }]}>
                {showBalance ? `+${formatVnd(stats.totalExpectedProfit)}` : '•••••• ₫'}
              </AppText>
            </View>

            <View style={[styles.verticalDivider, { backgroundColor: `${theme.border}70` }]} />

            {/* Hợp đồng hoạt động */}
            <View style={styles.subStatItem}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                <FileCheck color={theme.primary} size={11} />
                <AppText color="mutedForeground" style={styles.subStatLabel}>
                  Hợp đồng
                </AppText>
              </View>
              <AppText style={[styles.subStatValue, { color: theme.foreground }]}>
                {stats.activeContracts} / {stats.totalContracts} hiệu lực
              </AppText>
            </View>

            <View style={[styles.verticalDivider, { backgroundColor: `${theme.border}70` }]} />

            {/* Lãi suất bình quân */}
            <View style={styles.subStatItem}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 3 }}>
                <Percent color="#F59E0B" size={11} />
                <AppText color="mutedForeground" style={styles.subStatLabel}>
                  Lãi suất BQ
                </AppText>
              </View>
              <AppText style={[styles.subStatValue, { color: '#F59E0B' }]}>
                {stats.avgRate.toFixed(1)}%/năm
              </AppText>
            </View>
          </View>

          {/* Hai nút truy cập nhanh */}
          <View style={styles.quickActionRow}>
            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => router.push('/marketplace' as Href)}
              style={[styles.quickBtn, { backgroundColor: `${theme.primary}12`, borderColor: `${theme.primary}30` }]}
            >
              <Zap color={theme.primary} size={13} />
              <AppText style={[styles.quickBtnText, { color: theme.primary }]}>
                Đầu tư thêm
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.8}
              onPress={() => router.push('/wallet' as Href)}
              style={[styles.quickBtn, { backgroundColor: theme.input, borderColor: theme.border }]}
            >
              <CircleDollarSign color={theme.mutedForeground} size={13} />
              <AppText style={[styles.quickBtnText, { color: theme.foreground }]}>
                Tài khoản ví
              </AppText>
            </TouchableOpacity>
          </View>
        </View>

        {/* 2. THANH TÌM KIẾM & BỘ LỌC HỢP ĐỒNG */}
        <View style={styles.filterSection}>
          {/* Ô tìm kiếm */}
          <View style={[styles.searchBox, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <Search color={theme.mutedForeground} size={15} />
            <TextInput
              onChangeText={setSearchQuery}
              placeholder="Tìm theo mã hợp đồng, người vay, mục đích..."
              placeholderTextColor={theme.mutedForeground}
              style={[styles.searchInput, { color: theme.foreground }]}
              value={searchQuery}
            />
            {searchQuery ? (
              <TouchableOpacity onPress={() => setSearchQuery('')}>
                <X color={theme.mutedForeground} size={15} />
              </TouchableOpacity>
            ) : null}
          </View>

          {/* Các tab lọc trạng thái */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tabsScroll}>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => setActiveTab('ALL')}
              style={[
                styles.tabPill,
                activeTab === 'ALL'
                  ? { backgroundColor: theme.primary, borderColor: theme.primary }
                  : { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <AppText
                style={[
                  styles.tabText,
                  { color: activeTab === 'ALL' ? '#FFFFFF' : theme.mutedForeground },
                ]}
              >
                Tất cả ({counts.all})
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => setActiveTab('ACTIVE')}
              style={[
                styles.tabPill,
                activeTab === 'ACTIVE'
                  ? { backgroundColor: theme.primary, borderColor: theme.primary }
                  : { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <AppText
                style={[
                  styles.tabText,
                  { color: activeTab === 'ACTIVE' ? '#FFFFFF' : theme.mutedForeground },
                ]}
              >
                Đang sinh lời ({counts.active})
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => setActiveTab('FUNDING')}
              style={[
                styles.tabPill,
                activeTab === 'FUNDING'
                  ? { backgroundColor: theme.primary, borderColor: theme.primary }
                  : { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <AppText
                style={[
                  styles.tabText,
                  { color: activeTab === 'FUNDING' ? '#FFFFFF' : theme.mutedForeground },
                ]}
              >
                Đang gọi vốn ({counts.funding})
              </AppText>
            </TouchableOpacity>

            <TouchableOpacity
              activeOpacity={0.7}
              onPress={() => setActiveTab('COMPLETED')}
              style={[
                styles.tabPill,
                activeTab === 'COMPLETED'
                  ? { backgroundColor: theme.primary, borderColor: theme.primary }
                  : { backgroundColor: theme.surface, borderColor: theme.border },
              ]}
            >
              <AppText
                style={[
                  styles.tabText,
                  { color: activeTab === 'COMPLETED' ? '#FFFFFF' : theme.mutedForeground },
                ]}
              >
                Đã tất toán ({counts.completed})
              </AppText>
            </TouchableOpacity>
          </ScrollView>
        </View>

        {/* 3. DANH SÁCH HỢP ĐỒNG ĐẦU TƯ (CONTRACT LIST) */}
        <View style={styles.listSection}>
          <View style={styles.sectionHeaderRow}>
            <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
              Danh sách hợp đồng
            </AppText>
            <AppText color="mutedForeground" style={{ fontSize: 11 }}>
              {filteredInvestments.length} hợp đồng
            </AppText>
          </View>

          {resource.loading ? (
            <View style={styles.loadingBox}>
              <IosSpokesSpinner color={theme.primary} size={36} />
              <AppText color="mutedForeground" style={{ marginTop: 8, fontSize: 12 }}>
                Đang tải danh mục đầu tư...
              </AppText>
            </View>
          ) : resource.error ? (
            <View style={[styles.errorBox, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <AppText style={{ color: '#EF4444', fontWeight: '600', fontSize: 13 }}>
                Không thể tải danh mục đầu tư
              </AppText>
              <AppText color="mutedForeground" style={{ fontSize: 11, marginVertical: 4 }}>
                {apiErrorMessage(resource.error)}
              </AppText>
              <TouchableOpacity
                onPress={resource.reload}
                style={[styles.retryBtn, { backgroundColor: theme.primary }]}
              >
                <RefreshCw color="#FFFFFF" size={12} />
                <AppText style={{ color: '#FFFFFF', fontSize: 11, fontWeight: '700' }}>
                  Thử lại
                </AppText>
              </TouchableOpacity>
            </View>
          ) : filteredInvestments.length > 0 ? (
            filteredInvestments.map((item) => {
              const statusCfg = getStatusDisplay(item.status);
              const StatusIcon = statusCfg.icon;

              const contractNo = item.referenceCode || `IV-${item.id.slice(-6).toUpperCase()}`;
              const loanNo = item.loan?.referenceCode || (item.loanId ? `#${item.loanId.slice(-4).toUpperCase()}` : '#0020');
              const borrowerName = item.loan?.borrowerName || 'Người vay eKYC đã thẩm định';
              const purpose = item.loan?.purpose || 'Vay tiêu dùng sinh hoạt';
              const investedAmt = Number(item.amount) || 0;
              const rate = Number(item.loan?.annualInterestRate) || 15.0;
              const term = item.loan?.termMonths || 12;
              const expectedProfit = calcInvestmentProfit(investedAmt, rate, term);
              const dateStr = item.signedAt || item.createdAt ? new Date(item.signedAt || item.createdAt!).toLocaleDateString('vi-VN') : 'Mới tạo';

              return (
                <View
                  key={item.id}
                  style={[
                    styles.contractCard,
                    {
                      backgroundColor: theme.surface,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  {/* Card Header: Mã Hợp Đồng & Trạng thái */}
                  <View style={styles.contractHeader}>
                    <View style={styles.contractCodeRow}>
                      <View style={[styles.docIconWrap, { backgroundColor: `${theme.primary}15` }]}>
                        <FileText color={theme.primary} size={14} />
                      </View>
                      <View>
                        <AppText style={[styles.contractCodeText, { color: theme.foreground }]}>
                          HĐ {contractNo}
                        </AppText>
                        <AppText color="mutedForeground" style={styles.loanCodeText}>
                          Khoản vay: {loanNo}
                        </AppText>
                      </View>
                    </View>

                    {/* Badge trạng thái */}
                    <View
                      style={[
                        styles.statusBadge,
                        {
                          backgroundColor: statusCfg.bg,
                          borderColor: statusCfg.border,
                        },
                      ]}
                    >
                      <StatusIcon color={statusCfg.color} size={11} />
                      <AppText style={[styles.statusText, { color: statusCfg.color }]}>
                        {statusCfg.label}
                      </AppText>
                    </View>
                  </View>

                  {/* Thông tin Mục đích vay & Người vay */}
                  <View style={styles.loanInfoBox}>
                    <AppText numberOfLines={2} style={[styles.purposeText, { color: theme.foreground }]}>
                      {purpose}
                    </AppText>

                    <View style={styles.borrowerBadgeRow}>
                      <View style={styles.borrowerTag}>
                        <UserRound color={theme.mutedForeground} size={12} />
                        <AppText color="mutedForeground" numberOfLines={1} style={styles.borrowerName}>
                          Người vay: <AppText style={[styles.borrowerNameBold, { color: theme.foreground }]}>{borrowerName}</AppText>
                        </AppText>
                      </View>

                      <View style={styles.verifiedTag}>
                        <ShieldCheck color="#10B981" size={12} />
                        <AppText style={styles.verifiedTagText}>eKYC Hợp lệ</AppText>
                      </View>
                    </View>
                  </View>

                  {/* Khối thông số tài chính hợp đồng (4 metrics) */}
                  <View style={[styles.financialGrid, { backgroundColor: theme.input, borderColor: theme.border }]}>
                    {/* Cột 1: Vốn góp */}
                    <View style={styles.gridCol}>
                      <AppText color="mutedForeground" style={styles.gridLabel}>
                        VỐN ĐẦU TƯ
                      </AppText>
                      <AppText style={[styles.gridValue, { color: theme.primary }]}>
                        {formatVnd(investedAmt)}
                      </AppText>
                    </View>

                    {/* Cột 2: Lãi suất */}
                    <View style={styles.gridCol}>
                      <AppText color="mutedForeground" style={styles.gridLabel}>
                        LÃI SUẤT
                      </AppText>
                      <AppText style={[styles.gridValue, { color: '#F59E0B' }]}>
                        {rate.toFixed(1)}%/năm
                      </AppText>
                    </View>

                    {/* Cột 3: Kỳ hạn */}
                    <View style={styles.gridCol}>
                      <AppText color="mutedForeground" style={styles.gridLabel}>
                        KỲ HẠN
                      </AppText>
                      <AppText style={[styles.gridValue, { color: theme.foreground }]}>
                        {term} tháng
                      </AppText>
                    </View>

                    {/* Cột 4: Lợi nhuận dự kiến */}
                    <View style={[styles.gridCol, { alignItems: 'flex-end' }]}>
                      <AppText color="mutedForeground" style={styles.gridLabel}>
                        LỢI NHUẬN DỰ KIẾN
                      </AppText>
                      <AppText style={[styles.gridValue, { color: '#10B981' }]}>
                        +{formatVnd(expectedProfit)}
                      </AppText>
                    </View>
                  </View>

                  {/* Thông tin ký hợp đồng & pháp lý */}
                  <View style={styles.signatureRow}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <Calendar color={theme.mutedForeground} size={11} />
                      <AppText color="mutedForeground" style={styles.signDateText}>
                        Ngày ký: {dateStr}
                      </AppText>
                    </View>

                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                      <ShieldCheck color="#10B981" size={11} />
                      <AppText style={styles.legalNoticeText}>
                        Hợp đồng điện tử P2P có hiệu lực
                      </AppText>
                    </View>
                  </View>

                  {/* Thanh nút hành động */}
                  <View style={styles.contractActionsRow}>
                    {/* Nút Xem Hợp Đồng */}
                    <TouchableOpacity
                      activeOpacity={0.75}
                      onPress={() => setSelectedContract(item)}
                      style={[
                        styles.contractBtnSecondary,
                        {
                          backgroundColor: `${theme.primary}10`,
                          borderColor: `${theme.primary}35`,
                        },
                      ]}
                    >
                      <FileText color={theme.primary} size={13} />
                      <AppText style={[styles.contractBtnSecText, { color: theme.primary }]}>
                        Xem hợp đồng điện tử
                      </AppText>
                    </TouchableOpacity>

                    {/* Nút Chi tiết khoản đầu tư */}
                    <TouchableOpacity
                      activeOpacity={0.75}
                      onPress={() => router.push(`/investments/${item.id}` as Href)}
                      style={[
                        styles.contractBtnPrimary,
                        {
                          backgroundColor: theme.primary,
                        },
                      ]}
                    >
                      <AppText style={styles.contractBtnPriText}>
                        Chi tiết
                      </AppText>
                      <ChevronRight color="#FFFFFF" size={13} />
                    </TouchableOpacity>
                  </View>
                </View>
              );
            })
          ) : (
            /* EMPTY STATE KHI CHƯA CÓ HỢP ĐỒNG NÀO */
            <View
              style={[
                styles.emptyStateCard,
                {
                  backgroundColor: theme.surface,
                  borderColor: theme.border,
                },
              ]}
            >
              <View style={[styles.emptyIconCircle, { backgroundColor: `${theme.primary}15` }]}>
                <BriefcaseBusiness color={theme.primary} size={30} />
              </View>

              <AppText style={[styles.emptyStateTitle, { color: theme.foreground }]}>
                {searchQuery ? 'Không tìm thấy hợp đồng' : 'Chưa có hợp đồng đầu tư nào'}
              </AppText>

              <AppText color="mutedForeground" style={styles.emptyStateDesc}>
                {searchQuery
                  ? `Không có hợp đồng nào khớp với từ khóa "${searchQuery}". Hãy thử tìm kiếm với từ khóa khác.`
                  : 'Bắt đầu đầu tư vào các khoản vay P2P đã được thẩm định rủi ro kỹ lưỡng để nhận lãi suất sinh lời hấp dẫn hàng tháng.'}
              </AppText>

              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => router.push('/marketplace' as Href)}
                style={[styles.exploreMarketplaceBtn, { backgroundColor: theme.primary }]}
              >
                <Zap color="#FFFFFF" fill="#FFFFFF" size={13} />
                <AppText style={styles.exploreBtnText}>
                  KHÁM PHÁ CƠ HỘI ĐẦU TƯ NGAY
                </AppText>
              </TouchableOpacity>
            </View>
          )}
        </View>
      </ScrollView>

      {/* 4. MODAL XEM CHI TIẾT HỢP ĐỒNG ĐIỆN TỬ */}
      <Modal
        animationType="slide"
        onRequestClose={() => setSelectedContract(null)}
        transparent
        visible={!!selectedContract}
      >
        <View style={styles.modalOverlay}>
          <View style={[styles.modalCard, { backgroundColor: theme.surface }]}>
            {/* Header Modal */}
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                <View style={[styles.docIconWrap, { backgroundColor: `${theme.primary}15` }]}>
                  <FileText color={theme.primary} size={18} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={[styles.modalTitle, { color: theme.foreground }]}>
                    Hợp đồng đầu tư P2P
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 11 }}>
                    Mã: {selectedContract?.referenceCode || selectedContract?.id}
                  </AppText>
                </View>
              </View>

              <TouchableOpacity
                hitSlop={8}
                onPress={() => setSelectedContract(null)}
                style={[styles.closeModalBtn, { backgroundColor: theme.input }]}
              >
                <X color={theme.foreground} size={18} />
              </TouchableOpacity>
            </View>

            {/* Nội dung hợp đồng tóm tắt */}
            <ScrollView style={styles.modalScroll} showsVerticalScrollIndicator={false}>
              {selectedContract && (
                <View style={{ gap: 14, paddingVertical: 12 }}>
                  {/* Badge pháp lý */}
                  <View style={[styles.legalBanner, { backgroundColor: '#10B98115', borderColor: '#10B98135' }]}>
                    <ShieldCheck color="#10B981" size={16} />
                    <View style={{ flex: 1 }}>
                      <AppText style={{ color: '#10B981', fontWeight: '700', fontSize: 12 }}>
                        Hợp đồng cho vay ngang hàng hợp pháp
                      </AppText>
                      <AppText style={{ color: '#047857', fontSize: 10.5, marginTop: 1 }}>
                        Được ký kết điện tử, có giá trị pháp lý ràng buộc giữa các bên theo Luật Giao dịch Điện tử.
                      </AppText>
                    </View>
                  </View>

                  {/* Mục 1: Các bên tham gia */}
                  <View style={[styles.modalSection, { backgroundColor: theme.input, borderColor: theme.border }]}>
                    <AppText style={[styles.modalSectionTitle, { color: theme.foreground }]}>
                      1. CÁC BÊN THAM GIA HỢP ĐỒNG
                    </AppText>
                    <View style={styles.detailRow}>
                      <AppText color="mutedForeground" style={styles.detailLabel}>Bên Đầu tư (Cho vay):</AppText>
                      <AppText style={[styles.detailValue, { color: theme.foreground }]}>Nhà đầu tư đã xác thực eKYC</AppText>
                    </View>
                    <View style={styles.detailRow}>
                      <AppText color="mutedForeground" style={styles.detailLabel}>Bên Vay (Huy động):</AppText>
                      <AppText style={[styles.detailValue, { color: theme.foreground }]}>{selectedContract.loan?.borrowerName || 'Khách hàng vay vốn'}</AppText>
                    </View>
                    <View style={styles.detailRow}>
                      <AppText color="mutedForeground" style={styles.detailLabel}>Nền tảng P2P Lending:</AppText>
                      <AppText style={[styles.detailValue, { color: theme.foreground }]}>Hệ thống Kết nối P2P Lending</AppText>
                    </View>
                  </View>

                  {/* Mục 2: Điều khoản đầu tư */}
                  <View style={[styles.modalSection, { backgroundColor: theme.input, borderColor: theme.border }]}>
                    <AppText style={[styles.modalSectionTitle, { color: theme.foreground }]}>
                      2. THÔNG TIN KHOẢN ĐẦU TƯ
                    </AppText>
                    <View style={styles.detailRow}>
                      <AppText color="mutedForeground" style={styles.detailLabel}>Số tiền góp vốn:</AppText>
                      <AppText style={[styles.detailValue, { color: theme.primary, fontWeight: '800' }]}>
                        {formatVnd(Number(selectedContract.amount))}
                      </AppText>
                    </View>
                    <View style={styles.detailRow}>
                      <AppText color="mutedForeground" style={styles.detailLabel}>Lãi suất áp dụng:</AppText>
                      <AppText style={[styles.detailValue, { color: '#F59E0B', fontWeight: '700' }]}>
                        {Number(selectedContract.loan?.annualInterestRate || 15).toFixed(1)}%/năm
                      </AppText>
                    </View>
                    <View style={styles.detailRow}>
                      <AppText color="mutedForeground" style={styles.detailLabel}>Thời hạn hợp đồng:</AppText>
                      <AppText style={[styles.detailValue, { color: theme.foreground }]}>
                        {selectedContract.loan?.termMonths || 12} tháng
                      </AppText>
                    </View>
                    <View style={styles.detailRow}>
                      <AppText color="mutedForeground" style={styles.detailLabel}>Lợi nhuận ước tính:</AppText>
                      <AppText style={[styles.detailValue, { color: '#10B981', fontWeight: '700' }]}>
                        +{formatVnd(calcInvestmentProfit(Number(selectedContract.amount), Number(selectedContract.loan?.annualInterestRate || 15), selectedContract.loan?.termMonths || 12))}
                      </AppText>
                    </View>
                    <View style={styles.detailRow}>
                      <AppText color="mutedForeground" style={styles.detailLabel}>Phương thức trả nợ:</AppText>
                      <AppText style={[styles.detailValue, { color: theme.foreground }]}>Gốc và Lãi đều hàng tháng</AppText>
                    </View>
                  </View>

                  {/* Mục 3: Cam kết & Xác thực chữ ký */}
                  <View style={[styles.modalSection, { backgroundColor: theme.input, borderColor: theme.border }]}>
                    <AppText style={[styles.modalSectionTitle, { color: theme.foreground }]}>
                      3. XÁC THỰC KÝ KẾT
                    </AppText>
                    <View style={styles.detailRow}>
                      <AppText color="mutedForeground" style={styles.detailLabel}>Phương thức ký:</AppText>
                      <AppText style={[styles.detailValue, { color: theme.foreground }]}>
                        {selectedContract.signatureMethod === 'SMART_CA' ? 'Chứng thư số VNPT SmartCA' : 'Chữ ký điện tử / Chữ ký tay'}
                      </AppText>
                    </View>
                    <View style={styles.detailRow}>
                      <AppText color="mutedForeground" style={styles.detailLabel}>Thời điểm ký kết:</AppText>
                      <AppText style={[styles.detailValue, { color: theme.foreground }]}>
                        {selectedContract.signedAt ? new Date(selectedContract.signedAt).toLocaleString('vi-VN') : 'Đã xác nhận'}
                      </AppText>
                    </View>
                    <View style={styles.detailRow}>
                      <AppText color="mutedForeground" style={styles.detailLabel}>Trạng thái hợp đồng:</AppText>
                      <AppText style={[styles.detailValue, { color: '#10B981', fontWeight: '700' }]}>
                        HỢP ĐỒNG CÓ HIỆU LỰC
                      </AppText>
                    </View>
                  </View>
                </View>
              )}
            </ScrollView>

            {/* Footer Modal */}
            <View style={[styles.modalFooter, { borderTopColor: theme.border }]}>
              <TouchableOpacity
                activeOpacity={0.8}
                onPress={() => setSelectedContract(null)}
                style={[styles.closeBottomBtn, { backgroundColor: theme.primary }]}
              >
                <AppText style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 13 }}>
                  Đã hiểu và Đóng
                </AppText>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingHorizontal: 12,
    paddingTop: 10,
    paddingBottom: 36,
  },

  /* 1. Overview Card */
  overviewCard: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 2,
    marginBottom: 14,
  },
  overviewTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardIconWrapper: {
    width: 26,
    height: 26,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  overviewLabel: {
    fontSize: 10.5,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  eyeBtn: {
    padding: 4,
  },
  amountWrap: {
    marginTop: 4,
    marginBottom: 6,
  },
  mainAmount: {
    fontSize: 26,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 10,
  },
  subStatsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  subStatItem: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  subStatLabel: {
    fontSize: 9.5,
    fontWeight: '500',
  },
  subStatValue: {
    fontSize: 12,
    fontWeight: '700',
    marginTop: 1,
  },
  verticalDivider: {
    width: StyleSheet.hairlineWidth,
    height: 24,
  },
  quickActionRow: {
    flexDirection: 'row',
    gap: 10,
    marginTop: 12,
  },
  quickBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 36,
    borderRadius: 9,
    borderWidth: 1,
  },
  quickBtnText: {
    fontSize: 11.5,
    fontWeight: '700',
  },

  /* 2. Filter Section */
  filterSection: {
    marginBottom: 12,
    gap: 8,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    height: 38,
    borderRadius: 10,
    borderWidth: 1,
    paddingHorizontal: 10,
    gap: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 12,
    paddingVertical: 0,
  },
  tabsScroll: {
    gap: 8,
    paddingVertical: 2,
  },
  tabPill: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 20,
    borderWidth: 1,
  },
  tabText: {
    fontSize: 11,
    fontWeight: '600',
  },

  /* 3. List Section */
  listSection: {
    gap: 12,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  sectionTitle: {
    fontSize: 14,
    fontWeight: '700',
  },

  /* Contract Card */
  contractCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    gap: 10,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 4,
    elevation: 2,
  },
  contractHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  contractCodeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  docIconWrap: {
    width: 30,
    height: 30,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contractCodeText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  loanCodeText: {
    fontSize: 10,
    marginTop: 1,
  },
  statusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 7,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
  },
  statusText: {
    fontSize: 10,
    fontWeight: '700',
  },

  loanInfoBox: {
    gap: 5,
  },
  purposeText: {
    fontSize: 13,
    fontWeight: '700',
    lineHeight: 18,
  },
  borrowerBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  borrowerTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    flex: 1,
    marginRight: 4,
  },
  borrowerName: {
    fontSize: 11,
    flex: 1,
  },
  borrowerNameBold: {
    fontSize: 11,
    fontWeight: '600',
  },
  verifiedTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 3.5,
    backgroundColor: '#10B98118',
    paddingHorizontal: 6,
    paddingVertical: 2.5,
    borderRadius: 5,
    flexShrink: 0,
  },
  verifiedTagText: {
    color: '#10B981',
    fontSize: 10,
    fontWeight: '600',
  },

  /* Financial Grid */
  financialGrid: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 10,
  },
  gridCol: {
    gap: 2,
  },
  gridLabel: {
    fontSize: 8.5,
    fontWeight: '600',
    letterSpacing: 0.2,
  },
  gridValue: {
    fontSize: 11.5,
    fontWeight: '700',
  },

  signatureRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 2,
  },
  signDateText: {
    fontSize: 10,
  },
  legalNoticeText: {
    color: '#10B981',
    fontSize: 10,
    fontWeight: '500',
  },

  /* Action Buttons */
  contractActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginTop: 2,
  },
  contractBtnSecondary: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 5,
    height: 36,
    borderRadius: 8,
    borderWidth: 1,
  },
  contractBtnSecText: {
    fontSize: 11,
    fontWeight: '700',
  },
  contractBtnPrimary: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 3,
    height: 36,
    paddingHorizontal: 14,
    borderRadius: 8,
  },
  contractBtnPriText: {
    color: '#FFFFFF',
    fontSize: 11,
    fontWeight: '700',
  },

  /* Empty State */
  emptyStateCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 24,
    alignItems: 'center',
    gap: 10,
    marginTop: 8,
  },
  emptyIconCircle: {
    width: 60,
    height: 60,
    borderRadius: 30,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  emptyStateTitle: {
    fontSize: 15,
    fontWeight: '700',
    textAlign: 'center',
  },
  emptyStateDesc: {
    fontSize: 11.5,
    textAlign: 'center',
    lineHeight: 18,
    paddingHorizontal: 10,
  },
  exploreMarketplaceBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 42,
    borderRadius: 10,
    paddingHorizontal: 20,
    marginTop: 6,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  exploreBtnText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '700',
    letterSpacing: 0.2,
  },

  /* Loading & Error */
  loadingBox: {
    paddingVertical: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  errorBox: {
    padding: 16,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 6,
    marginTop: 6,
  },

  /* Modal */
  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '85%',
    paddingBottom: 24,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  modalTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  closeModalBtn: {
    width: 28,
    height: 28,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  modalScroll: {
    paddingHorizontal: 16,
  },
  legalBanner: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
  },
  modalSection: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 8,
  },
  modalSectionTitle: {
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  detailRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  detailLabel: {
    fontSize: 11,
  },
  detailValue: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  modalFooter: {
    paddingHorizontal: 16,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  closeBottomBtn: {
    height: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
