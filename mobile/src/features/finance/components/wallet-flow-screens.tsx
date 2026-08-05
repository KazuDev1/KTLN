import { ArrowDownLeft, ArrowUpRight, Landmark } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';

import { AppButton } from '@/components/ui/app-button';
import { AppInput } from '@/components/ui/app-input';
import { AppText } from '@/components/ui/app-text';
import { ErrorMessage } from '@/components/ui/error-message';
import { GradientHeader } from '@/features/finance/components/account-screens';
import { useTheme } from '@/hooks/use-theme';

export function DepositScreen() {
  const router = useRouter();
  const theme = useTheme();
  const [amount, setAmount] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();

  const presetAmounts = ['100000', '500000', '1000000', '5000000'];

  const handleDeposit = () => {
    const num = Number(amount);
    if (!num || num < 50000) {
      return setError('Số tiền nạp tối thiểu là 50.000 ₫');
    }
    setLoading(true);
    setError(undefined);
    setTimeout(() => {
      setLoading(false);
      router.back();
    }, 1000);
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />

      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/wallet'))}
        subtitle="Chọn số tiền và phương thức thanh toán"
        title="Nạp tiền vào ví"
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 12,
          paddingTop: 10,
          paddingBottom: 24,
          alignItems: 'center',
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: 440, gap: 12 }}>
          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              padding: 16,
              width: '100%',
            }}
          >
            {/* Header Row */}
            <View style={{ alignItems: 'center', flexDirection: 'row', marginBottom: 12 }}>
              <View
                style={{
                  backgroundColor: '#D1FAE5',
                  borderRadius: 10,
                  marginRight: 12,
                  padding: 8,
                }}
              >
                <ArrowDownLeft color="#10B981" size={20} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                  Nạp tiền qua Chuyển khoản QR / Ngân hàng
                </AppText>
                <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                  Tiền vào ví ngay lập tức sau khi xác nhận
                </AppText>
              </View>
            </View>

            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, marginBottom: 12 }} />

            <View style={{ gap: 12 }}>
              <AppInput
                keyboardType="number-pad"
                label="Số tiền nạp (VNĐ)"
                onChangeText={(text) => {
                  setError(undefined);
                  setAmount(text.replace(/[^0-9]/g, ''));
                }}
                placeholder="Nhập số tiền (VD: 500000)"
                value={amount}
              />

              {/* Quick Amounts */}
              <View style={{ flexDirection: 'row', gap: 8, flexWrap: 'wrap' }}>
                {presetAmounts.map((val) => (
                  <TouchableOpacity
                    key={val}
                    activeOpacity={0.7}
                    onPress={() => {
                      setError(undefined);
                      setAmount(val);
                    }}
                    style={{
                      backgroundColor: amount === val ? theme.primary : theme.background,
                      borderColor: amount === val ? theme.primary : theme.border,
                      borderRadius: 20,
                      borderWidth: 1,
                      paddingHorizontal: 12,
                      paddingVertical: 6,
                    }}
                  >
                    <AppText
                      style={{
                        color: amount === val ? '#FFFFFF' : theme.foreground,
                        fontSize: 12,
                        fontWeight: '600',
                      }}
                      variant="caption"
                    >
                      {Number(val).toLocaleString('vi-VN')} ₫
                    </AppText>
                  </TouchableOpacity>
                ))}
              </View>

              <ErrorMessage message={error} />

              <AppButton disabled={!amount} loading={loading} onPress={handleDeposit} style={{ marginTop: 8 }}>
                Xác nhận nạp tiền
              </AppButton>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

export function WithdrawScreen() {
  const router = useRouter();
  const theme = useTheme();
  const [amount, setAmount] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();

  const handleWithdraw = () => {
    const num = Number(amount);
    if (!num || num < 50000) {
      return setError('Số tiền rút tối thiểu là 50.000 ₫');
    }
    setLoading(true);
    setError(undefined);
    setTimeout(() => {
      setLoading(false);
      router.back();
    }, 1000);
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />

      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/wallet'))}
        subtitle="Rút tiền từ ví về tài khoản ngân hàng chính chủ"
        title="Rút tiền về tài khoản"
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 12,
          paddingTop: 10,
          paddingBottom: 24,
          alignItems: 'center',
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: 440, gap: 12 }}>
          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              padding: 16,
              width: '100%',
            }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', marginBottom: 12 }}>
              <View
                style={{
                  backgroundColor: '#DBEAFE',
                  borderRadius: 10,
                  marginRight: 12,
                  padding: 8,
                }}
              >
                <ArrowUpRight color="#2563EB" size={20} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                  Tài khoản nhận tiền
                </AppText>
                <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                  Chỉ rút về tài khoản ngân hàng chính chủ đã eKYC
                </AppText>
              </View>
            </View>

            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, marginBottom: 12 }} />

            <View style={{ gap: 12 }}>
              <View style={{ backgroundColor: theme.background, borderRadius: 12, padding: 12, gap: 4 }}>
                <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                  Số dư khả dụng để rút
                </AppText>
                <AppText style={{ color: theme.primary, fontSize: 20, fontWeight: '700' }}>
                  0 ₫
                </AppText>
              </View>

              <AppInput
                keyboardType="number-pad"
                label="Số tiền rút (VNĐ)"
                onChangeText={(text) => {
                  setError(undefined);
                  setAmount(text.replace(/[^0-9]/g, ''));
                }}
                placeholder="Nhập số tiền muốn rút"
                value={amount}
              />

              <ErrorMessage message={error} />

              <AppButton disabled={!amount} loading={loading} onPress={handleWithdraw} style={{ marginTop: 8 }}>
                Xác nhận rút tiền
              </AppButton>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

export function AddBankAccountScreen() {
  const router = useRouter();
  const theme = useTheme();
  const [bankName, setBankName] = useState('');
  const [accountNumber, setAccountNumber] = useState('');
  const [accountHolder, setAccountHolder] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();

  const handleAddBank = () => {
    if (!bankName || !accountNumber || !accountHolder) {
      return setError('Vui lòng điền đầy đủ thông tin tài khoản ngân hàng');
    }
    setLoading(true);
    setError(undefined);
    setTimeout(() => {
      setLoading(false);
      router.back();
    }, 1000);
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />

      <GradientHeader
        onBack={() => (router.canGoBack() ? router.back() : router.replace('/wallet'))}
        subtitle="Liên kết ngân hàng để nhận tiền rút tự động"
        title="Thêm tài khoản ngân hàng"
      />

      <ScrollView
        contentContainerStyle={{
          paddingHorizontal: 12,
          paddingTop: 10,
          paddingBottom: 24,
          alignItems: 'center',
        }}
        showsVerticalScrollIndicator={false}
      >
        <View style={{ width: '100%', maxWidth: 440, gap: 12 }}>
          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              padding: 16,
              width: '100%',
            }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', marginBottom: 12 }}>
              <View
                style={{
                  backgroundColor: '#F3E8FF',
                  borderRadius: 10,
                  marginRight: 12,
                  padding: 8,
                }}
              >
                <Landmark color="#8B5CF6" size={20} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={{ fontSize: 13, fontWeight: '700' }} variant="bodyStrong">
                  Thông tin tài khoản chính chủ
                </AppText>
                <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                  Tên chủ tài khoản phải trùng với thông tin eKYC
                </AppText>
              </View>
            </View>

            <View style={{ borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: theme.border, marginBottom: 12 }} />

            <View style={{ gap: 12 }}>
              <AppInput
                label="Ngân hàng"
                onChangeText={setBankName}
                placeholder="VD: Vietcombank, Techcombank, MB Bank..."
                value={bankName}
              />
              <AppInput
                keyboardType="number-pad"
                label="Số tài khoản"
                onChangeText={setAccountNumber}
                placeholder="Nhập số tài khoản ngân hàng"
                value={accountNumber}
              />
              <AppInput
                label="Tên chủ tài khoản (Viết hoa không dấu)"
                onChangeText={(text) => setAccountHolder(text.toUpperCase())}
                placeholder="VD: NGUYEN VAN A"
                value={accountHolder}
              />

              <ErrorMessage message={error} />

              <AppButton
                disabled={!bankName || !accountNumber || !accountHolder}
                loading={loading}
                onPress={handleAddBank}
                style={{ marginTop: 8 }}
              >
                Liên kết tài khoản
              </AppButton>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
