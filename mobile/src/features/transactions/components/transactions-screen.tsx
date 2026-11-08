import { modernBankingColors } from '@/theme/tokens';
import React, { useCallback, useMemo, useState } from 'react';
import { useFocusEffect } from 'expo-router';
import {
  RefreshControl,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { ArrowDownToLine, ArrowUpFromLine, CircleDollarSign, Landmark, PiggyBank, ReceiptText } from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { GradientHeader } from '@/features/finance/components/account-screens';
import { formatLocaleDateTime, formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';
import {
  apiErrorMessage,
  financeApi,
  useFinanceResource,
  type ApiPayment,
} from '@/features/finance/api/finance.api';
import {
  IosSpokesSpinner,
  SmoothRefreshHeader,
  SMOOTH_SCROLL_PROPS,
} from '@/components/ui/smooth-refresh-header';

type FilterType = 'all' | 'repayment' | 'disbursement' | 'investment' | 'wallet';

function getTransactionMeta(tx: ApiPayment, theme: any) {
  const t = (tx.type || '').toUpperCase();
  const s = (tx.status || '').toUpperCase();
  const numAmount = Number(tx.amount) || 0;

  let title = 'Giao dịch thanh toán';
  let category = 'Giao dịch';
  let isPositive = false;
  let IconComponent = CircleDollarSign;
  let iconColor = theme.primary;
  let iconBg = `${theme.primary}15`;

  if (t === 'REPAYMENT') {
    const isPayoff = tx.repaymentMode === 'FULL_PAYOFF';
    title = isPayoff ? 'Tất toán khoản vay' : 'Thanh toán khoản vay';
    category = isPayoff ? 'Tất toán' : 'Trả nợ';
    isPositive = false;
    IconComponent = ReceiptText;
    iconColor = modernBankingColors.warning;
    iconBg = modernBankingColors.warningBackground;
  } else if (t === 'SETTLEMENT') {
    title = 'Tất toán khoản vay';
    category = 'Tất toán';
    isPositive = false;
    IconComponent = ReceiptText;
    iconColor = modernBankingColors.success;
    iconBg = modernBankingColors.successBackground;
  } else if (t === 'PENALTY') {
    title = 'Phí phạt trễ hạn';
    category = 'Phí phạt';
    isPositive = false;
    IconComponent = ReceiptText;
    iconColor = modernBankingColors.error;
    iconBg = modernBankingColors.errorBackground;
  } else if (t.includes('DISBURSE')) {
    title = 'Giải ngân khoản vay';
    category = 'Vay vốn';
    isPositive = true;
    IconComponent = PiggyBank;
    iconColor = modernBankingColors.primary;
    iconBg = modernBankingColors.primaryLight;
  } else if (t.includes('RETURN')) {
    title = 'Thu hồi vốn & lãi đầu tư';
    category = 'Lợi nhuận';
    isPositive = true;
    IconComponent = ArrowDownToLine;
    iconColor = modernBankingColors.success;
    iconBg = modernBankingColors.successBackground;
  } else if (t.includes('INVEST')) {
    title = 'Đầu tư khoản vay';
    category = 'Đầu tư';
    isPositive = false;
    IconComponent = ArrowUpFromLine;
    iconColor = '#8B5CF6';
    iconBg = '#EDE9FE';
  } else if (t === 'DEPOSIT') {
    title = 'Nạp tiền vào ví';
    category = 'Nạp tiền';
    isPositive = true;
    IconComponent = ArrowDownToLine;
    iconColor = modernBankingColors.success;
    iconBg = modernBankingColors.successBackground;
  } else if (t.includes('WITHDRAW')) {
    title = 'Rút tiền về ngân hàng';
    category = 'Rút tiền';
    isPositive = false;
    IconComponent = ArrowUpFromLine;
    iconColor = modernBankingColors.textSecondary;
    iconBg = modernBankingColors.surfaceSecondary;
  }

  let statusText = 'Đang xử lý';
  let statusColor: string = modernBankingColors.warning;
  let statusBg: string = modernBankingColors.warningBackground;
  if (s === 'COMPLETED' || s === 'SUCCESS') {
    statusText = 'Thành công';
    statusColor = modernBankingColors.success;
    statusBg = modernBankingColors.successBackground;
  } else if (s === 'FAILED' || s === 'REJECTED') {
    statusText = 'Thất bại';
    statusColor = modernBankingColors.error;
    statusBg = modernBankingColors.errorBackground;
  } else if (s === 'REVERSED') {
    statusText = 'Đã hoàn tác';
    statusColor = modernBankingColors.textSecondary;
    statusBg = modernBankingColors.surfaceSecondary;
  }

  return {
    title,
    category,
    isPositive,
    IconComponent,
    iconColor,
    iconBg,
    statusText,
    statusColor,
    statusBg,
    numAmount,
  };
}

export function TransactionsScreen() {
  const theme = useTheme();
  const { locale } = useI18n();
  const [activeFilter, setActiveFilter] = useState<FilterType>('all');
  const [refreshing, setRefreshing] = useState(false);

  const paymentsResource = useFinanceResource(useCallback(() => financeApi.payments(), []));
  const bankAccountsResource = useFinanceResource(useCallback(() => financeApi.bankAccounts(), []));

  useFocusEffect(useCallback(() => {
    void Promise.all([paymentsResource.reload(), bankAccountsResource.reload()]);
  }, [paymentsResource.reload, bankAccountsResource.reload]));

  const activeAccount = useMemo(() => {
    const accounts = bankAccountsResource.data?.accounts ?? [];
    return accounts.find((a) => a.isDefault && a.status.toUpperCase() === 'ACTIVE') ?? accounts[0] ?? null;
  }, [bankAccountsResource.data]);

  const onRefresh = useCallback(async () => {
    setRefreshing(true);
    await Promise.all([
      paymentsResource.reload(),
      bankAccountsResource.reload(),
    ]);
    setRefreshing(false);
  }, [paymentsResource, bankAccountsResource]);

  const rawTransactions = paymentsResource.data ?? [];

  const filteredTransactions = useMemo(() => {
    if (activeFilter === 'all') return rawTransactions;
    return rawTransactions.filter((tx) => {
      const t = (tx.type || '').toUpperCase();
      if (activeFilter === 'repayment') {
        return t === 'REPAYMENT' || t === 'SETTLEMENT' || t === 'PENALTY';
      }
      if (activeFilter === 'disbursement') {
        return t.includes('DISBURSE');
      }
      if (activeFilter === 'investment') {
        return t.includes('INVEST') || t.includes('RETURN');
      }
      if (activeFilter === 'wallet') {
        return t === 'DEPOSIT' || t.includes('WITHDRAW');
      }
      return true;
    });
  }, [rawTransactions, activeFilter]);

  const filters: { key: FilterType; label: string }[] = [
    { key: 'all', label: 'Tất cả' },
    { key: 'repayment', label: 'Trả nợ' },
    { key: 'disbursement', label: 'Giải ngân' },
    { key: 'investment', label: 'Đầu tư' },
    { key: 'wallet', label: 'Nạp / Rút' },
  ];

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />
      <GradientHeader
        subtitle="Lịch sử giao dịch ví và khoản vay từ hệ thống"
        title="Quản lý giao dịch"
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        refreshControl={
          <RefreshControl
            colors={['transparent']}
            onRefresh={onRefresh}
            progressBackgroundColor="transparent"
            refreshing={refreshing}
            tintColor="transparent"
          />
        }
        style={{ flex: 1 }}
        {...SMOOTH_SCROLL_PROPS}
      >
        <SmoothRefreshHeader refreshing={refreshing || paymentsResource.loading} />

        {activeAccount ? (
          <View style={[styles.balanceCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={styles.balanceHeader}>
              <View style={styles.balanceLeft}>
                <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>
                  SỐ DƯ KHẢ DỤNG TÀI KHOẢN
                </AppText>
                <AppText style={[styles.balanceAmount, { color: theme.foreground }]}>
                  {formatVnd(activeAccount.availableBalance ?? 0, locale)}
                </AppText>
              </View>
              <View style={[styles.accountBadge, { backgroundColor: `${theme.primary}12` }]}>
                <Landmark color={theme.primary} size={13} />
                <AppText style={[styles.accountBadgeText, { color: theme.primary }]}>
                  {activeAccount.bankName}
                </AppText>
              </View>
            </View>

            <View style={[styles.balanceFooter, { borderTopColor: `${theme.border}60` }]}>
              <AppText style={[styles.accountNoText, { color: theme.mutedForeground }]}>
                STK: {activeAccount.accountNoMasked || '—'}
              </AppText>
              <AppText style={[styles.txCountText, { color: theme.mutedForeground }]}>
                {rawTransactions.length} giao dịch
              </AppText>
            </View>
          </View>
        ) : null}

        <ScrollView
          contentContainerStyle={styles.filterScroll}
          horizontal
          showsHorizontalScrollIndicator={false}
        >
          {filters.map((f) => {
            const active = activeFilter === f.key;
            return (
              <TouchableOpacity
                activeOpacity={0.75}
                key={f.key}
                onPress={() => setActiveFilter(f.key)}
                style={[
                  styles.filterChip,
                  {
                    backgroundColor: active ? theme.primary : theme.surface,
                    borderColor: active ? theme.primary : theme.border,
                  },
                ]}
              >
                <AppText
                  style={[
                    styles.filterChipText,
                    {
                      color: active ? modernBankingColors.white : theme.mutedForeground,
                      fontWeight: active ? '700' : '500',
                    },
                  ]}
                >
                  {f.label}
                </AppText>
              </TouchableOpacity>
            );
          })}
        </ScrollView>

        {paymentsResource.error ? (
          <View
            style={[
              styles.errorCard,
              { backgroundColor: `${theme.destructive}12`, borderColor: `${theme.destructive}30` },
            ]}
          >
            <AppText style={[styles.errorText, { color: theme.destructive }]}>
              {apiErrorMessage(paymentsResource.error)}
            </AppText>
            <TouchableOpacity
              activeOpacity={0.7}
              onPress={paymentsResource.reload}
              style={[styles.retryButton, { backgroundColor: theme.destructive }]}
            >
              <AppText style={styles.retryButtonText}>Thử lại</AppText>
            </TouchableOpacity>
          </View>
        ) : null}

        {paymentsResource.loading && !refreshing && rawTransactions.length === 0 ? (
          <View style={styles.loadingBox}>
            <IosSpokesSpinner size={32} />
            <AppText style={[styles.loadingText, { color: theme.mutedForeground }]}>
              Đang tải lịch sử giao dịch...
            </AppText>
          </View>
        ) : null}

        {!paymentsResource.loading && filteredTransactions.length === 0 ? (
          <View style={[styles.emptyCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            <View style={[styles.emptyIconBox, { backgroundColor: `${theme.primary}10` }]}>
              <ReceiptText color={theme.primary} size={36} />
            </View>
            <AppText style={[styles.emptyTitle, { color: theme.foreground }]}>
              Chưa có giao dịch nào
            </AppText>
            <AppText style={[styles.emptyDesc, { color: theme.mutedForeground }]}>
              Lịch sử các giao dịch thanh toán khoản vay, nạp rút hoặc giải ngân từ hệ thống sẽ hiển thị tại đây khi phát sinh giao dịch thực tế.
            </AppText>
          </View>
        ) : (
          <View style={[styles.txListCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
            {filteredTransactions.map((tx, index) => {
              const meta = getTransactionMeta(tx, theme);
              const timeString = formatLocaleDateTime(tx.createdAt, locale);

              const isLast = index === filteredTransactions.length - 1;

              return (
                <View
                  key={tx.id || index}
                  style={[
                    styles.txRow,
                    !isLast && { borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: `${theme.border}70` },
                  ]}
                >
                  <View style={[styles.txIconBox, { backgroundColor: meta.iconBg }]}>
                    <meta.IconComponent color={meta.iconColor} size={18} />
                  </View>

                  <View style={styles.txInfoCol}>
                    <View style={styles.txHeaderRow}>
                      <AppText numberOfLines={1} style={[styles.txTitle, { color: theme.foreground }]}>
                        {meta.title}
                      </AppText>
                      <AppText
                        style={[
                          styles.txAmount,
                          { color: meta.isPositive ? modernBankingColors.success : theme.foreground },
                        ]}
                      >
                        {meta.isPositive ? '+' : '-'}
                        {formatVnd(meta.numAmount, locale)}
                      </AppText>
                    </View>

                    <View style={styles.txMetaRow}>
                      <AppText style={[styles.txTime, { color: theme.mutedForeground }]}>
                        {timeString}
                      </AppText>

                      <View style={styles.txBadgesRight}>
                        <View style={[styles.statusPill, { backgroundColor: meta.statusBg }]}>
                          <AppText style={[styles.statusPillText, { color: meta.statusColor }]}>
                            {meta.statusText}
                          </AppText>
                        </View>
                        <View style={[styles.categoryPill, { backgroundColor: theme.input }]}>
                          <AppText style={[styles.categoryPillText, { color: theme.mutedForeground }]}>
                            {meta.category}
                          </AppText>
                        </View>
                      </View>
                    </View>
                    {tx.type === 'INVESTOR_RETURN' && (
                      <AppText color="mutedForeground" style={{ marginTop: 6, fontSize: 12 }}>
                        Gốc được hoàn trả: {formatVnd(Number(tx.principalAmount ?? 0), locale)}
                        {'\n'}Lãi nhận: {formatVnd(Number(tx.interestAmount ?? 0), locale)}
                        {'\n'}Phí tất toán sớm được phân bổ: {formatVnd(Number(tx.earlySettlementFeeAmount ?? 0), locale)}
                        {'\n'}Tổng nhận: {formatVnd(Number(tx.amount), locale)}
                      </AppText>
                    )}
                  </View>
                </View>
              );
            })}
          </View>
        )}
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
    gap: 8,
    paddingBottom: 32,
  },

  balanceCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 12,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.04,
    shadowRadius: 3,
    elevation: 1,
  },
  balanceHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-start',
  },
  balanceLeft: {
    flex: 1,
  },
  microLabel: {
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 0.3,
    marginBottom: 4,
  },
  balanceAmount: {
    fontSize: 22,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  accountBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 8,
    paddingVertical: 4,
    borderRadius: 8,
  },
  accountBadgeText: {
    fontSize: 11,
    fontWeight: '700',
  },
  balanceFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 10,
    marginTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  accountNoText: {
    fontSize: 11,
    fontWeight: '500',
  },
  txCountText: {
    fontSize: 11,
    fontWeight: '600',
  },

  filterScroll: {
    flexDirection: 'row',
    gap: 6,
    paddingVertical: 2,
  },
  filterChip: {
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 18,
    borderWidth: 1,
  },
  filterChipText: {
    fontSize: 11.5,
  },

  txListCard: {
    borderRadius: 14,
    borderWidth: 1,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
    elevation: 1,
  },
  txRow: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 12,
    paddingVertical: 12,
    gap: 8,
  },
  txIconBox: {
    width: 38,
    height: 38,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  txInfoCol: {
    flex: 1,
    gap: 4,
  },
  txHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  txTitle: {
    fontSize: 13,
    fontWeight: '700',
    flex: 1,
    marginRight: 8,
  },
  txAmount: {
    fontSize: 13,
    fontWeight: '700',
  },
  txMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  txTime: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  txBadgesRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  statusPill: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 4,
  },
  statusPillText: {
    fontSize: 9.5,
    fontWeight: '700',
  },
  categoryPill: {
    paddingHorizontal: 6,
    paddingVertical: 1.5,
    borderRadius: 4,
  },
  categoryPillText: {
    fontSize: 9.5,
    fontWeight: '600',
  },

  emptyCard: {
    borderRadius: 14,
    borderWidth: 1,
    padding: 32,
    alignItems: 'center',
    gap: 8,
  },
  emptyIconBox: {
    width: 64,
    height: 64,
    borderRadius: 32,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  emptyDesc: {
    fontSize: 12,
    textAlign: 'center',
    lineHeight: 18,
    maxWidth: 280,
  },

  loadingBox: {
    paddingVertical: 48,
    alignItems: 'center',
    gap: 8,
  },
  loadingText: {
    fontSize: 12.5,
  },

  errorCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    alignItems: 'center',
    gap: 8,
  },
  errorText: {
    fontSize: 12.5,
    textAlign: 'center',
  },
  retryButton: {
    paddingHorizontal: 14,
    paddingVertical: 6,
    borderRadius: 6,
  },
  retryButtonText: {
    color: modernBankingColors.white,
    fontSize: 12,
    fontWeight: '700',
  },
});
