import { cardLayout, modernBankingColors } from '@/theme/tokens';
import { useCallback, useMemo, useState } from 'react';
import {
Modal,
Pressable,
ScrollView,
StyleSheet,
TouchableOpacity,
View,
} from 'react-native';
import { useFocusEffect, useLocalSearchParams, useRouter } from 'expo-router';
import { hasSigningAgreement, signingRoute } from '@/features/finance/utils/contract-signing';
import { StatusBar } from 'expo-status-bar';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import { CheckCircle2, ChevronRight, Clock, FileText, RefreshCw, ShieldCheck, TrendingUp, UserRound, Wallet, X } from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { GradientHeader } from '@/components/navigation/app-header';
import {
apiErrorMessage,
financeApi,
useFinanceResource,
} from '@/features/finance/api/finance.api';
import { formatLocaleDate, formatLocaleDateTime, formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n/i18n-provider';

export function InvestmentDetailScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { isDark } = useAppTheme();
  const { locale, t } = useI18n();
  const insets = useSafeAreaInsets();
  const { id } = useLocalSearchParams<{ id: string }>();

  const [contractModalVisible, setContractModalVisible] = useState(false);
  const [settlementOptionsVisible, setSettlementOptionsVisible] = useState(false);

  const resource = useFinanceResource(financeApi.investments, { autoLoad: false });
  useFocusEffect(resource.reload);
  const investment = useMemo(() => {
    return resource.data?.find((item) => item.id === id) ?? null;
  }, [resource.data, id]);

  const parsedAmount = Number(investment?.investedPrincipal ?? investment?.amount);
  const amount = Number.isSafeInteger(parsedAmount) && parsedAmount > 0 ? parsedAmount : null;
  const parsedRate = Number(investment?.loan?.annualInterestRate);
  const rate = Number.isFinite(parsedRate) && parsedRate >= 0 ? parsedRate : null;
  const parsedTermMonths = Number(investment?.loan?.termMonths);
  const termMonths = Number.isSafeInteger(parsedTermMonths) && parsedTermMonths > 0 ? parsedTermMonths : null;
  const principalReturned = Number(investment?.principalReturned) || 0;
  const interestReceived = Number(investment?.interestReceived) || 0;
  const totalReceived = Number(investment?.totalCashReceived ?? investment?.totalReceived) || 0;
  const refundedAmount = Number(investment?.refundedAmount) || 0;
  const isRefundPending = investment?.refundState === 'PENDING';
  const isRefundReconciliation = investment?.refundState === 'RECONCILIATION_REQUIRED';
  const isRefunded = investment?.refundState === 'REFUNDED';
  const fundingExpired = investment?.loan?.cancellationReason === 'FUNDING_EXPIRED';
  const outstandingPrincipal = Number(investment?.outstandingPrincipal) || 0;
  const settlementPreview = useFinanceResource(useCallback(() => id ? financeApi.investorSettlementPreview(id) : Promise.resolve(null), [id]));
  const expectedInterest = Number(investment?.expectedInterest) || 0;
  const canRequestExit = investment?.status === 'ACTIVE' && investment.loan?.status === 'ACTIVE' && outstandingPrincipal > 0;
  const canProposeSettlement = settlementPreview.data?.canCreateRequest === true;
  const settlementDisabledReason = settlementPreview.data?.ineligibleReason ?? (settlementPreview.error ? apiErrorMessage(settlementPreview.error) : outstandingPrincipal <= 0
    ? 'Vị thế không còn dư nợ gốc thuộc sở hữu của bạn.'
    : !['ACTIVE', 'CONFIRMED'].includes(investment?.status ?? '')
      ? 'Chỉ vị thế hiện tại đang hoạt động mới có thể đề nghị tất toán.'
      : 'Đang kiểm tra điều kiện gửi đề nghị.');
  const repayments = investment?.repayments ?? [];
  const loanAmount = Number(investment?.loan?.amount);
  const loanAmountText = Number.isSafeInteger(loanAmount) && loanAmount > 0
    ? formatVnd(loanAmount, locale)
      : amount === null
      ? t('ui.common.unknown')
      : formatVnd(amount, locale);

  const contractNo = investment?.referenceCode || (investment?.id ? `IV-${investment.id.slice(-6).toUpperCase()}` : '');
  const loanNo = investment?.loan?.referenceCode || (investment?.loanId ? `#${investment.loanId.slice(-4).toUpperCase()}` : '—');
  const borrowerName = investment?.loan?.borrowerName || t('ui.common.unknown');
  const purpose = investment?.loan?.purpose || t('ui.common.unknown');
  const acceptedDate = investment?.acceptedAt || investment?.signedAt || investment?.createdAt
    ? formatLocaleDate(investment.acceptedAt || investment.signedAt || investment.createdAt, locale)
    : t('ui.investor.newlyCreated');

  const deferredSigning = investment?.loan?.contractFlowVersion === 2;
  const signingPending = deferredSigning && investment?.loan?.signingStatus === 'PENDING';
  const viewFinalAgreement = () => {
    if (!investment?.loanId) return;
    if (deferredSigning) return router.push(signingRoute(investment.loanId));
    const finalAgreementAvailable = ['FUNDED', 'ACTIVE', 'OVERDUE', 'COMPLETED'].includes(
      investment.loan?.status ?? '',
    );
    router.push({
      pathname: '/(app)/loans/contract-viewer',
      params: {
        ...(finalAgreementAvailable ? { final: 'true' } : {}),
        loanId: investment.loanId,
        role: 'investor',
      },
    });
  };

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <GradientHeader
        onBack={() => router.back()}
        subtitle={t('ui.investor.contractCodeSubtitle', { code: contractNo || id })}
        title={t('ui.investor.contractDetailTitle')}
      />

      {resource.loading ? (
        <View style={styles.centerBox}>
          <AppText color="mutedForeground" style={{ fontSize: 14 }}>
            {t('ui.investor.loadingContract')}
          </AppText>
        </View>
      ) : resource.error ? (
        <View style={styles.centerBox}>
          <AppText style={{ color: modernBankingColors.error, fontSize: 14, fontWeight: '600' }}>
            {t('ui.investor.contractLoadError')}
          </AppText>
          <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 4 }}>
            {apiErrorMessage(resource.error)}
          </AppText>
          <TouchableOpacity
            onPress={resource.reload}
            style={[styles.retryBtn, { backgroundColor: theme.primary }]}
          >
            <RefreshCw color={modernBankingColors.white} size={13} />
            <AppText style={{ color: modernBankingColors.white, fontSize: 13, fontWeight: '700' }}>
              {t('ui.common.retry')}
            </AppText>
          </TouchableOpacity>
        </View>
      ) : !investment ? (
        <View style={styles.centerBox}>
          <FileText color={theme.mutedForeground} size={40} />
          <AppText style={{ color: theme.foreground, fontSize: 14, fontWeight: '700', marginTop: 12 }}>
            {t('ui.investor.contractNotFound')}
          </AppText>
          <AppText color="mutedForeground" style={{ fontSize: 13, textAlign: 'center', marginTop: 4 }}>
            {t('ui.investor.contractNotFoundMessage')}
          </AppText>
          <TouchableOpacity
            onPress={() => router.replace('/portfolio')}
            style={[styles.retryBtn, { backgroundColor: theme.primary, marginTop: 16 }]}
          >
            <AppText style={{ color: modernBankingColors.white, fontSize: 14, fontWeight: '700' }}>
              {t('ui.investor.backToPortfolio')}
            </AppText>
          </TouchableOpacity>
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={[
            styles.scrollContent,
            { paddingBottom: Math.max(insets.bottom, 16) + 32 },
          ]}
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.mainCard, { backgroundColor: theme.surface, borderColor: theme.border, borderBottomColor: isDark ? '#374151' : modernBankingColors.border }]}>
            <View style={styles.contractCodeBadgeRow}>
              <View style={[styles.iconWrap, { backgroundColor: `${theme.primary}15` }]}>
                <FileText color={theme.primary} size={15} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={[styles.contractCodeTitle, { color: theme.foreground }]}>
                  {t('ui.investor.contractTitle', { code: contractNo })}
                </AppText>
                <AppText color="mutedForeground" style={{ fontSize: 13 }}>
                  {t('ui.investor.linkedLoan', { code: loanNo })}
                </AppText>
              </View>

              <View style={styles.activeStatusTag}>
                <CheckCircle2 color={modernBankingColors.success} size={11} />
                <AppText style={styles.activeStatusText}>
                  {isRefunded ? 'Đã hoàn tiền' : isRefundReconciliation ? 'Đang xử lý đối soát' : isRefundPending ? 'Đang hoàn tiền' : signingPending ? t('signing.unsigned') : investment.status}
                </AppText>
              </View>
            </View>

            <View style={[styles.divider, { backgroundColor: `${theme.border}70` }]} />

            <View style={styles.amountDisplaySection}>
              <AppText color="mutedForeground" style={styles.amountSmallLabel}>
                {t('ui.investor.investedAmount')}
              </AppText>
              <AppText style={[styles.bigAmountText, { color: theme.primary }]}>
                {amount === null ? '—' : formatVnd(amount, locale)}
              </AppText>
            </View>

            <View style={[styles.metricsStrip, { backgroundColor: theme.input, borderColor: theme.border }]}>
              <View style={styles.metricCol}>
                <AppText color="mutedForeground" style={styles.metricLabel}>{t('ui.investor.interestRate')}</AppText>
                <AppText style={[styles.metricVal, { color: modernBankingColors.warning }]}>{rate === null ? t('ui.common.unknown') : t('ui.investor.annualRate', { rate: rate.toFixed(1) })}</AppText>
              </View>
              <View style={[styles.metricSep, { backgroundColor: `${theme.border}70` }]} />
              <View style={styles.metricCol}>
                <AppText color="mutedForeground" style={styles.metricLabel}>{t('ui.investor.term')}</AppText>
                <AppText style={[styles.metricVal, { color: theme.foreground }]}>{termMonths === null ? t('ui.common.unknown') : `${termMonths} ${t('ui.common.months')}`}</AppText>
              </View>
              <View style={[styles.metricSep, { backgroundColor: `${theme.border}70` }]} />
              <View style={styles.metricCol}>
                <AppText color="mutedForeground" style={styles.metricLabel}>{t('ui.investor.interestReceived').toUpperCase()}</AppText>
                <AppText style={[styles.metricVal, { color: modernBankingColors.success }]}>+{formatVnd(interestReceived, locale)}</AppText>
              </View>
            </View>
          </View>

          {fundingExpired || isRefundPending || isRefundReconciliation || isRefunded ? (
            <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border, borderBottomColor: isDark ? '#374151' : modernBankingColors.border }]}>
              <View style={styles.cardHeader}>
                <View style={[styles.iconWrap, { backgroundColor: isRefundReconciliation ? modernBankingColors.warningBackground : modernBankingColors.successBackground }]}>
                  {isRefunded ? <CheckCircle2 color={modernBankingColors.success} size={15} /> : <RefreshCw color={isRefundReconciliation ? modernBankingColors.warning : theme.primary} size={15} />}
                </View>
                <AppText style={[styles.cardTitle, { color: theme.foreground }]}>
                  {fundingExpired ? 'Khoản vay không gọi đủ vốn' : isRefunded ? 'Đã hoàn tiền đầu tư' : isRefundReconciliation ? 'Đang xử lý đối soát' : 'Đang hoàn tiền'}
                </AppText>
              </View>
              <View style={[styles.divider, { backgroundColor: `${theme.border}70` }]} />
              {fundingExpired ? (
                <AppText color="mutedForeground" style={styles.cashflowLabel}>
                  Khoản vay hết thời hạn gọi vốn; tiền đầu tư được hoàn về tài khoản tiết kiệm của bạn.
                </AppText>
              ) : null}
              <View style={styles.cashflowRow}>
                <AppText color="mutedForeground" style={styles.cashflowLabel}>Số tiền hoàn</AppText>
                <AppText style={[styles.cashflowVal, { color: isRefunded ? modernBankingColors.success : theme.foreground, fontWeight: '700' }]}>
                  {formatVnd(refundedAmount || (isRefundPending || isRefundReconciliation ? amount ?? 0 : 0), locale)}
                </AppText>
              </View>
              {isRefunded && investment.refundedAt ? (
                <View style={styles.cashflowRow}>
                  <AppText color="mutedForeground" style={styles.cashflowLabel}>Ngày hoàn</AppText>
                  <AppText style={[styles.cashflowVal, { color: theme.foreground }]}>{formatLocaleDate(investment.refundedAt, locale)}</AppText>
                </View>
              ) : null}
              {investment.refundMovementId ? (
                <View style={styles.cashflowRow}>
                  <AppText color="mutedForeground" style={styles.cashflowLabel}>Mã giao dịch hoàn</AppText>
                  <AppText style={[styles.cashflowVal, { color: theme.foreground }]}>{investment.refundMovementId}</AppText>
                </View>
              ) : null}
            </View>
          ) : null}

          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border, borderBottomColor: isDark ? '#374151' : modernBankingColors.border }]}>
            <View style={styles.cardHeader}>
              <View style={[styles.iconWrap, { backgroundColor: modernBankingColors.successBackground }]}>
                <TrendingUp color={modernBankingColors.success} size={15} />
              </View>
              <AppText style={[styles.cardTitle, { color: theme.foreground }]}>
                {t('ui.investor.actualCashflow')}
              </AppText>
            </View>

            <View style={[styles.divider, { backgroundColor: `${theme.border}70` }]} />

            <View style={styles.cashflowRow}>
              <AppText color="mutedForeground" style={styles.cashflowLabel}>{t('ui.investor.initialPrincipal')}</AppText>
                <AppText style={[styles.cashflowVal, { color: theme.foreground }]}>{amount === null ? '—' : formatVnd(amount, locale)}</AppText>
            </View>
            <View style={styles.cashflowRow}>
              <AppText color="mutedForeground" style={styles.cashflowLabel}>{t('ui.investor.principalReturned')}</AppText>
                <AppText style={[styles.cashflowVal, { color: modernBankingColors.success, fontWeight: '700' }]}>+{formatVnd(principalReturned, locale)}</AppText>
            </View>
            <View style={styles.cashflowRow}>
              <AppText color="mutedForeground" style={styles.cashflowLabel}>{t('ui.investor.interestReceived')}</AppText>
                <AppText style={[styles.cashflowVal, { color: modernBankingColors.success, fontWeight: '700' }]}>+{formatVnd(interestReceived, locale)}</AppText>
            </View>
            <View style={styles.cashflowRow}>
              <AppText color="mutedForeground" style={styles.cashflowLabel}>Tổng tiền đã nhận (gồm chuyển nhượng)</AppText>
                <AppText style={[styles.cashflowVal, { color: theme.primary, fontWeight: '800' }]}>{formatVnd(totalReceived, locale)}</AppText>
            </View>
            <View style={styles.cashflowRow}>
              <AppText color="mutedForeground" style={styles.cashflowLabel}>{t('ui.investor.outstandingPrincipal')}</AppText>
                <AppText style={[styles.cashflowVal, { color: modernBankingColors.warning, fontWeight: '700' }]}>{formatVnd(outstandingPrincipal, locale)}</AppText>
            </View>
          </View>

          {investment?.status === 'TRANSFERRED' ? <View style={[styles.card, { backgroundColor: theme.surface }]}>
            <AppText variant="bodyStrong">Đã chuyển nhượng</AppText>
            <AppText>Gốc đã chuyển: {formatVnd(Number(investment.transferredPrincipal) || 0, locale)}</AppText>
            <AppText>Tiền bán đã nhận: {formatVnd(Number(investment.transferSaleProceeds) || 0, locale)}</AppText>
            <AppText>Ngày chuyển: {investment.transferDate ? new Date(investment.transferDate).toLocaleDateString(locale) : '—'}</AppText>
          </View> : null}
          {investment?.investmentSource === 'SECONDARY_TRANSFER' ? <AppText color="mutedForeground">Vị thế mua qua chuyển nhượng · Giá vốn {amount === null ? '—' : formatVnd(amount, locale)}</AppText> : null}

          {investment ? (
            <TouchableOpacity
              activeOpacity={0.82}
              onPress={() => setSettlementOptionsVisible(true)}
              style={[styles.card, { backgroundColor: `${theme.primary}0D`, borderBottomColor: `${theme.primary}45`, borderColor: `${theme.primary}45`, borderWidth: 1 }]}
            >
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 10 }}>
                <Wallet color={theme.primary} size={18} />
                <View style={{ flex: 1 }}>
                  <AppText style={{ color: theme.primary, fontWeight: '800', fontSize: 14 }}>Kết thúc đầu tư sớm</AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 3 }}>Chọn chuyển nhượng hoặc đề nghị người vay tất toán</AppText>
                </View>
                <ChevronRight color={theme.primary} size={17} />
              </View>
            </TouchableOpacity>
          ) : investment ? <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border, opacity: 0.75 }]}>
            <AppText style={{ color: theme.mutedForeground, fontWeight: '800', fontSize: 14 }}>Kết thúc đầu tư sớm · chưa khả dụng</AppText>
            <AppText color="mutedForeground" style={{ fontSize: 13, marginTop: 4 }}>{settlementDisabledReason}</AppText>
          </View> : null}

          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border, borderBottomColor: isDark ? '#374151' : modernBankingColors.border }]}>
            <View style={styles.cardHeader}>
              <View style={[styles.iconWrap, { backgroundColor: `${theme.primary}15` }]}>
                <Clock color={theme.primary} size={15} />
              </View>
              <AppText style={[styles.cardTitle, { color: theme.foreground }]}>{t('ui.investor.repaymentHistory')}</AppText>
            </View>

            <View style={[styles.divider, { backgroundColor: `${theme.border}70` }]} />
            {repayments.length === 0 ? (
              <AppText color="mutedForeground" style={styles.cashflowLabel}>
                {t('ui.investor.noRepayment')}
              </AppText>
            ) : (
              repayments.map((repayment) => (
                <View key={repayment.id} style={styles.repaymentRow}>
                  <View style={{ flex: 1, gap: 2 }}>
                    <AppText style={[styles.repaymentDate, { color: theme.foreground }]}>
                      {formatLocaleDate(repayment.completedAt || repayment.createdAt, locale)}
                    </AppText>
                    <AppText color="mutedForeground" style={styles.repaymentBreakdown}>
                      {t('ui.investor.principalShort', { amount: formatVnd(repayment.principalAmount, locale) })} · {t('ui.investor.interestShort', { amount: formatVnd(repayment.interestAmount, locale) })}
                      {'\n'}Phí trả nợ trước hạn được phân bổ: {formatVnd(repayment.earlySettlementFeeAmount ?? 0, locale)}
                      {'\n'}Tổng nhận: {formatVnd(repayment.totalAmount, locale)}
                    </AppText>
                  </View>
                  <AppText style={[styles.cashflowVal, { color: modernBankingColors.success, fontWeight: '800' }]}>
                    +{formatVnd(repayment.totalAmount, locale)}
                  </AppText>
                </View>
              ))
            )}
          </View>

          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border, borderBottomColor: isDark ? '#374151' : modernBankingColors.border }]}>
            <View style={styles.cardHeader}>
              <View style={[styles.iconWrap, { backgroundColor: `${theme.primary}15` }]}>
                <UserRound color={theme.primary} size={15} />
              </View>
              <AppText style={[styles.cardTitle, { color: theme.foreground }]}>
                {t('ui.investor.borrowerAndPurpose')}
              </AppText>
            </View>

            <View style={[styles.divider, { backgroundColor: `${theme.border}70` }]} />

            <View style={styles.cashflowRow}>
            <AppText color="mutedForeground" style={styles.cashflowLabel}>{t('ui.investor.purpose')}:</AppText>
              <AppText style={[styles.cashflowVal, { color: theme.foreground, fontWeight: '700' }]}>{purpose}</AppText>
            </View>
            <View style={styles.cashflowRow}>
            <AppText color="mutedForeground" style={styles.cashflowLabel}>{t('ui.investor.borrowerName')}</AppText>
              <AppText style={[styles.cashflowVal, { color: theme.foreground }]}>{borrowerName}</AppText>
            </View>
            <View style={styles.cashflowRow}>
            <AppText color="mutedForeground" style={styles.cashflowLabel}>{t('ui.investor.identityStatus')}</AppText>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4 }}>
                <ShieldCheck color={modernBankingColors.success} size={13} />
                <AppText style={{ color: modernBankingColors.success, fontSize: 13, fontWeight: '600' }}>{t('ui.investor.verifiedEkyc')}</AppText>
              </View>
            </View>
            <View style={styles.cashflowRow}>
            <AppText color="mutedForeground" style={styles.cashflowLabel}>{t('ui.investor.loanSize')}</AppText>
              <AppText style={[styles.cashflowVal, { color: theme.foreground }]}>
                {loanAmountText}
              </AppText>
            </View>
          </View>

          <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border, borderBottomColor: isDark ? '#374151' : modernBankingColors.border }]}>
            <View style={styles.cardHeader}>
              <View style={[styles.iconWrap, { backgroundColor: modernBankingColors.primaryLight }]}>
                <ShieldCheck color={modernBankingColors.primary} size={15} />
              </View>
              <AppText style={[styles.cardTitle, { color: theme.foreground }]}>
                {t('ui.investor.legalProtection')}
              </AppText>
            </View>

            <View style={[styles.divider, { backgroundColor: `${theme.border}70` }]} />

            {deferredSigning ? (
              <AppText color="mutedForeground">
                {investment.loan?.status === 'STOPPED' ? t('signing.loanCancelled')
                  : signingPending ? t('signing.readyToSign')
                  : investment.loan?.signingStatus === 'SIGNED' ? t('signing.allSigned')
                  : t('signing.waitForFunding')}
              </AppText>
            ) : <>
            <View style={styles.cashflowRow}>
            <AppText color="mutedForeground" style={styles.cashflowLabel}>{t('ui.investor.acceptanceMethod')}</AppText>
              <AppText style={[styles.cashflowVal, { color: theme.foreground }]}>
                {investment.signatureMethod === 'AUTO_INVEST_MANDATE' ||
                investment.authorizationMethod === 'AUTO_INVEST_MANDATE'
                  ? investment.mandateId
                    ? `Ủy quyền đầu tư tự động (${investment.mandateId})`
                    : 'Ủy quyền đầu tư tự động'
                  : investment.signatureMethod === 'SMART_OTP'
                    ? t('ui.investor.acceptanceEvidence')
                    : investment.signatureMethod === 'SMART_CA'
                      ? t('ui.investor.signatureSmartCa')
                      : t('ui.investor.signatureElectronic')}
              </AppText>
            </View>
            <View style={styles.cashflowRow}>
            <AppText color="mutedForeground" style={styles.cashflowLabel}>{t('ui.investor.acceptanceTime')}</AppText>
              <AppText style={[styles.cashflowVal, { color: theme.foreground }]}>{acceptedDate}</AppText>
            </View>
            <View style={styles.cashflowRow}>
            <AppText color="mutedForeground" style={styles.cashflowLabel}>{t('ui.investor.legalValidity')}</AppText>
            <AppText style={[styles.cashflowVal, { color: modernBankingColors.success, fontWeight: '700' }]}>{t('ui.investor.contractActive')}</AppText>
            </View>
            </>}

            {!deferredSigning || hasSigningAgreement(investment.loan) ? <TouchableOpacity
              activeOpacity={0.8}
              onPress={viewFinalAgreement}
              style={[styles.viewContractBtn, { backgroundColor: `${theme.primary}12`, borderColor: `${theme.primary}35` }]}
            >
              <FileText color={theme.primary} size={14} />
              <AppText style={[styles.viewContractBtnText, { color: theme.primary }]}>
                {signingPending ? t('signing.sign') : t('ui.investor.viewElectronicContract')}
              </AppText>
            </TouchableOpacity> : null}
          </View>
        </ScrollView>
      )}

      <Modal
        animationType="slide"
        navigationBarTranslucent
        onRequestClose={() => setSettlementOptionsVisible(false)}
        statusBarTranslucent
        transparent
        visible={settlementOptionsVisible}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            onPress={() => setSettlementOptionsVisible(false)}
            style={StyleSheet.absoluteFill}
          />
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: theme.surface,
                paddingBottom: Math.max(insets.bottom, 16) + 16,
              },
            ]}
          >
            <View style={styles.sheetHandleWrap}>
              <View
                style={[
                  styles.sheetHandle,
                  { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.2)' : modernBankingColors.disabled },
                ]}
              />
            </View>
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <AppText style={[styles.modalTitle, { color: theme.foreground }]}>Kết thúc đầu tư sớm</AppText>
              <TouchableOpacity onPress={() => setSettlementOptionsVisible(false)} style={styles.closeBtn}>
                <X color={theme.foreground} size={18} />
              </TouchableOpacity>
            </View>
            <View style={{ padding: 16, gap: 10 }}>
              <TouchableOpacity
                disabled={!canRequestExit}
                onPress={() => {
                  setSettlementOptionsVisible(false);
                  if (investment?.id) router.push({ pathname: '/(app)/investor-exits/new' as any, params: { investmentId: investment.id } });
                }}
                style={[styles.sectionBox, { backgroundColor: theme.input, borderColor: theme.border, opacity: canRequestExit ? 1 : 0.5 }]}
              >
                <AppText style={[styles.sectionHeading, { color: theme.foreground }]}>1. Chuyển nhượng khoản đầu tư</AppText>
                <AppText color="mutedForeground" style={styles.legalBody}>
                  {canRequestExit ? 'Bán phần gốc còn sở hữu cho nhà đầu tư khác.' : 'Chuyển nhượng hiện chưa khả dụng cho vị thế này.'}
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={!canProposeSettlement}
                onPress={() => {
                  setSettlementOptionsVisible(false);
                  if (investment?.id) router.push({ pathname: '/(app)/investor-settlements/new' as any, params: { investmentId: investment.id } });
                }}
                style={[styles.sectionBox, { backgroundColor: theme.input, borderColor: theme.border, opacity: canProposeSettlement ? 1 : 0.5 }]}
              >
                <AppText style={[styles.sectionHeading, { color: theme.foreground }]}>2. Đề nghị người vay tất toán sớm</AppText>
                <AppText color="mutedForeground" style={styles.legalBody}>
                  Ngày giải ngân: {settlementPreview.data?.actualDisbursementAt ? formatLocaleDateTime(settlementPreview.data.actualDisbursementAt, locale) : '—'}
                </AppText>
                <AppText color="mutedForeground" style={styles.legalBody}>
                  Hạn cuối gửi: {settlementPreview.data?.requestCutoffAt ? formatLocaleDateTime(settlementPreview.data.requestCutoffAt, locale) : '—'}
                </AppText>
                <AppText color="mutedForeground" style={styles.legalBody}>
                  Đã đi qua {settlementPreview.data?.elapsedTermPercent?.toFixed(3) ?? '—'}% kỳ hạn gốc. Chỉ tạo mới trước mốc 50%.
                </AppText>
                <AppText color="mutedForeground" style={styles.legalBody}>
                  {canProposeSettlement ? 'Người vay có quyền đồng ý hoặc từ chối. Nhà đầu tư chịu platform fee.' : settlementDisabledReason}
                </AppText>
              </TouchableOpacity>
              <TouchableOpacity
                onPress={() => {
                  setSettlementOptionsVisible(false);
                  router.push('/(app)/investor-settlements' as any);
                }}
                style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
              >
                <AppText style={{ color: modernBankingColors.white, fontWeight: '700', fontSize: 14 }}>Xem đề nghị của tôi</AppText>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        animationType="slide"
        navigationBarTranslucent
        onRequestClose={() => setContractModalVisible(false)}
        statusBarTranslucent
        transparent
        visible={contractModalVisible}
      >
        <View style={styles.modalOverlay}>
          <Pressable
            onPress={() => setContractModalVisible(false)}
            style={StyleSheet.absoluteFill}
          />
          <View
            style={[
              styles.modalCard,
              {
                backgroundColor: theme.surface,
                paddingBottom: Math.max(insets.bottom, 16) + 16,
              },
            ]}
          >
            <View style={styles.sheetHandleWrap}>
              <View
                style={[
                  styles.sheetHandle,
                  { backgroundColor: isDark ? 'rgba(255, 255, 255, 0.2)' : modernBankingColors.disabled },
                ]}
              />
            </View>
            <View style={[styles.modalHeader, { borderBottomColor: theme.border }]}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                <FileText color={theme.primary} size={18} />
                <AppText style={[styles.modalTitle, { color: theme.foreground }]}>
                  {t('ui.investor.contractTitle', { code: contractNo })}
                </AppText>
              </View>
              <TouchableOpacity onPress={() => setContractModalVisible(false)} style={styles.closeBtn}>
                <X color={theme.foreground} size={18} />
              </TouchableOpacity>
            </View>

            <ScrollView style={{ paddingHorizontal: 12 }} showsVerticalScrollIndicator={false}>
              <View style={{ gap: 8, paddingVertical: 12 }}>
                <View style={[styles.legalBanner, { backgroundColor: modernBankingColors.successBackground, borderColor: modernBankingColors.border }]}>
                  <ShieldCheck color={modernBankingColors.success} size={16} />
                  <AppText style={{ color: modernBankingColors.success, fontSize: 13, flex: 1 }}>
                    {t('ui.investor.contractStored')}
                  </AppText>
                </View>

                <View style={[styles.sectionBox, { backgroundColor: theme.input, borderColor: theme.border }]}>
                  <AppText style={[styles.sectionHeading, { color: theme.foreground }]}>
                    {t('ui.investor.articleOne')}
                  </AppText>
                  <AppText color="mutedForeground" style={styles.legalBody}>
                    {t('ui.investor.articleOneBody', { amount: amount === null ? t('ui.common.unknown') : formatVnd(amount, locale), borrower: borrowerName, purpose })}
                  </AppText>
                </View>

                <View style={[styles.sectionBox, { backgroundColor: theme.input, borderColor: theme.border }]}>
                  <AppText style={[styles.sectionHeading, { color: theme.foreground }]}>
                    {t('ui.investor.articleTwo')}
                  </AppText>
                  <AppText color="mutedForeground" style={styles.legalBody}>
                    {t('ui.investor.articleTwoBody', {
                      rate: rate === null ? t('ui.common.unknown') : t('ui.investor.annualRate', { rate: rate.toFixed(1) }),
                      term: termMonths === null ? t('ui.common.unknown') : `${termMonths} ${t('ui.common.months')}`,
                      received: formatVnd(totalReceived, locale),
                      interest: formatVnd(expectedInterest, locale),
                    })}
                  </AppText>
                </View>

                <View style={[styles.sectionBox, { backgroundColor: theme.input, borderColor: theme.border }]}>
                  <AppText style={[styles.sectionHeading, { color: theme.foreground }]}>
                    {t('ui.investor.articleThree')}
                  </AppText>
                  <AppText color="mutedForeground" style={styles.legalBody}>
                    {t('ui.investor.articleThreeBody')}
                  </AppText>
                </View>
              </View>
            </ScrollView>

            <View style={[styles.modalFooter, { borderTopColor: theme.border }]}>
              <TouchableOpacity
                onPress={() => setContractModalVisible(false)}
                style={[styles.primaryBtn, { backgroundColor: theme.primary }]}
              >
                <AppText style={{ color: modernBankingColors.white, fontWeight: '700', fontSize: 14 }}>
                  {t('ui.investor.closeContract')}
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
    alignSelf: 'center',
    gap: 0,
    maxWidth: 520,
    paddingBottom: 36,
    paddingHorizontal: cardLayout.gutter,
    paddingTop: 8,
    width: '100%',
  },
  centerBox: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  retryBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    marginTop: 10,
  },

  mainCard: {
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
    paddingHorizontal: cardLayout.inset,
    paddingVertical: 11,
    width: '100%',
  },
  card: {
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
    paddingHorizontal: cardLayout.inset,
    paddingVertical: 11,
    width: '100%',
  },
  contractCodeBadgeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  iconWrap: {
    width: 32,
    height: 32,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  contractCodeTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  activeStatusTag: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: modernBankingColors.successBackground,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: modernBankingColors.border,
  },
  activeStatusText: {
    color: modernBankingColors.success,
    fontSize: 12,
    fontWeight: '700',
  },
  divider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 10,
  },
  amountDisplaySection: {
    alignItems: 'center',
    paddingVertical: 6,
    gap: 2,
  },
  amountSmallLabel: {
    fontSize: 11.5,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  bigAmountText: {
    fontSize: 26,
    fontWeight: '800',
  },

  metricsStrip: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 8,
    borderWidth: 1,
    paddingVertical: 9,
    paddingHorizontal: 10,
    marginTop: 8,
  },
  metricCol: {
    flex: 1,
    alignItems: 'center',
    gap: 2,
  },
  metricLabel: {
    fontSize: 11,
    fontWeight: '600',
  },
  metricVal: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  metricSep: {
    width: StyleSheet.hairlineWidth,
    height: 22,
  },

  cardHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '600',
  },
  cashflowRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    justifyContent: 'space-between',
    paddingVertical: 5,
    gap: 12,
  },
  cashflowLabel: {
    fontSize: 13,
    flexShrink: 0,
  },
  cashflowVal: {
    fontSize: 13,
    flex: 1,
    textAlign: 'right',
  },
  repaymentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    paddingVertical: 7,
    borderBottomWidth: StyleSheet.hairlineWidth,
    borderBottomColor: '#00000012',
  },
  repaymentDate: {
    fontSize: 13,
    fontWeight: '700',
  },
  repaymentBreakdown: {
    fontSize: 13,
  },
  viewContractBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 38,
    borderRadius: 8,
    borderWidth: 1,
    marginTop: 10,
  },
  viewContractBtnText: {
    fontSize: 13,
    fontWeight: '700',
  },

  modalOverlay: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.6)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    borderTopLeftRadius: 20,
    borderTopRightRadius: 20,
    maxHeight: '85%',
  },
  sheetHandleWrap: {
    alignItems: 'center',
    paddingTop: 8,
    paddingBottom: 4,
  },
  sheetHandle: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  modalHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
    paddingVertical: 14,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  modalTitle: {
    fontSize: 14,
    fontWeight: '700',
  },
  closeBtn: {
    padding: 4,
  },
  legalBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    borderRadius: 8,
    borderWidth: 1,
    padding: 10,
  },
  sectionBox: {
    borderRadius: 10,
    borderWidth: 1,
    padding: 10,
    gap: 4,
  },
  sectionHeading: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  legalBody: {
    fontSize: 13,
    lineHeight: 19,
  },
  modalFooter: {
    paddingHorizontal: 12,
    paddingTop: 12,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  primaryBtn: {
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
