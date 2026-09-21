import React, { useState } from 'react';
import {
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
  ShieldCheck,
  Users,
  Wallet,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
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
};

type AutoInvestActiveViewProps = {
  config: AutoInvestActiveConfig;
  onEditPress?: () => void;
  onHistoryPress?: () => void;
  onTogglePausePress?: () => void;
  onViewAllSettingsPress?: () => void;
};

export function AutoInvestActiveView({
  config,
  onEditPress,
  onHistoryPress,
  onTogglePausePress,
  onViewAllSettingsPress,
}: AutoInvestActiveViewProps) {
  const { theme } = useAppTheme();

  const [confirmPauseVisible, setConfirmPauseVisible] = useState(false);

  const totalBudget = config.budget || 0;
  const invested = config.investedAmount || 0;
  const available =
    config.availableAmount !== undefined
      ? config.availableAmount
      : Math.max(0, totalBudget - invested);

  const progressPercent =
    totalBudget > 0
      ? Math.min(100, Math.round((invested / totalBudget) * 100))
      : 0;

  const isPaused = Boolean(config.isPaused);

  const handlePausePress = () => {
    // Mở pop-up xác nhận cho cả thao tác Tạm dừng và Bật lại
    setConfirmPauseVisible(true);
  };

  const handleConfirmPause = () => {
    setConfirmPauseVisible(false);
    onTogglePausePress?.();
  };

  // Sử dụng màu primary cho các điểm nhấn chính
  const accentColor = theme.primary;

  return (
    <>
      <ScrollView
        contentContainerStyle={styles.container}
        showsVerticalScrollIndicator={false}
      >
        {/* 1. THẺ TỔNG NGÂN SÁCH & TIẾN ĐỘ */}
        <View style={styles.budgetCard}>
          <View style={styles.budgetHeader}>
            <View style={styles.budgetLeft}>
              <View style={styles.walletIconCircle}>
                <Wallet color={accentColor} size={22} strokeWidth={2.2} />
              </View>
              <View style={styles.budgetInfo}>
                <AppText style={styles.budgetLabel}>Tổng ngân sách</AppText>
                <AppText style={styles.budgetValue}>
                  {formatCurrency(totalBudget)}
                </AppText>
              </View>
            </View>
          </View>

          {/* Thanh tiến trình giải ngân */}
          <View style={styles.progressTrack}>
            <View
              style={[
                styles.progressBar,
                {
                  width: `${progressPercent}%`,
                  backgroundColor: isPaused ? '#94A3B8' : accentColor,
                },
              ]}
            />
          </View>

          {/* 3 Cột thống kê số liệu */}
          <View style={styles.statsRow}>
            <View style={styles.statCol}>
              <AppText style={styles.statLabel}>Đã đầu tư</AppText>
              <AppText style={styles.statValue}>{formatCurrency(invested)}</AppText>
            </View>
            <View style={styles.statCol}>
              <AppText style={styles.statLabel}>Khả dụng</AppText>
              <AppText style={styles.statValue}>
                {formatCurrency(available)}
              </AppText>
            </View>
            <View style={styles.statCol}>
              <AppText style={styles.statLabel}>Số khoản đã khớp</AppText>
              <AppText style={styles.statValue}>
                {config.matchedLoansCount} khoản
              </AppText>
            </View>
          </View>
        </View>

        {/* 2. HÀNG NÚT TÁC VỤ NHANH (GIỮ NGUYÊN STYLE GỐC TRÒN NỀN KEM CAM VÀ SHADOW NHƯ MẪU) */}
        <View style={styles.actionRow}>
          <TouchableOpacity
            activeOpacity={0.7}
            onPress={handlePausePress}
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
              {isPaused ? 'Bật lại' : 'Tạm dừng'}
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
            onPress={onHistoryPress}
            style={styles.actionItem}
          >
            <View style={styles.actionCircle}>
              <FileText color={accentColor} size={22} strokeWidth={2.2} />
            </View>
            <AppText style={styles.actionLabel}>Lịch sử</AppText>
          </TouchableOpacity>
        </View>

        {/* 3. MỤC THIẾT LẬP HIỆN TẠI (ICON ĐỨNG TỰ DO NHƯ TRONG ẢNH GỐC) */}
        <View style={styles.settingsSection}>
          <View style={styles.sectionHeader}>
            <AppText style={styles.sectionTitle}>Thiết lập hiện tại</AppText>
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
              label="Số tiền mỗi khoản"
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
              isLast
              label="Tối đa một người vay"
              value={formatCurrency(config.perBorrower)}
            />
          </View>
        </View>
      </ScrollView>

      {/* POP-UP XÁC NHẬN TẠM DỪNG / BẬT LẠI ĐẦU TƯ TỰ ĐỘNG */}
      <Modal
        animationType="fade"
        onRequestClose={() => setConfirmPauseVisible(false)}
        transparent
        visible={confirmPauseVisible}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalCard}>
            <View style={styles.modalIconCircle}>
              {isPaused ? (
                <CheckCircle2 color={accentColor} size={28} strokeWidth={2.3} />
              ) : (
                <AlertTriangle color="#D97706" size={28} strokeWidth={2.3} />
              )}
            </View>

            <AppText style={styles.modalTitle}>
              {isPaused ? 'Bật lại đầu tư tự động?' : 'Tạm dừng đầu tư tự động?'}
            </AppText>

            <AppText style={styles.modalDescription}>
              {isPaused
                ? 'Hệ thống sẽ tiếp tục tìm kiếm và tự động giải ngân vào các khoản vay phù hợp với cấu hình hiện tại của bạn:'
                : 'Hệ thống sẽ tạm ngưng tìm kiếm và giải ngân vào các khoản vay mới. Các khoản đã đầu tư trước đó vẫn sinh lời và thu hồi theo lịch trình bình thường.'}
            </AppText>

            {/* Khi bật lại: Hiển thị tóm tắt cấu hình đầu tư hiện tại */}
            {isPaused && (
              <View style={styles.modalSummaryCard}>
                <View style={styles.modalSummaryRow}>
                  <AppText style={styles.modalSummaryLabel}>Số tiền mỗi khoản</AppText>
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
                  <AppText style={styles.modalSummaryLabel}>Hạn mức khả dụng</AppText>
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

