import { modernBankingColors } from '@/theme/tokens';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  ScrollView,
  TouchableOpacity,
  View,
} from 'react-native';
import { styles } from '@/styles/auto-invest-active-view.styles';
import {
  AlertTriangle,
  Calendar,
  CheckCircle2,
  ChevronRight,
  CreditCard,
  FileText,
  Pause,
  Pencil,
  Percent,
  Play,
  RefreshCw,
  ShieldCheck,
  Trash2,
  Users,
  Wallet,
  X,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import type { ApiAutoInvestExecution } from '@/features/finance/api/finance.api';
import { useResponsive } from '@/hooks/use-responsive';
import { useAppTheme } from '@/theme/theme-provider';

function formatCurrency(amount: number): string {
  return `${amount.toLocaleString('vi-VN')} đ`;
}

export type AutoInvestActiveConfig = {
  budget: number;
  investedAmount: number;
  availableAmount?: number;
  matchedLoansCount: number;
  isPaused?: boolean;
  perLoan: number;
  minRate: number;
  maxRate: number;
  terms: string;
  risks: string;
  perBorrower: number;
  reservedAmount: number;
  walletAvailableBalance: number;
};

type AutoInvestActiveViewProps = {
  config: AutoInvestActiveConfig;
  onCancelPress?: () => Promise<void>;
  onEditPress?: () => void;
  onLoadHistory?: () => Promise<ApiAutoInvestExecution[]>;
  onTogglePausePress?: () => void;
  onViewAllSettingsPress?: () => void;
};

const EXECUTION_STATUS_LABEL: Record<string, { color: string; label: string }> = {
  COMPLETED: { color: modernBankingColors.success, label: 'Đã khớp' },
  FAILED: { color: modernBankingColors.error, label: 'Thất bại' },
  PROCESSING: { color: modernBankingColors.warning, label: 'Đang xử lý' },
  RECONCILIATION_REQUIRED: { color: modernBankingColors.warning, label: 'Chờ đối soát' },
  RESERVED: { color: modernBankingColors.primary, label: 'Đang giữ chỗ' },
};

export function AutoInvestActiveView({
  config,
  onCancelPress,
  onEditPress,
  onLoadHistory,
  onTogglePausePress,
  onViewAllSettingsPress,
}: AutoInvestActiveViewProps) {
  const { theme } = useAppTheme();
  const { contentMaxWidth, horizontalPadding, modalMaxWidth } = useResponsive();

  const [confirmPauseVisible, setConfirmPauseVisible] = useState(false);
  const [confirmCancelVisible, setConfirmCancelVisible] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [cancelError, setCancelError] = useState<string | null>(null);

  const [historyVisible, setHistoryVisible] = useState(false);
  const [historyLoading, setHistoryLoading] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [executions, setExecutions] = useState<ApiAutoInvestExecution[]>([]);

  const totalBudget = config.budget || 0;
  const invested = config.investedAmount || 0;
  const available =
    config.availableAmount !== undefined
      ? config.availableAmount
      : Math.max(0, totalBudget - invested - config.reservedAmount);

  const progressPercent =
    totalBudget > 0
      ? Math.min(100, Math.round((invested / totalBudget) * 100))
      : 0;

  const isPaused = Boolean(config.isPaused);
  const accentColor = theme.primary;

  const handleConfirmPause = () => {
    setConfirmPauseVisible(false);
    onTogglePausePress?.();
  };

  const handleConfirmCancel = async () => {
    if (!onCancelPress || cancelling) return;
    setCancelling(true);
    setCancelError(null);
    try {
      await onCancelPress();
      setConfirmCancelVisible(false);
    } catch (error) {
      setCancelError(
        error instanceof Error
          ? error.message
          : 'Không thể hủy ủy quyền lúc này. Vui lòng thử lại.',
      );
    } finally {
      setCancelling(false);
    }
  };

  const handleOpenHistory = async () => {
    setHistoryVisible(true);
    if (!onLoadHistory) return;
    setHistoryLoading(true);
    setHistoryError(null);
    try {
      const items = await onLoadHistory();
      setExecutions(items);
    } catch (error) {
      setHistoryError(
        error instanceof Error ? error.message : 'Không tải được lịch sử khớp lệnh.',
      );
    } finally {
      setHistoryLoading(false);
    }
  };

  return (
    <>
      <ScrollView
        contentContainerStyle={[
          styles.container,
          { maxWidth: contentMaxWidth, paddingHorizontal: horizontalPadding },
        ]}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. THẺ HẠN MỨC & TIẾN ĐỘ */}
        <View style={styles.budgetCard}>
          <View style={styles.budgetHeader}>
            <View style={styles.budgetLeft}>
              <View style={styles.walletIconCircle}>
                <Wallet color={accentColor} size={22} strokeWidth={2.2} />
              </View>
              <View style={styles.budgetInfo}>
                <AppText style={styles.budgetLabel}>Trần hạn mức Auto Invest</AppText>
                <AppText
                  adjustsFontSizeToFit
                  minimumFontScale={0.8}
                  numberOfLines={1}
                  style={styles.budgetValue}
                >
                  {formatCurrency(totalBudget)}
                </AppText>
              </View>
            </View>
          </View>

          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressBar,
                {
                  width: `${progressPercent}%`,
                  backgroundColor: isPaused ? modernBankingColors.disabled : accentColor,
                },
              ]}
            />
          </View>

          <View style={styles.statsRow}>
            <View style={styles.statCol}>
              <AppText style={styles.statLabel}>Dư nợ đang đầu tư</AppText>
              <AppText style={styles.statValue}>{formatCurrency(invested)}</AppText>
            </View>
            <View style={styles.statCol}>
              <AppText style={styles.statLabel}>Hạn mức còn lại</AppText>
              <AppText style={styles.statValue}>{formatCurrency(available)}</AppText>
            </View>
            <View style={styles.statCol}>
              <AppText style={styles.statLabel}>Số dư ví khả dụng</AppText>
              <AppText style={styles.statValue}>
                {formatCurrency(config.walletAvailableBalance)}
              </AppText>
            </View>
            <View style={styles.statCol}>
              <AppText style={styles.statLabel}>Lệnh đã khớp</AppText>
              <AppText style={styles.statValue}>{config.matchedLoansCount} lệnh</AppText>
            </View>
          </View>
        </View>

        {/* 2. HÀNG NÚT TÁC VỤ NHANH */}
        <View style={styles.actionRow}>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => setConfirmPauseVisible(true)}
            style={styles.actionItem}
          >
            <View style={styles.actionCircle}>
              {isPaused ? (
                <Play
                  color={accentColor}
                  size={22}
                  strokeWidth={2.5}
                  style={{ marginLeft: 2 }}
                />
              ) : (
                <Pause color={accentColor} size={22} strokeWidth={2.5} />
              )}
            </View>
            <AppText style={styles.actionLabel}>
              {isPaused ? 'Tiếp tục' : 'Tạm dừng'}
            </AppText>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={onEditPress}
            style={styles.actionItem}
          >
            <View style={styles.actionCircle}>
              <Pencil color={accentColor} size={22} strokeWidth={2.2} />
            </View>
            <AppText style={styles.actionLabel}>Chỉnh sửa</AppText>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.7}
            onPress={() => void handleOpenHistory()}
            style={styles.actionItem}
          >
            <View style={styles.actionCircle}>
              <FileText color={accentColor} size={22} strokeWidth={2.2} />
            </View>
            <AppText style={styles.actionLabel}>Lịch sử</AppText>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.7}
            disabled={config.reservedAmount > 0}
            onPress={() => {
              setCancelError(null);
              setConfirmCancelVisible(true);
            }}
            style={[styles.actionItem, config.reservedAmount > 0 && styles.actionItemDisabled]}
          >
            <View style={styles.actionCircle}>
              <Trash2 color={modernBankingColors.error} size={20} strokeWidth={2.2} />
            </View>
            <AppText style={styles.actionLabel}>Hủy ủy quyền</AppText>
          </TouchableOpacity>
        </View>

        {/* 3. TIÊU CHÍ ĐẦU TƯ HIỆN TẠI */}
        <View style={styles.settingsSection}>
          <View style={styles.sectionHeader}>
            <AppText style={styles.sectionTitle}>Tiêu chí đầu tư</AppText>
            {onViewAllSettingsPress && (
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={onViewAllSettingsPress}
                style={styles.seeAllBtn}
              >
                <AppText style={[styles.seeAllText, { color: accentColor }]}>
                  Xem tất cả
                </AppText>
                <ChevronRight color={accentColor} size={16} />
              </TouchableOpacity>
            )}
          </View>

          <View style={styles.settingsCard}>
            <SettingRow
              icon={<CreditCard color={accentColor} size={19} strokeWidth={2.2} />}
              label="Mức đầu tư mỗi khoản"
              value={formatCurrency(config.perLoan)}
            />
            <SettingRow
              icon={<Percent color={accentColor} size={19} strokeWidth={2.2} />}
              label="Lãi suất mong muốn"
              value={`${config.minRate}% – ${config.maxRate}%`}
            />
            <SettingRow
              icon={<Calendar color={accentColor} size={19} strokeWidth={2.2} />}
              label="Kỳ hạn"
              value={config.terms}
            />
            <SettingRow
              icon={<ShieldCheck color={accentColor} size={19} strokeWidth={2.2} />}
              label="Mức độ rủi ro"
              value={config.risks}
            />
            <SettingRow
              icon={<Users color={accentColor} size={19} strokeWidth={2.2} />}
              label="Hạn mức mỗi người vay"
              value={formatCurrency(config.perBorrower)}
            />
            <SettingRow
              icon={<RefreshCw color={accentColor} size={19} strokeWidth={2.2} />}
              isLast
              label="Cơ chế vốn"
              value="Quay vòng trong trần"
            />
          </View>
        </View>
      </ScrollView>

      {/* POP-UP XÁC NHẬN TẠM DỪNG / BẬT LẠI */}
      <Modal
        animationType="fade"
        onRequestClose={() => setConfirmPauseVisible(false)}
        transparent
        visible={confirmPauseVisible}
      >
        <View style={[styles.modalOverlay, { paddingHorizontal: horizontalPadding }]}>
          <View style={[styles.modalCard, { maxWidth: modalMaxWidth }]}>
            <View style={styles.modalIconCircle}>
              {isPaused ? (
                <CheckCircle2 color={accentColor} size={28} strokeWidth={2.3} />
              ) : (
                <AlertTriangle color={modernBankingColors.warning} size={28} strokeWidth={2.3} />
              )}
            </View>

            <AppText style={styles.modalTitle}>
              {isPaused ? 'Bật lại đầu tư tự động?' : 'Tạm dừng đầu tư tự động?'}
            </AppText>

            <AppText style={styles.modalDescription}>
              {isPaused
                ? 'Hệ thống sẽ tiếp tục tìm kiếm và giải ngân từ số dư ví khả dụng trong trần hạn mức hiện tại:'
                : 'Hệ thống sẽ tạm ngưng khớp các khoản vay mới. Các khoản đã đầu tư trước đó vẫn sinh lời và thu hồi bình thường.'}
            </AppText>

            {isPaused && (
              <View style={styles.modalSummaryCard}>
                <View style={styles.modalSummaryRow}>
                  <AppText style={styles.modalSummaryLabel}>Mức đầu tư mỗi khoản</AppText>
                  <AppText style={styles.modalSummaryValue}>{formatCurrency(config.perLoan)}</AppText>
                </View>
                <View style={styles.modalSummaryRow}>
                  <AppText style={styles.modalSummaryLabel}>Lãi suất mong muốn</AppText>
                  <AppText style={styles.modalSummaryValue}>{config.minRate}% – {config.maxRate}%</AppText>
                </View>
                <View style={styles.modalSummaryRow}>
                  <AppText style={styles.modalSummaryLabel}>Kỳ hạn</AppText>
                  <AppText style={styles.modalSummaryValue}>{config.terms}</AppText>
                </View>
                <View style={styles.modalSummaryRow}>
                  <AppText style={styles.modalSummaryLabel}>Mức độ rủi ro</AppText>
                  <AppText style={styles.modalSummaryValue}>{config.risks}</AppText>
                </View>
                <View style={styles.modalSummaryRow}>
                  <AppText style={styles.modalSummaryLabel}>Hạn mức còn lại</AppText>
                  <AppText style={styles.modalSummaryValue}>{formatCurrency(available)}</AppText>
                </View>
              </View>
            )}

            <View style={styles.modalActions}>
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => setConfirmPauseVisible(false)}
                style={styles.modalCancelBtn}
              >
                <AppText style={styles.modalCancelText}>Hủy bỏ</AppText>
              </TouchableOpacity>

              <TouchableOpacity
                activeOpacity={0.7}
                onPress={handleConfirmPause}
                style={[styles.modalConfirmBtn, { backgroundColor: accentColor }]}
              >
                <AppText style={styles.modalConfirmText}>
                  {isPaused ? 'Xác nhận bật' : 'Xác nhận dừng'}
                </AppText>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* POP-UP XÁC NHẬN HỦY ỦY QUYỀN */}
      <Modal
        animationType="fade"
        onRequestClose={() => !cancelling && setConfirmCancelVisible(false)}
        transparent
        visible={confirmCancelVisible}
      >
        <View style={[styles.modalOverlay, { paddingHorizontal: horizontalPadding }]}>
          <View style={[styles.modalCard, { maxWidth: modalMaxWidth }]}>
            <View style={styles.modalIconCircle}>
              <Trash2 color={modernBankingColors.error} size={26} strokeWidth={2.3} />
            </View>
            <AppText style={styles.modalTitle}>Hủy ủy quyền đầu tư tự động?</AppText>
            <AppText style={styles.modalDescription}>
              Thỏa thuận ủy quyền hiện tại sẽ chấm dứt ngay lập tức và hệ thống ngừng khớp lệnh mới. Các khoản đầu tư
              đã khớp trước đó vẫn tiếp tục thu hồi gốc và lãi bình thường.
            </AppText>
            {cancelError ? <AppText style={styles.topUpError}>{cancelError}</AppText> : null}
            <View style={styles.modalActions}>
              <TouchableOpacity
                disabled={cancelling}
                onPress={() => setConfirmCancelVisible(false)}
                style={styles.modalCancelBtn}
              >
                <AppText style={styles.modalCancelText}>Giữ lại</AppText>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={cancelling}
                onPress={() => void handleConfirmCancel()}
                style={[styles.modalConfirmBtn, { backgroundColor: modernBankingColors.error }]}
              >
                {cancelling ? (
                  <ActivityIndicator color={modernBankingColors.white} />
                ) : (
                  <AppText style={styles.modalConfirmText}>Xác nhận hủy</AppText>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      {/* POP-UP LỊCH SỬ KHỚP LỆNH TỰ ĐỘNG */}
      <Modal
        animationType="slide"
        onRequestClose={() => setHistoryVisible(false)}
        transparent
        visible={historyVisible}
      >
        <View style={[styles.modalOverlay, { paddingHorizontal: horizontalPadding }]}>
          <View style={[styles.modalCard, { maxWidth: modalMaxWidth, maxHeight: '78%' }]}>
            <View style={{ flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', width: '100%', marginBottom: 12 }}>
              <AppText style={styles.modalTitle}>Lịch sử khớp lệnh tự động</AppText>
              <TouchableOpacity onPress={() => setHistoryVisible(false)}>
                <X color={modernBankingColors.textSecondary} size={20} />
              </TouchableOpacity>
            </View>

            {historyLoading ? (
              <ActivityIndicator color={accentColor} style={{ marginVertical: 24 }} />
            ) : historyError ? (
              <AppText style={styles.topUpError}>{historyError}</AppText>
            ) : executions.length === 0 ? (
              <AppText style={styles.modalDescription}>Chưa có lượt khớp lệnh tự động nào.</AppText>
            ) : (
              <ScrollView style={{ width: '100%' }} showsVerticalScrollIndicator={false}>
                {executions.map((item) => {
                  const statusMeta = EXECUTION_STATUS_LABEL[item.status] ?? {
                    color: modernBankingColors.textSecondary,
                    label: item.status,
                  };
                  return (
                    <View
                      key={item.id}
                      style={[styles.modalSummaryCard, { marginBottom: 10, width: '100%' }]}
                    >
                      <View style={styles.modalSummaryRow}>
                        <AppText style={styles.modalSummaryValue}>
                          {item.loanReferenceCode || item.loanId}
                        </AppText>
                        <AppText style={[styles.modalSummaryValue, { color: statusMeta.color }]}>
                          {statusMeta.label}
                        </AppText>
                      </View>
                      <View style={styles.modalSummaryRow}>
                        <AppText style={styles.modalSummaryLabel}>Số tiền khớp</AppText>
                        <AppText style={styles.modalSummaryValue}>{formatCurrency(item.amount)}</AppText>
                      </View>
                      {item.loanAnnualInterestRate !== null && item.loanTermMonths !== null ? (
                        <View style={styles.modalSummaryRow}>
                          <AppText style={styles.modalSummaryLabel}>Lãi suất / Kỳ hạn</AppText>
                          <AppText style={styles.modalSummaryLabel}>
                            {item.loanAnnualInterestRate}%/năm · {item.loanTermMonths} tháng
                          </AppText>
                        </View>
                      ) : null}
                      <View style={styles.modalSummaryRow}>
                        <AppText style={styles.modalSummaryLabel}>Thời gian</AppText>
                        <AppText style={styles.modalSummaryLabel}>
                          {new Date(item.createdAt).toLocaleString('vi-VN')}
                        </AppText>
                      </View>
                    </View>
                  );
                })}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>
    </>
  );
}

function SettingRow({
  icon,
  isLast = false,
  label,
  value,
}: {
  icon: React.ReactNode;
  isLast?: boolean;
  label: string;
  value: string;
}) {
  return (
    <View style={[styles.settingRow, isLast && styles.settingRowLast]}>
      <View style={styles.settingLeft}>
        <View style={styles.settingIconContainer}>{icon}</View>
        <AppText style={styles.settingLabel}>{label}</AppText>
      </View>
      <AppText style={styles.settingValue}>{value}</AppText>
    </View>
  );
}
