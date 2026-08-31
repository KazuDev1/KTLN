import React, { useState, useMemo, useCallback } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import { useLocalSearchParams, useRouter } from 'expo-router';
import {
  ArrowLeft,
  ArrowRight,
  CheckCircle2,
  Moon,
  ShieldCheck,
  Sun,
  Wallet,
} from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { AppButton } from '@/components/ui/app-button';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import {
  financeApi,
  useFinanceResource,
} from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';

const UNIT_AMOUNT = 500000; // 500.000 VNĐ / phần

export function InvestPaymentSourceScreen() {
  const router = useRouter();
  const { loanId, quantity: quantityParam } = useLocalSearchParams<{
    loanId?: string;
    quantity?: string;
  }>();

  const theme = useTheme();
  const { isDark, setMode } = useAppTheme();
  const currentUser = useAuthStore((s) => s.currentUser);

  const quantity = Math.max(1, Number(quantityParam) || 1);
  const investmentAmount = quantity * UNIT_AMOUNT;

  // Lấy dữ liệu khoản vay từ API
  const resource = useFinanceResource(useCallback(() => financeApi.marketplace(), []));
  const currentLoan = useMemo(() => {
    return resource.data?.find((item) => item.id === loanId) ?? null;
  }, [resource.data, loanId]);

  // Ví thanh toán mặc định
  const [selectedWalletId, setSelectedWalletId] = useState<string>('my_wallet_primary');
  // Số dư giả định chuẩn ngân hàng P2P
  const walletBalance = 500000000; // 500.000.000 đ
  const isSufficient = walletBalance >= investmentAmount;
  const walletAccountNumber = currentUser?.phoneNumber
    ? `000${currentUser.phoneNumber.slice(-6)}`
    : '000000008';

  const handleContinue = () => {
    if (!isSufficient) {
      Alert.alert('Số dư không đủ', 'Số dư trong ví không đủ để thực hiện khoản đầu tư này.');
      return;
    }
    router.push({
      pathname: '/investments/confirmation',
      params: {
        loanId: loanId || '',
        quantity: String(quantity),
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
            Chọn ví thanh toán
          </AppText>

          <View style={styles.headerRight}>
            <TouchableOpacity
              onPress={() => setMode(isDark ? 'light' : 'dark')}
              style={[styles.iconCircle, { backgroundColor: theme.input }]}
            >
              {isDark ? <Sun color={theme.primary} size={17} /> : <Moon color={theme.foreground} size={17} />}
            </TouchableOpacity>
            <AppText style={[styles.stepText, { color: theme.mutedForeground }]}>3/4</AppText>
          </View>
        </View>

        {/* Step Indicator Line (75% for step 3 of 4) */}
        <View style={[styles.stepTrack, { backgroundColor: theme.border }]}>
          <View style={[styles.stepFill, { backgroundColor: theme.primary, width: '75%' }]} />
        </View>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* Subheader */}
        <AppText style={[styles.subHeaderTitle, { color: theme.mutedForeground }]}>
          Chọn nguồn vốn thanh toán
        </AppText>

        {/* Thẻ chọn ví */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={() => setSelectedWalletId('my_wallet_primary')}
          style={[
            styles.walletCard,
            {
              backgroundColor: theme.surface,
              borderColor: selectedWalletId === 'my_wallet_primary' ? theme.foreground : theme.border,
            },
          ]}
        >
          {/* Trái: Icon ví + Tên ví + Số tài khoản ví */}
          <View style={styles.walletLeft}>
            <View style={[styles.walletIconBox, { backgroundColor: theme.input }]}>
              <Wallet color={theme.foreground} size={20} />
            </View>
            <View>
              <AppText style={[styles.walletName, { color: theme.foreground }]}>
                Ví của tôi
              </AppText>
              <AppText style={[styles.walletAccount, { color: theme.mutedForeground }]}>
                {walletAccountNumber}
              </AppText>
            </View>
          </View>

          {/* Phải: Số dư ví + Checkmark + Đủ số dư */}
          <View style={styles.walletRight}>
            <View style={styles.balanceRow}>
              <AppText style={[styles.balanceText, { color: theme.foreground }]}>
                {formatVnd(walletBalance)}
              </AppText>
              {selectedWalletId === 'my_wallet_primary' ? (
                <CheckCircle2 color="#10B981" fill="#10B981" size={18} />
              ) : null}
            </View>
            <AppText
              style={[
                styles.statusSubText,
                { color: isSufficient ? '#10B981' : theme.destructive },
              ]}
            >
              {isSufficient ? 'Đủ số dư' : 'Không đủ số dư'}
            </AppText>
          </View>
        </TouchableOpacity>
      </ScrollView>

      {/* Footer: Nút Tiếp tục */}
      <View style={[styles.footer, { backgroundColor: theme.surface, borderTopColor: theme.border }]}>
        <AppButton
          onPress={handleContinue}
          style={styles.continueButton}
        >
          <View style={styles.buttonContent}>
            <AppText style={styles.continueButtonText}>Tiếp tục</AppText>
            <ArrowRight color="#FFFFFF" size={18} />
          </View>
        </AppButton>
      </View>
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
  subHeaderTitle: {
    fontSize: 13.5,
    fontWeight: '600',
    marginBottom: 16,
  },

  /* Wallet Card */
  walletCard: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 18,
    borderRadius: 22,
    borderWidth: 1.8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  walletLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 14,
  },
  walletIconBox: {
    width: 44,
    height: 44,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
  },
  walletName: {
    fontSize: 16,
    fontWeight: '800',
  },
  walletAccount: {
    fontSize: 12,
    marginTop: 2,
    fontWeight: '500',
  },
  walletRight: {
    alignItems: 'flex-end',
    gap: 4,
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  balanceText: {
    fontSize: 16,
    fontWeight: '800',
  },
  statusSubText: {
    fontSize: 11.5,
    fontWeight: '700',
  },

  /* Security */
  securityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingBottom: 16,
  },
  securityText: {
    fontSize: 12,
    fontWeight: '500',
  },

  /* Footer */
  footer: {
    padding: 16,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  continueButton: {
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
  continueButtonText: {
    color: '#FFFFFF',
    fontSize: 15,
    fontWeight: '800',
  },

  /* Modal */
  modalBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.5)',
    justifyContent: 'flex-end',
  },
  modalCard: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: 24,
    paddingBottom: 36,
  },
  modalTitle: {
    fontSize: 18,
    fontWeight: '800',
  },
  modalSubtitle: {
    fontSize: 13,
    marginTop: 4,
    marginBottom: 16,
    lineHeight: 18,
  },
  modalButtons: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginTop: 18,
  },
  modalCancelBtn: {
    paddingHorizontal: 20,
    paddingVertical: 12,
    borderRadius: 12,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
});
