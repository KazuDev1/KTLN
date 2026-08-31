import React, { useState, useMemo, useCallback, useRef, useEffect } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  Check,
  LockKeyhole,
  Moon,
  ShieldCheck,
  Sun,
  X,
  Zap,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { AppButton } from '@/components/ui/app-button';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import {
  apiErrorMessage,
  financeApi,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';

const UNIT_AMOUNT = 500000; // 500.000 VNĐ / phần

export function InvestConfirmationScreen() {
  const router = useRouter();
  const { loanId, quantity: quantityParam } = useLocalSearchParams<{
    loanId?: string;
    quantity?: string;
  }>();

  const theme = useTheme();
  const { isDark, setMode } = useAppTheme();

  const quantity = Math.max(1, Number(quantityParam) || 1);
  const investmentAmount = quantity * UNIT_AMOUNT;

  // Lấy dữ liệu khoản vay từ API
  const resource = useFinanceResource(useCallback(() => financeApi.marketplace(), []));
  const currentLoan = useMemo(() => {
    return resource.data?.find((item) => item.id === loanId) ?? null;
  }, [resource.data, loanId]);

  const purpose = currentLoan?.purpose || 'Vay học phí';
  const totalLoanPrincipal = currentLoan ? Number(currentLoan.amount) : 10000000;
  const annualRate = currentLoan ? Number(currentLoan.annualInterestRate) : 15.0;
  const termMonths = currentLoan ? currentLoan.termMonths : 9;

  // Tỉ lệ góp vốn
  const shareRatio = totalLoanPrincipal > 0 ? investmentAmount / totalLoanPrincipal : 1;

  // Tính tổng nhận dự kiến (Gốc + Lãi theo dư nợ giảm dần)
  const totalExpectedIncome = useMemo(() => {
    const n = termMonths;
    const r = annualRate / 100 / 12;
    const L = totalLoanPrincipal;

    let pmt = 0;
    if (r > 0) {
      const compound = Math.pow(1 + r, n);
      pmt = (L * r * compound) / (compound - 1);
    } else {
      pmt = L / n;
    }

    let remainingBalance = L;
    let totalBorrowerInterest = 0;

    for (let i = 1; i <= n; i++) {
      const isLast = i === n;
      const interest = remainingBalance * r;
      totalBorrowerInterest += interest;

      let principal = isLast ? remainingBalance : pmt - interest;
      if (principal > remainingBalance) {
        principal = remainingBalance;
      }
      remainingBalance = Math.max(0, remainingBalance - principal);
    }

    const totalInvestorProfit = Math.round(totalBorrowerInterest * shareRatio);
    return investmentAmount + totalInvestorProfit;
  }, [investmentAmount, totalLoanPrincipal, annualRate, termMonths, shareRatio]);

  // Đồng ý điều khoản
  const [agreed, setAgreed] = useState<boolean>(true);

  // Modal 1: Nhập mã PIN
  const [pin, setPin] = useState<string>('');
  const [pinModalVisible, setPinModalVisible] = useState<boolean>(false);
  const pinInputRef = useRef<TextInput>(null);

  // Modal 2: Xác thực Smart OTP
  const [smartOtp, setSmartOtp] = useState<string>('610237');
  const [otpModalVisible, setOtpModalVisible] = useState<boolean>(false);
  const [otpTimer, setOtpTimer] = useState<number>(30);
  const [submitting, setSubmitting] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Bộ đếm ngược 30s cho Smart OTP
  useEffect(() => {
    let interval: ReturnType<typeof setInterval>;
    if (otpModalVisible && otpTimer > 0) {
      interval = setInterval(() => {
        setOtpTimer((prev) => {
          if (prev <= 1) {
            // Tự động làm mới OTP sau 30 giây
            const nextCode = Math.floor(100000 + Math.random() * 900000).toString();
            setSmartOtp(nextCode);
            return 30;
          }
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(interval);
  }, [otpModalVisible, otpTimer]);

  // Nhấn nút Xác nhận đầu tư -> Mở modal PIN
  const handleConfirmPress = () => {
    if (!agreed) {
      Alert.alert('Chưa đồng ý điều khoản', 'Vui lòng đọc và đồng ý với Điều khoản đầu tư & Chính sách bảo mật.');
      return;
    }
    setPin('');
    setPinModalVisible(true);
  };

  // Xử lý nhập PIN (6 số)
  const handlePinChange = (val: string) => {
    const cleaned = val.replace(/[^0-9]/g, '').slice(0, 6);
    setPin(cleaned);
    if (cleaned.length === 6) {
      setTimeout(() => {
        setPinModalVisible(false);
        // Sinh mã OTP 6 số tự động
        const randomOtp = Math.floor(100000 + Math.random() * 900000).toString();
        setSmartOtp(randomOtp);
        setOtpTimer(30);
        setErrorMessage(null);
        setOtpModalVisible(true);
      }, 250);
    }
  };

  // Xác nhận Smart OTP và chuyển sang trang ký hợp đồng đầu tư
  const handleExecuteInvestment = () => {
    if (!/^\d{6}$/.test(smartOtp)) {
      setErrorMessage('Mã Smart OTP không hợp lệ.');
      return;
    }

    setOtpModalVisible(false);
    router.push({
      pathname: '/investments/contract',
      params: {
        loanId: loanId || '',
        quantity: String(quantity),
        smartOtp,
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
            Xác nhận đầu tư
          </AppText>

          <View style={styles.headerRight}>
            <TouchableOpacity
              onPress={() => setMode(isDark ? 'light' : 'dark')}
              style={[styles.iconCircle, { backgroundColor: theme.input }]}
            >
              {isDark ? <Sun color={theme.primary} size={17} /> : <Moon color={theme.foreground} size={17} />}
            </TouchableOpacity>
            <AppText style={[styles.stepText, { color: theme.mutedForeground }]}>4/4</AppText>
          </View>
        </View>

        {/* Step Indicator Line (100% for step 4 of 4) */}
        <View style={[styles.stepTrack, { backgroundColor: theme.border }]}>
          <View style={[styles.stepFill, { backgroundColor: theme.primary, width: '100%' }]} />
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Thẻ tóm tắt đầu tư */}
        <View style={[styles.summaryCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <AppText style={[styles.cardHeading, { color: theme.foreground }]}>
            Tóm tắt đầu tư
          </AppText>

          {/* Dòng 1: Khoản vay */}
          <View style={styles.infoRow}>
            <AppText style={[styles.infoLabel, { color: theme.mutedForeground }]}>
              Khoản vay
            </AppText>
            <AppText style={[styles.infoValue, { color: theme.foreground }]}>
              {purpose}
            </AppText>
          </View>

          {/* Dòng 2: Số phần */}
          <View style={styles.infoRow}>
            <AppText style={[styles.infoLabel, { color: theme.mutedForeground }]}>
              Số phần
            </AppText>
            <AppText style={[styles.infoValue, { color: theme.foreground }]}>
              {quantity} phần
            </AppText>
          </View>

          {/* Dòng 3: Hệ số lãi suất */}
          <View style={[styles.infoRow, { marginTop: 12 }]}>
            <AppText style={[styles.infoLabel, { color: theme.mutedForeground }]}>
              Hệ số lãi suất
            </AppText>
            <AppText style={[styles.infoValue, { color: '#10B981', fontWeight: '800' }]}>
              {annualRate.toFixed(1)}%/năm
            </AppText>
          </View>

          {/* Dòng 4: Tổng nhận dự kiến */}
          <View style={styles.infoRow}>
            <AppText style={[styles.infoLabel, { color: theme.mutedForeground }]}>
              Tổng nhận dự kiến
            </AppText>
            <AppText style={[styles.infoValue, { color: theme.foreground }]}>
              {formatVnd(totalExpectedIncome)}
            </AppText>
          </View>

          {/* Đường phân cách */}
          <View style={[styles.cardDivider, { backgroundColor: theme.border }]} />

          {/* Dòng 5: TỔNG THANH TOÁN */}
          <View style={styles.totalRow}>
            <AppText style={[styles.totalLabel, { color: theme.mutedForeground }]}>
              TỔNG THANH TOÁN
            </AppText>
            <AppText style={[styles.totalValue, { color: theme.foreground }]}>
              {formatVnd(investmentAmount)}
            </AppText>
          </View>
        </View>

        {/* Checkbox điều khoản */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => setAgreed((prev) => !prev)}
          style={styles.agreementRow}
        >
          <View
            style={[
              styles.checkboxBox,
              {
                backgroundColor: agreed ? theme.primary : theme.input,
                borderColor: agreed ? theme.primary : theme.border,
              },
            ]}
          >
            {agreed ? <Check color="#FFFFFF" size={14} strokeWidth={3} /> : null}
          </View>

          <AppText style={[styles.agreementText, { color: theme.mutedForeground }]}>
            Tôi đã đọc và đồng ý với{' '}
            <AppText style={{ fontWeight: '700', color: theme.foreground }}>
              Điều khoản đầu tư
            </AppText>{' '}
            &{' '}
            <AppText style={{ fontWeight: '700', color: theme.foreground }}>
              Chính sách bảo mật
            </AppText>{' '}
            của P2P.
          </AppText>
        </TouchableOpacity>
      </ScrollView>

      {/* Footer: Nút Xác nhận đầu tư */}
      <View style={[styles.footer, { backgroundColor: theme.surface, borderTopColor: theme.border }]}>
        <AppButton
          disabled={!agreed}
          onPress={handleConfirmPress}
          style={styles.confirmButton}
        >
          <View style={styles.buttonContent}>
            <ShieldCheck color="#FFFFFF" size={18} />
            <AppText style={styles.confirmButtonText}>Xác nhận đầu tư</AppText>
          </View>
        </AppButton>
      </View>

      {/* Modal 1: Nhập mã PIN (Bottom Sheet) */}
      <Modal
        animationType="slide"
        onRequestClose={() => setPinModalVisible(false)}
        onShow={() => {
          setTimeout(() => pinInputRef.current?.focus(), 150);
        }}
        transparent
        visible={pinModalVisible}
      >
        <Pressable onPress={() => setPinModalVisible(false)} style={styles.modalBackdrop}>
          <Pressable style={[styles.pinSheetCard, { backgroundColor: theme.surface }]}>
            {/* Thanh grabber trên cùng */}
            <View style={styles.sheetHandleWrap}>
              <View style={[styles.sheetHandle, { backgroundColor: theme.border }]} />
            </View>

            {/* Tiêu đề & nút đóng X */}
            <View style={styles.sheetTitleRow}>
              <View style={{ width: 24 }} />
              <AppText style={[styles.sheetTitle, { color: theme.foreground }]}>
                Xác thực mã PIN
              </AppText>
              <TouchableOpacity
                hitSlop={10}
                onPress={() => setPinModalVisible(false)}
                style={styles.closeBtn}
              >
                <X color={theme.mutedForeground} size={20} />
              </TouchableOpacity>
            </View>

            <AppText style={[styles.sheetSubtitle, { color: theme.mutedForeground }]}>
              Nhập mã PIN để xác nhận đầu tư
            </AppText>

            {/* Biểu tượng khiên khóa ở giữa */}
            <View style={styles.pinShieldWrap}>
              <View style={[styles.pinShieldIconBox, { backgroundColor: theme.input }]}>
                <LockKeyhole color={theme.foreground} size={22} />
              </View>
            </View>

            {/* 6 ô vuông nhập PIN kèm TextInput thực tế phủ toàn bộ */}
            <View style={styles.pinBoxesContainer}>
              <View pointerEvents="none" style={styles.pinBoxesRow}>
                {[0, 1, 2, 3, 4, 5].map((index) => {
                  const char = pin[index];
                  const isFocused = pin.length === index;
                  return (
                    <View
                      key={index}
                      style={[
                        styles.pinBox,
                        {
                          backgroundColor: theme.input,
                          borderColor: isFocused ? theme.primary : theme.border,
                        },
                      ]}
                    >
                      {char ? (
                        <View style={[styles.pinDot, { backgroundColor: theme.foreground }]} />
                      ) : null}
                    </View>
                  );
                })}
              </View>

              {/* TextInput thực tế phủ lên toàn bộ 6 ô để nhận sự kiện chạm native */}
              <TextInput
                autoFocus
                caretHidden
                keyboardType="number-pad"
                maxLength={6}
                onChangeText={handlePinChange}
                ref={pinInputRef}
                style={styles.realOverlayInput}
                value={pin}
              />
            </View>

            {/* Quên mã PIN & Hướng dẫn */}
            <TouchableOpacity
              onPress={() =>
                Alert.alert(
                  'Quên mã PIN',
                  'Vui lòng liên hệ bộ phận hỗ trợ hoặc vào cài đặt tài khoản để đặt lại mã PIN.',
                )
              }
              style={{ marginTop: 26, alignItems: 'center' }}
            >
              <AppText style={[styles.forgotPinText, { color: theme.primary }]}>
                Quên mã PIN?
              </AppText>
            </TouchableOpacity>

            <AppText style={[styles.pinGuideText, { color: theme.mutedForeground }]}>
              Nhấn vào ô bất kỳ để mở bàn phím số
            </AppText>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Modal 2: Xác thực Smart OTP (Center Dialog Card) */}
      <Modal
        animationType="fade"
        onRequestClose={() => setOtpModalVisible(false)}
        transparent
        visible={otpModalVisible}
      >
        <Pressable onPress={() => setOtpModalVisible(false)} style={styles.otpModalBackdrop}>
          <Pressable style={[styles.otpCard, { backgroundColor: theme.surface }]}>
            {/* Header màu xanh lá sẫm / theme brand */}
            <View style={[styles.otpHeaderBar, { backgroundColor: isDark ? '#142E26' : '#193B32' }]}>
              <View style={styles.otpHeaderLeft}>
                <View style={styles.otpShieldBox}>
                  <ShieldCheck color="#FFFFFF" size={18} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={styles.otpHeaderTitle}>
                    Xác thực Smart OTP
                  </AppText>
                  <AppText numberOfLines={1} style={styles.otpHeaderSub}>
                    Xác nhận đầu tư {formatVnd(investmentAmount)} vào khoản vay
                  </AppText>
                </View>
              </View>

              {/* Vòng tròn đếm ngược */}
              <View style={styles.otpTimerBadge}>
                <AppText style={styles.otpTimerBadgeText}>
                  {otpTimer}
                </AppText>
              </View>
            </View>

            {/* Thân card */}
            <View style={styles.otpBody}>
              {/* Chip: Đã tự động điền mã OTP */}
              <View style={[styles.autoFillPill, { backgroundColor: theme.input }]}>
                <Zap color={theme.foreground} size={13} />
                <AppText style={[styles.autoFillText, { color: theme.foreground }]}>
                  Đã tự động điền mã OTP
                </AppText>
              </View>

              <AppText style={[styles.otpActionLabel, { color: theme.mutedForeground }]}>
                Xác nhận Đầu tư
              </AppText>

              {/* 6 ô hiển thị mã OTP */}
              <View style={styles.otpDigitsRow}>
                {smartOtp.split('').map((digit, idx) => (
                  <View
                    key={idx}
                    style={[
                      styles.otpDigitBox,
                      {
                        backgroundColor: theme.surface,
                        borderColor: idx === 0 ? theme.primary : theme.border,
                      },
                    ]}
                  >
                    <AppText style={[styles.otpDigitText, { color: theme.foreground }]}>
                      {digit}
                    </AppText>
                  </View>
                ))}
              </View>

              {/* Thanh progress bar đếm ngược */}
              <View style={[styles.otpProgressTrack, { backgroundColor: theme.border }]}>
                <View
                  style={[
                    styles.otpProgressFill,
                    {
                      backgroundColor: isDark ? '#10B981' : '#193B32',
                      width: `${(otpTimer / 30) * 100}%`,
                    },
                  ]}
                />
              </View>

              <AppText style={[styles.otpTimerText, { color: theme.mutedForeground }]}>
                Mã đổi sau {otpTimer}s
              </AppText>

              {errorMessage ? (
                <AppText color="destructive" style={{ fontSize: 12.5, textAlign: 'center', marginTop: 8 }}>
                  {errorMessage}
                </AppText>
              ) : null}

              {/* 2 nút Hủy và Xác nhận */}
              <View style={styles.otpActionButtons}>
                <TouchableOpacity
                  onPress={() => setOtpModalVisible(false)}
                  style={[styles.otpCancelBtn, { backgroundColor: theme.input }]}
                >
                  <AppText style={[styles.otpCancelText, { color: theme.foreground }]}>
                    Hủy
                  </AppText>
                </TouchableOpacity>

                <TouchableOpacity
                  disabled={submitting}
                  onPress={() => void handleExecuteInvestment()}
                  style={[styles.otpConfirmBtn, { backgroundColor: isDark ? '#10B981' : '#193B32' }]}
                >
                  <AppText style={styles.otpConfirmText}>
                    {submitting ? 'Đang xử lý...' : 'Xác nhận'}
                  </AppText>
                </TouchableOpacity>
              </View>
            </View>
          </Pressable>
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

  /* Summary Card */
  summaryCard: {
    borderRadius: 24,
    borderWidth: 1,
    padding: 22,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 3 },
    shadowOpacity: 0.05,
    shadowRadius: 10,
    elevation: 2,
  },
  cardHeading: {
    fontSize: 16.5,
    fontWeight: '800',
    marginBottom: 20,
  },
  infoRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 14,
  },
  infoLabel: {
    fontSize: 13.5,
    fontWeight: '500',
  },
  infoValue: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  cardDivider: {
    height: 1,
    marginVertical: 18,
    width: '100%',
  },
  totalRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  totalLabel: {
    fontSize: 12.5,
    fontWeight: '700',
    letterSpacing: 0.5,
  },
  totalValue: {
    fontSize: 21,
    fontWeight: '900',
    letterSpacing: -0.5,
  },

  /* Agreement */
  agreementRow: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 12,
    marginTop: 22,
    paddingHorizontal: 6,
  },
  checkboxBox: {
    width: 22,
    height: 22,
    borderRadius: 6,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 2,
  },
  agreementText: {
    flex: 1,
    fontSize: 12.5,
    lineHeight: 18,
  },

  /* Footer */
  footer: {
    padding: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  confirmButton: {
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
  confirmButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },

  /* Modal 1: Bottom Sheet PIN */
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  pinSheetCard: {
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    paddingHorizontal: 22,
    paddingBottom: 36,
    paddingTop: 12,
  },
  sheetHandleWrap: {
    alignItems: 'center',
    marginBottom: 8,
  },
  sheetHandle: {
    width: 38,
    height: 4,
    borderRadius: 2,
  },
  sheetTitleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  sheetTitle: {
    fontSize: 16.5,
    fontWeight: '800',
    textAlign: 'center',
  },
  closeBtn: {
    width: 32,
    height: 32,
    alignItems: 'center',
    justifyContent: 'center',
  },
  sheetSubtitle: {
    fontSize: 13,
    textAlign: 'center',
    marginTop: 4,
  },
  pinShieldWrap: {
    alignItems: 'center',
    marginTop: 18,
    marginBottom: 20,
  },
  pinShieldIconBox: {
    width: 48,
    height: 48,
    borderRadius: 24,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinBoxesContainer: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    height: 56,
  },
  pinBoxesRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 10,
    width: '100%',
  },
  pinBox: {
    width: 46,
    height: 54,
    borderRadius: 14,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  pinDot: {
    width: 13,
    height: 13,
    borderRadius: 6.5,
  },
  realOverlayInput: {
    ...StyleSheet.absoluteFillObject,
    opacity: 0.01,
    color: 'transparent',
    backgroundColor: 'transparent',
  },
  forgotPinText: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  pinGuideText: {
    fontSize: 12,
    textAlign: 'center',
    marginTop: 10,
  },

  /* Modal 2: Center Dialog Smart OTP */
  otpModalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 20,
  },
  otpCard: {
    width: '100%',
    maxWidth: 380,
    borderRadius: 24,
    overflow: 'hidden',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.12,
    shadowRadius: 16,
    elevation: 8,
  },
  otpHeaderBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 18,
    paddingVertical: 14,
    gap: 10,
  },
  otpHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    flex: 1,
  },
  otpShieldBox: {
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpHeaderTitle: {
    fontSize: 15.5,
    fontWeight: '800',
    color: '#FFFFFF',
  },
  otpHeaderSub: {
    fontSize: 11.5,
    color: 'rgba(255, 255, 255, 0.85)',
    marginTop: 1,
  },
  otpTimerBadge: {
    width: 32,
    height: 32,
    borderRadius: 16,
    backgroundColor: '#FFFFFF',
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpTimerBadgeText: {
    fontSize: 13.5,
    fontWeight: '800',
    color: '#193B32',
  },
  otpBody: {
    padding: 20,
    alignItems: 'center',
  },
  autoFillPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 6,
    borderRadius: 12,
    marginBottom: 14,
  },
  autoFillText: {
    fontSize: 12,
    fontWeight: '600',
  },
  otpActionLabel: {
    fontSize: 13,
    fontWeight: '600',
    marginBottom: 14,
  },
  otpDigitsRow: {
    flexDirection: 'row',
    justifyContent: 'center',
    gap: 8,
    width: '100%',
  },
  otpDigitBox: {
    width: 44,
    height: 48,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpDigitText: {
    fontSize: 20,
    fontWeight: '800',
  },
  otpProgressTrack: {
    height: 3.5,
    borderRadius: 2,
    width: '100%',
    marginTop: 18,
    overflow: 'hidden',
  },
  otpProgressFill: {
    height: '100%',
  },
  otpTimerText: {
    fontSize: 11.5,
    marginTop: 6,
  },
  otpActionButtons: {
    flexDirection: 'row',
    gap: 12,
    width: '100%',
    marginTop: 20,
  },
  otpCancelBtn: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpCancelText: {
    fontSize: 14,
    fontWeight: '700',
  },
  otpConfirmBtn: {
    flex: 1,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  otpConfirmText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '800',
  },
});
