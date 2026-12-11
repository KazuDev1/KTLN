import { modernBankingColors } from '@/theme/tokens';
import React,{ useEffect, useState } from 'react';
import {
ActivityIndicator,
KeyboardAvoidingView,
Modal,
Platform,
ScrollView,
TextInput,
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
Plus,
RefreshCw,
ShieldCheck,
Users,
Wallet,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { useResponsive } from '@/hooks/use-responsive';
import { getSafeKeyboardBehavior } from '@/theme/responsive';
import { useAppTheme } from '@/theme/theme-provider';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { generateCurrentSmartOtp, generateSmartOtp } from '@/features/auth/services/smart-otp-generator';
import { smartOtpStorage } from '@/features/auth/services/smart-otp-storage';
import { startForegroundPolling } from '@/services/foreground-polling';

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
  autoReinvest: boolean;
  eligibleAmount: number;
  reservedAmount: number;
  walletAvailableBalance: number;
};

type AutoInvestActiveViewProps = {
  config: AutoInvestActiveConfig;
  onEditPress?: () => void;
  onHistoryPress?: () => void;
  onTopUpBudget?: (input: {
    amount: number;
    idempotencyKey: string;
    smartOtp: string;
    transactionPin: string;
  }) => Promise<void>;
  onTogglePausePress?: () => void;
  onViewAllSettingsPress?: () => void;
};

export function AutoInvestActiveView({
  config,
  onEditPress,
  onHistoryPress,
  onTopUpBudget,
  onTogglePausePress,
  onViewAllSettingsPress,
}: AutoInvestActiveViewProps) {
  const { theme } = useAppTheme();
  const { contentMaxWidth, horizontalPadding, modalMaxWidth } = useResponsive();
  const userId = useAuthStore((state) => state.currentUser?.id);

  const [confirmPauseVisible, setConfirmPauseVisible] = useState(false);
  const [topUpVisible, setTopUpVisible] = useState(false);
  const [topUpAmount, setTopUpAmount] = useState('');
  const [topUpError, setTopUpError] = useState<string | null>(null);
  const [topUpPin, setTopUpPin] = useState('');
  const [topUpOtp, setTopUpOtp] = useState('');
  const [topUpSubmitting, setTopUpSubmitting] = useState(false);
  const [topUpIdempotencyKey, setTopUpIdempotencyKey] = useState('');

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
  const maximumTopUp = Math.max(
    0,
    Math.min(
      Math.max(
        0,
        config.walletAvailableBalance - config.eligibleAmount - config.reservedAmount,
      ),
      available - config.eligibleAmount,
    ),
  );

  const parsedTopUpAmount = Number(topUpAmount.replace(/\D/g, '')) || 0;

  useEffect(() => {
    if (!topUpVisible || !userId) return;
    let active = true;
    let stopPolling: (() => void) | undefined;
    void smartOtpStorage.getSmartOtpSecret(userId).then((credential) => {
      if (!active || !credential) return;
      stopPolling = startForegroundPolling(() => {
        setTopUpOtp(generateSmartOtp(credential));
      }, 1000, true);
    });
    return () => {
      active = false;
      stopPolling?.();
    };
  }, [topUpVisible, userId]);

  const handleTopUpAmountChange = (value: string) => {
    const digits = value.replace(/\D/g, '');
    setTopUpAmount(digits ? Number(digits).toLocaleString('vi-VN') : '');
    setTopUpError(null);
  };

  const handleConfirmTopUp = async () => {
    if (parsedTopUpAmount <= 0 || parsedTopUpAmount % 100_000 !== 0) {
      setTopUpError('Số tiền phải là bội số của 100.000 đ.');
      return;
    }
    if (parsedTopUpAmount > config.walletAvailableBalance) {
      setTopUpError('Số dư ví không đủ để bổ sung ngân sách.');
      return;
    }
    if (parsedTopUpAmount > maximumTopUp) {
      setTopUpError(`Chỉ có thể bổ sung tối đa ${formatCurrency(maximumTopUp)}.`);
      return;
    }
    if (!/^\d{6}$/.test(topUpPin)) {
      setTopUpError('Vui lòng nhập đúng mã PIN giao dịch gồm 6 chữ số.');
      return;
    }
    const currentSmartOtp = userId ? await generateCurrentSmartOtp(userId) : null;
    if (!currentSmartOtp && !/^\d{6}$/.test(topUpOtp)) {
      setTopUpError('Smart OTP chưa được kích hoạt trên thiết bị. Vui lòng thiết lập trong mục Bảo mật.');
      return;
    }
    if (!onTopUpBudget) return;
    setTopUpSubmitting(true);
    setTopUpError(null);
    try {
      await onTopUpBudget({
        amount: parsedTopUpAmount,
        idempotencyKey: topUpIdempotencyKey,
        smartOtp: currentSmartOtp ?? topUpOtp,
        transactionPin: topUpPin,
      });
      setTopUpAmount('');
      setTopUpPin('');
      setTopUpOtp('');
      setTopUpVisible(false);
    } catch {
      setTopUpError('Không thể bổ sung ngân sách. Vui lòng kiểm tra PIN, OTP và số dư rồi thử lại.');
    } finally {
      setTopUpSubmitting(false);
    }
  };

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
        contentContainerStyle={[styles.container, { maxWidth: contentMaxWidth, paddingHorizontal: horizontalPadding }]}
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
                <AppText style={styles.budgetLabel}>Hạn mức Auto Invest</AppText>
                <AppText adjustsFontSizeToFit minimumFontScale={0.8} numberOfLines={1} style={styles.budgetValue}>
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
                  backgroundColor: isPaused ? modernBankingColors.disabled : accentColor,
                },
              ]}
            />
          </View>

          {/* 3 Cột thống kê số liệu */}
          <View style={styles.statsRow}>
            <View style={styles.statCol}>
              <AppText style={styles.statLabel}>Dư nợ gốc đang đầu tư</AppText>
              <AppText style={styles.statValue}>{formatCurrency(invested)}</AppText>
            </View>
            <View style={styles.statCol}>
              <AppText style={styles.statLabel}>Hạn mức còn lại</AppText>
              <AppText style={styles.statValue}>
                {formatCurrency(available)}
              </AppText>
            </View>
            <View style={styles.statCol}>
              <AppText style={styles.statLabel}>Ngân sách sẵn sàng</AppText>
              <AppText style={styles.statValue}>{formatCurrency(config.eligibleAmount)}</AppText>
            </View>
            <View style={styles.statCol}>
              <AppText style={styles.statLabel}>Khoản đang đầu tư</AppText>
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
              {isPaused ? 'Tiếp tục' : 'Tạm dừng'}
            </AppText>
          </TouchableOpacity>

          <TouchableOpacity
            activeOpacity={0.7}
            disabled={maximumTopUp <= 0}
            onPress={() => {
              setTopUpAmount('');
              setTopUpPin('');
              setTopUpOtp('');
              setTopUpError(null);
              setTopUpIdempotencyKey(`auto-invest-topup-${Date.now()}-${Math.random().toString(36).slice(2)}`);
              setTopUpVisible(true);
            }}
            style={[styles.actionItem, maximumTopUp <= 0 && styles.actionItemDisabled]}
          >
            <View style={styles.actionCircle}>
              <Plus color={accentColor} size={22} strokeWidth={2.5} />
            </View>
            <AppText style={styles.actionLabel}>Bổ sung</AppText>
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
              label="Tái đầu tư"
              value={config.autoReinvest ? 'Đang bật' : 'Đang tắt'}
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
                ? 'Hệ thống sẽ tiếp tục tìm kiếm và tự động giải ngân vào các khoản vay phù hợp với cấu hình hiện tại của bạn:'
                : 'Hệ thống sẽ tạm ngưng tìm kiếm và giải ngân vào các khoản vay mới. Các khoản đã đầu tư trước đó vẫn sinh lời và thu hồi theo lịch trình bình thường.'}
            </AppText>

            {/* Khi bật lại: Hiển thị tóm tắt cấu hình đầu tư hiện tại */}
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

      <Modal
        animationType="fade"
        onRequestClose={() => {
          if (!topUpSubmitting) setTopUpVisible(false);
        }}
        transparent
        visible={topUpVisible}
      >
        <KeyboardAvoidingView behavior={getSafeKeyboardBehavior(Platform.OS, true)} style={{ flex: 1 }}>
        <View style={[styles.modalOverlay, { paddingHorizontal: horizontalPadding }]}>
          <View style={[styles.modalCard, { maxWidth: modalMaxWidth }]}>
            <View style={styles.modalIconCircle}>
              <Plus color={accentColor} size={28} strokeWidth={2.5} />
            </View>
            <AppText style={styles.modalTitle}>Bổ sung ngân sách</AppText>
            <AppText style={styles.modalDescription}>
              Phân bổ thêm số dư ví cho Auto Invest. Tiền chỉ được trừ khỏi ví khi
              hệ thống khớp được khoản vay phù hợp và không vượt hạn mức đã thiết lập.
            </AppText>

            <View style={styles.topUpSummary}>
              <View style={styles.modalSummaryRow}>
                <AppText style={styles.modalSummaryLabel}>Số dư ví khả dụng</AppText>
                <AppText style={styles.modalSummaryValue}>
                  {formatCurrency(config.walletAvailableBalance)}
                </AppText>
              </View>
              <View style={styles.modalSummaryRow}>
                <AppText style={styles.modalSummaryLabel}>Hạn mức còn lại</AppText>
                <AppText style={styles.modalSummaryValue}>{formatCurrency(available)}</AppText>
              </View>
              <View style={styles.modalSummaryRow}>
                <AppText style={styles.modalSummaryLabel}>Ngân sách sẵn sàng</AppText>
                <AppText style={styles.modalSummaryValue}>
                  {formatCurrency(config.eligibleAmount)}
                </AppText>
              </View>
              <View style={styles.modalSummaryRow}>
                <AppText style={styles.modalSummaryLabel}>Có thể bổ sung tối đa</AppText>
                <AppText style={styles.modalSummaryValue}>{formatCurrency(maximumTopUp)}</AppText>
              </View>
            </View>

            <View style={styles.topUpInputShell}>
              <TextInput
                keyboardType="number-pad"
                onChangeText={handleTopUpAmountChange}
                placeholder="Ví dụ: 10.000.000"
                placeholderTextColor={modernBankingColors.textMuted}
                style={styles.topUpInput}
                value={topUpAmount}
              />
              <AppText style={styles.topUpCurrency}>VNĐ</AppText>
            </View>
            <View style={styles.topUpInputShell}>
              <TextInput
                keyboardType="number-pad"
                maxLength={6}
                onChangeText={(value) => {
                  setTopUpPin(value.replace(/\D/g, ''));
                  setTopUpError(null);
                }}
                placeholder="Mã PIN giao dịch (6 số)"
                placeholderTextColor={modernBankingColors.textMuted}
                secureTextEntry
                style={styles.topUpInput}
                value={topUpPin}
              />
            </View>
            <View style={styles.topUpInputShell}>
              <TextInput
                editable={false}
                maxLength={6}
                placeholder="Smart OTP chưa được kích hoạt"
                placeholderTextColor={modernBankingColors.textMuted}
                style={styles.topUpInput}
                value={topUpOtp}
              />
            </View>
            {topUpError ? <AppText style={styles.topUpError}>{topUpError}</AppText> : null}

            <View style={styles.modalActions}>
              <TouchableOpacity
                disabled={topUpSubmitting}
                onPress={() => setTopUpVisible(false)}
                style={styles.modalCancelBtn}
              >
                <AppText style={styles.modalCancelText}>Hủy</AppText>
              </TouchableOpacity>
              <TouchableOpacity
                disabled={maximumTopUp <= 0 || topUpSubmitting}
                onPress={() => void handleConfirmTopUp()}
                style={[
                  styles.modalConfirmBtn,
                  { backgroundColor: maximumTopUp > 0 ? accentColor : modernBankingColors.disabled },
                ]}
              >
                {topUpSubmitting ? (
                  <ActivityIndicator color={modernBankingColors.white} />
                ) : (
                  <AppText style={styles.modalConfirmText}>Xác nhận</AppText>
                )}
              </TouchableOpacity>
            </View>
          </View>
        </View>
        </KeyboardAvoidingView>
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
