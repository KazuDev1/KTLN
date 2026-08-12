import {
  ArrowDownToLine,
  ArrowUpFromLine,
  Calendar,
  CircleDollarSign,
  Filter,
  Landmark,
  PiggyBank,
  ReceiptText,
} from 'lucide-react-native';
import { useMemo, useState, useEffect } from 'react';
import { ScrollView, StyleSheet, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';

import { AppText } from '@/components/ui/app-text';
import { GradientHeader } from '@/features/finance/components/account-screens';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { iconSizes, typography } from '@/theme/tokens';

// --- MOCK DATA ---
type TransactionType = 'DEPOSIT' | 'WITHDRAW' | 'LOAN_DISBURSEMENT' | 'LOAN_REPAYMENT';
type TransactionStatus = 'SUCCESS' | 'PENDING' | 'FAILED';

interface Transaction {
  id: string;
  type: TransactionType;
  amount: number;
  date: string; // ISO string
  title: string;
  description: string;
  status: TransactionStatus;
  balanceAfterTx: number;
  category: string;
}

const MOCK_TRANSACTIONS: Transaction[] = [
  {
    id: 'tx_1',
    type: 'LOAN_DISBURSEMENT',
    amount: 50000000,
    date: new Date(Date.now() - 1000 * 60 * 60 * 2).toISOString(), // 2 hours ago
    title: 'Giải ngân khoản vay',
    description: 'Giải ngân HĐ Vay mua ô tô',
    status: 'SUCCESS',
    balanceAfterTx: 52000000,
    category: '🏦 Vay vốn',
  },
  {
    id: 'tx_2',
    type: 'WITHDRAW',
    amount: 20000000,
    date: new Date(Date.now() - 1000 * 60 * 60 * 24).toISOString(), // 1 day ago
    title: 'Rút tiền về ngân hàng',
    description: 'Rút tiền về Vietcombank *1234',
    status: 'SUCCESS',
    balanceAfterTx: 2000000,
    category: '💸 Rút tiền',
  },
  {
    id: 'tx_3',
    type: 'DEPOSIT',
    amount: 15000000,
    date: new Date(Date.now() - 1000 * 60 * 60 * 24 * 2).toISOString(), // 2 days ago
    title: 'Nạp tiền vào ví',
    description: 'Nạp tiền từ Techcombank *5678',
    status: 'SUCCESS',
    balanceAfterTx: 22000000,
    category: '💳 Nạp tiền',
  },
  {
    id: 'tx_4',
    type: 'LOAN_REPAYMENT',
    amount: 5400000,
    date: new Date(Date.now() - 1000 * 60 * 60 * 24 * 5).toISOString(),
    title: 'Thanh toán khoản vay',
    description: 'Thanh toán kỳ 1 HĐ Vay tiêu dùng',
    status: 'SUCCESS',
    balanceAfterTx: 7000000,
    category: '🧾 Hóa đơn',
  },
  {
    id: 'tx_5',
    type: 'DEPOSIT',
    amount: 6000000,
    date: new Date(Date.now() - 1000 * 60 * 60 * 24 * 10).toISOString(),
    title: 'Nạp tiền vào ví',
    description: 'Nạp tiền từ Momo',
    status: 'SUCCESS',
    balanceAfterTx: 12400000,
    category: '💳 Nạp tiền',
  },
  {
    id: 'tx_6',
    type: 'WITHDRAW',
    amount: 1200000,
    date: new Date(Date.now() - 1000 * 60 * 60 * 24 * 12).toISOString(),
    title: 'Thanh toán tiền điện',
    description: 'Thanh toán hóa đơn điện tháng 7',
    status: 'SUCCESS',
    balanceAfterTx: 11200000,
    category: '🧾 Hóa đơn',
  },
  {
    id: 'tx_7',
    type: 'LOAN_REPAYMENT',
    amount: 3000000,
    date: new Date(Date.now() - 1000 * 60 * 60 * 24 * 15).toISOString(),
    title: 'Thanh toán khoản vay',
    description: 'Thanh toán dư nợ thẻ tín dụng',
    status: 'SUCCESS',
    balanceAfterTx: 8200000,
    category: '🏦 Vay vốn',
  },
];

const TransactionSkeleton = ({ isLast }: { isLast: boolean }) => {
  const theme = useTheme();
  return (
    <View style={{ flex: 1, justifyContent: 'center' }}>
      <View style={{ alignItems: 'center', flexDirection: 'row', gap: 12 }}>
        <View style={{ backgroundColor: theme.border, borderRadius: 10, width: 34, height: 34, opacity: 0.5 }} />
        <View style={{ flex: 1, gap: 4 }}>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
            <View style={{ backgroundColor: theme.border, height: 14, width: '60%', borderRadius: 4, opacity: 0.5 }} />
            <View style={{ backgroundColor: theme.border, height: 14, width: '25%', borderRadius: 4, opacity: 0.5 }} />
          </View>
          <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', marginTop: 2 }}>
            <View style={{ backgroundColor: theme.border, height: 10, width: '40%', borderRadius: 4, opacity: 0.5 }} />
            <View style={{ backgroundColor: theme.border, height: 10, width: '35%', borderRadius: 4, opacity: 0.5 }} />
          </View>
          <View style={{ backgroundColor: theme.border, height: 12, width: '20%', borderRadius: 4, marginTop: 2, opacity: 0.5 }} />
        </View>
      </View>
      {!isLast && (
        <View
          style={{
            borderBottomWidth: 1,
            borderBottomColor: theme.border,
            marginTop: 12,
            position: 'absolute',
            bottom: 0,
            left: -16,
            right: -16,
          }}
        />
      )}
    </View>
  );
};

export function TransactionsScreen() {
  const theme = useTheme();
  const [isLoading, setIsLoading] = useState(true);

  useEffect(() => {
    // Simulate loading
    const timer = setTimeout(() => {
      setIsLoading(false);
    }, 1500);
    return () => clearTimeout(timer);
  }, []);

  // Filter logic
  const filteredTransactions = useMemo(() => {
    return MOCK_TRANSACTIONS;
  }, []);


  const renderIcon = (type: TransactionType) => {
    switch (type) {
      case 'DEPOSIT':
        return <ArrowDownToLine color="#10B981" size={18} />;
      case 'WITHDRAW':
        return <ArrowUpFromLine color="#6B7280" size={18} />;
      case 'LOAN_DISBURSEMENT':
        return <PiggyBank color="#3B82F6" size={18} />;
      case 'LOAN_REPAYMENT':
        return <ReceiptText color="#F59E0B" size={18} />;
      default:
        return <CircleDollarSign color="#6B7280" size={18} />;
    }
  };

  const renderAmount = (tx: Transaction) => {
    const isPositive = tx.type === 'DEPOSIT' || tx.type === 'LOAN_DISBURSEMENT';
    const prefix = isPositive ? '+' : '-';
    const color = isPositive ? theme.success : theme.destructive;
    return (
      <AppText style={{ color, fontSize: typography.fontSize.sm, fontWeight: '600' }}>
        {prefix}
        {formatVnd(tx.amount)}
      </AppText>
    );
  };

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />
      <GradientHeader
        subtitle="Lịch sử giao dịch ví và khoản vay"
        title="Quản lý giao dịch"
      />


      <View
        style={{
          flex: 1,
          alignItems: 'center',
          backgroundColor: theme.input,
        }}
      >
        <View style={{ width: '100%', maxWidth: 440, flex: 1, paddingHorizontal: 16 }}>
          {isLoading ? (
            Array.from({ length: 7 }).map((_, index) => (
              <TransactionSkeleton key={index} isLast={index === 6} />
            ))
          ) : (
            filteredTransactions.map((tx, index) => {
              const d = new Date(tx.date);
              const timeString = `${d.getHours().toString().padStart(2, '0')}:${d.getMinutes().toString().padStart(2, '0')}`;
              
              return (
                <View key={tx.id} style={{ flex: 1, justifyContent: 'center' }}>
                  <TouchableOpacity
                    activeOpacity={0.7}
                    style={{
                      alignItems: 'center',
                      flexDirection: 'row',
                      gap: 12,
                    }}
                  >
                    <View
                      style={{
                        backgroundColor: '#EFF6FF',
                        borderRadius: 10,
                        padding: 8,
                        alignItems: 'center',
                        justifyContent: 'center',
                      }}
                    >
                      {renderIcon(tx.type)}
                    </View>

                    <View style={{ flex: 1, gap: 2 }}>
                      {/* Row 1: Title and Amount */}
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' }}>
                        <AppText style={{ flex: 1, color: '#000000', fontSize: typography.fontSize.sm, fontWeight: '600', marginRight: 8 }} variant="bodyStrong">
                          {tx.title}
                        </AppText>
                        {renderAmount(tx)}
                      </View>
                      
                      {/* Row 2: Time and Balance */}
                      <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                        <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.xs }} variant="caption">
                          {timeString} - {d.getDate().toString().padStart(2, '0')}/{(d.getMonth() + 1).toString().padStart(2, '0')}
                        </AppText>
                        <AppText style={{ color: '#000000', fontSize: typography.fontSize.xs, fontWeight: '500' }}>
                          Số dư: {formatVnd(tx.balanceAfterTx)}
                        </AppText>
                      </View>

                      {/* Row 3: Category Chip */}
                      <View style={{ alignSelf: 'flex-start', backgroundColor: theme.border, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 4, marginTop: 0 }}>
                        <AppText color="mutedForeground" style={{ fontSize: typography.fontSize.xs, fontWeight: '600' }}>
                          {tx.category}
                        </AppText>
                      </View>
                    </View>
                  </TouchableOpacity>

                  {index < filteredTransactions.length - 1 && (
                    <View
                      style={{
                        borderBottomWidth: 1,
                        borderBottomColor: theme.border,
                        marginTop: 12,
                        position: 'absolute',
                        bottom: 0,
                        left: -16, // Stretch out of the paddingHorizontal: 16
                        right: -16,
                      }}
                    />
                  )}
                </View>
              );
            })
          )}
          
          {!isLoading && filteredTransactions.length === 0 && (
            <View style={{ padding: 32, alignItems: 'center', opacity: 0.5 }}>
              <Filter color={theme.mutedForeground} size={32} />
              <AppText style={{ marginTop: 12, fontSize: typography.fontSize.sm }} color="mutedForeground">
                Không tìm thấy giao dịch nào
              </AppText>
            </View>
          )}
        </View>
      </View>
    </View>
  );
}
