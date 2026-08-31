import React, { useState, useEffect } from 'react';
import {
  Alert,
  ScrollView,
  StyleSheet,
  Switch,
  TextInput,
  TouchableOpacity,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';
import {
  ArrowRightLeft,
  CheckCircle2,
  Clock,
  Coins,
  Filter,
  Percent,
  SlidersHorizontal,
  Sparkles,
  Zap,
} from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';
import * as SecureStore from 'expo-secure-store';

import { AppText } from '@/components/ui/app-text';
import { AppButton } from '@/components/ui/app-button';
import { useTheme } from '@/hooks/use-theme';
import { formatVnd } from '@/features/finance/utils/formatters';

const STORAGE_KEY = 'investor_order_matching_criteria';

export interface OrderMatchingCriteria {
  enabled: boolean;
  amountPerLoan: number;
  minInterestRate: number;
  terms: number[];
  riskLevels: ('LOW' | 'MEDIUM' | 'HIGH')[];
}

const DEFAULT_CRITERIA: OrderMatchingCriteria = {
  enabled: true,
  amountPerLoan: 2000000,
  minInterestRate: 14,
  terms: [3, 6, 12],
  riskLevels: ['LOW', 'MEDIUM'],
};

const AMOUNT_PRESETS = [1000000, 2000000, 5000000, 10000000];
const RATE_PRESETS = [12, 14, 16, 18];
const TERM_OPTIONS = [
  { label: '3 tháng', value: 3 },
  { label: '6 tháng', value: 6 },
  { label: '9 tháng', value: 9 },
  { label: '12 tháng', value: 12 },
];
const RISK_OPTIONS: { key: 'LOW' | 'MEDIUM' | 'HIGH'; label: string; desc: string; tone: string }[] = [
  { key: 'LOW', label: 'Hạng A (Thấp)', desc: 'Rủi ro thấp · An toàn vốn', tone: '#10B981' },
  { key: 'MEDIUM', label: 'Hạng B (Vừa)', desc: 'Cân bằng · Lợi nhuận tốt', tone: '#F59E0B' },
  { key: 'HIGH', label: 'Hạng C (Cao)', desc: 'Lợi nhuận cao · Rủi ro cao', tone: '#EF4444' },
];

export function OrderMatchingScreen() {
  const theme = useTheme();
  const [criteria, setCriteria] = useState<OrderMatchingCriteria>(DEFAULT_CRITERIA);
  const [isSaved, setIsSaved] = useState(false);

  useEffect(() => {
    SecureStore.getItemAsync(STORAGE_KEY).then((data) => {
      if (data) {
        try {
          setCriteria(JSON.parse(data));
        } catch {
          // ignore parsing error
        }
      }
    });
  }, []);

  const handleSave = async () => {
    await SecureStore.setItemAsync(STORAGE_KEY, JSON.stringify(criteria));
    setIsSaved(true);
    setTimeout(() => setIsSaved(false), 2500);
    Alert.alert('Thành công', 'Đã lưu cấu hình tiêu chí khớp lệnh tự động!');
  };

  const toggleTerm = (term: number) => {
    setCriteria((prev) => {
      const exists = prev.terms.includes(term);
      const next = exists ? prev.terms.filter((t) => t !== term) : [...prev.terms, term];
      return { ...prev, terms: next.length ? next : [term] };
    });
  };

  const toggleRisk = (risk: 'LOW' | 'MEDIUM' | 'HIGH') => {
    setCriteria((prev) => {
      const exists = prev.riskLevels.includes(risk);
      const next = exists ? prev.riskLevels.filter((r) => r !== risk) : [...prev.riskLevels, risk];
      return { ...prev, riskLevels: next.length ? next : [risk] };
    });
  };

  return (
    <SafeAreaView edges={['top']} style={[styles.container, { backgroundColor: theme.background }]}>
      {/* Header */}
      <View style={[styles.header, { borderBottomColor: theme.border, backgroundColor: theme.surface }]}>
        <View style={styles.headerTitleWrap}>
          <SlidersHorizontal color={theme.primary} size={22} />
          <AppText style={{ fontSize: 18, fontWeight: '700' }}>Đặt lệnh tự động</AppText>
        </View>
        <AppText color="mutedForeground" style={{ fontSize: 12.5, marginTop: 4 }}>
          Cấu hình tiêu chí để hệ thống tự động khớp lệnh khi có khoản vay phù hợp.
        </AppText>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* 1. Trạng thái tự động khớp lệnh */}
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.cardHeader}>
            <View style={styles.rowCenter}>
              <View style={[styles.iconCircle, { backgroundColor: `${theme.primary}15` }]}>
                <Zap color={theme.primary} size={20} />
              </View>
              <View>
                <AppText style={{ fontSize: 15, fontWeight: '700' }}>Chế độ khớp lệnh</AppText>
                <AppText color="mutedForeground" style={{ fontSize: 12 }}>
                  {criteria.enabled ? 'Đang hoạt động · Sẵn sàng khớp' : 'Tạm dừng tự động'}
                </AppText>
              </View>
            </View>
            <Switch
              trackColor={{ false: '#94A3B8', true: theme.primary }}
              thumbColor="#FFFFFF"
              value={criteria.enabled}
              onValueChange={(val) => setCriteria((prev) => ({ ...prev, enabled: val }))}
            />
          </View>
        </View>

        {/* 2. Số tiền mỗi lệnh */}
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.cardTitleWrap}>
            <Coins color={theme.primary} size={18} />
            <AppText style={styles.cardTitle}>Số tiền đầu tư / khoản vay</AppText>
          </View>
          <AppText color="mutedForeground" style={styles.cardDesc}>
            Số tiền tối đa bạn muốn rót vào mỗi hồ sơ vay để phân tán rủi ro.
          </AppText>

          <View style={[styles.amountDisplay, { backgroundColor: theme.input, borderColor: theme.border }]}>
            <AppText style={[styles.amountText, { color: theme.primary }]}>
              {formatVnd(criteria.amountPerLoan)}
            </AppText>
          </View>

          <View style={styles.presetRow}>
            {AMOUNT_PRESETS.map((amt) => (
              <TouchableOpacity
                key={amt}
                onPress={() => setCriteria((prev) => ({ ...prev, amountPerLoan: amt }))}
                style={[
                  styles.presetChip,
                  {
                    backgroundColor: criteria.amountPerLoan === amt ? `${theme.primary}15` : theme.input,
                    borderColor: criteria.amountPerLoan === amt ? theme.primary : theme.border,
                  },
                ]}
              >
                <AppText
                  style={{
                    fontSize: 12,
                    fontWeight: criteria.amountPerLoan === amt ? '700' : '500',
                    color: criteria.amountPerLoan === amt ? theme.primary : theme.mutedForeground,
                  }}
                >
                  {amt / 1000000} triệu
                </AppText>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* 3. Lãi suất tối thiểu */}
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.cardTitleWrap}>
            <Percent color={theme.primary} size={18} />
            <AppText style={styles.cardTitle}>Lãi suất kỳ vọng tối thiểu</AppText>
          </View>
          <AppText color="mutedForeground" style={styles.cardDesc}>
            Chỉ khớp lệnh với các khoản vay có lãi suất từ mức này trở lên.
          </AppText>

          <View style={styles.presetRow}>
            {RATE_PRESETS.map((rate) => (
              <TouchableOpacity
                key={rate}
                onPress={() => setCriteria((prev) => ({ ...prev, minInterestRate: rate }))}
                style={[
                  styles.presetChip,
                  {
                    backgroundColor: criteria.minInterestRate === rate ? `${theme.primary}15` : theme.input,
                    borderColor: criteria.minInterestRate === rate ? theme.primary : theme.border,
                  },
                ]}
              >
                <AppText
                  style={{
                    fontSize: 13,
                    fontWeight: criteria.minInterestRate === rate ? '700' : '500',
                    color: criteria.minInterestRate === rate ? theme.primary : theme.mutedForeground,
                  }}
                >
                  ≥ {rate}%/năm
                </AppText>
              </TouchableOpacity>
            ))}
          </View>
        </View>

        {/* 4. Khẩu vị rủi ro */}
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.cardTitleWrap}>
            <Filter color={theme.primary} size={18} />
            <AppText style={styles.cardTitle}>Khẩu vị rủi ro & Xếp hạng AI</AppText>
          </View>
          <AppText color="mutedForeground" style={styles.cardDesc}>
            Chọn một hoặc nhiều phân khúc rủi ro bạn chấp nhận tham gia.
          </AppText>

          <View style={{ gap: 8, marginTop: 8 }}>
            {RISK_OPTIONS.map((opt) => {
              const selected = criteria.riskLevels.includes(opt.key);
              return (
                <TouchableOpacity
                  key={opt.key}
                  onPress={() => toggleRisk(opt.key)}
                  style={[
                    styles.riskRow,
                    {
                      backgroundColor: selected ? `${opt.tone}10` : theme.input,
                      borderColor: selected ? opt.tone : theme.border,
                    },
                  ]}
                >
                  <View style={{ flex: 1 }}>
                    <AppText style={{ fontSize: 13.5, fontWeight: '700', color: opt.tone }}>
                      {opt.label}
                    </AppText>
                    <AppText color="mutedForeground" style={{ fontSize: 11.5, marginTop: 2 }}>
                      {opt.desc}
                    </AppText>
                  </View>
                  {selected && <CheckCircle2 color={opt.tone} size={18} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* 5. Kỳ hạn khoản vay */}
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.cardTitleWrap}>
            <Clock color={theme.primary} size={18} />
            <AppText style={styles.cardTitle}>Kỳ hạn vay</AppText>
          </View>
          <AppText color="mutedForeground" style={styles.cardDesc}>
            Các kỳ hạn thanh toán chấp nhận khớp lệnh.
          </AppText>

          <View style={styles.presetRow}>
            {TERM_OPTIONS.map((item) => {
              const active = criteria.terms.includes(item.value);
              return (
                <TouchableOpacity
                  key={item.value}
                  onPress={() => toggleTerm(item.value)}
                  style={[
                    styles.presetChip,
                    {
                      backgroundColor: active ? `${theme.primary}15` : theme.input,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <AppText
                    style={{
                      fontSize: 12.5,
                      fontWeight: active ? '700' : '500',
                      color: active ? theme.primary : theme.mutedForeground,
                    }}
                  >
                    {item.label}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Nút lưu cấu hình */}
        <AppButton
          onPress={handleSave}
          style={{ marginTop: 8, minHeight: 48, borderRadius: 12 }}
        >
          <View style={styles.rowCenter}>
            <Sparkles color="#FFFFFF" size={18} />
            <AppText style={{ color: '#FFFFFF', fontWeight: '700', fontSize: 15, marginLeft: 8 }}>
              {isSaved ? 'Đã lưu tiêu chí' : 'Lưu tiêu chí khớp lệnh'}
            </AppText>
          </View>
        </AppButton>
      </ScrollView>
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    paddingHorizontal: 16,
    paddingTop: 8,
    paddingBottom: 12,
    borderBottomWidth: 1,
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  scrollContent: {
    padding: 16,
    gap: 12,
    paddingBottom: 40,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    gap: 8,
  },
  cardHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  cardTitle: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  cardDesc: {
    fontSize: 12,
    lineHeight: 16,
  },
  rowCenter: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
  },
  iconCircle: {
    width: 38,
    height: 38,
    borderRadius: 19,
    alignItems: 'center',
    justifyContent: 'center',
  },
  amountDisplay: {
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 10,
    paddingHorizontal: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginVertical: 4,
  },
  amountText: {
    fontSize: 20,
    fontWeight: '800',
  },
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    marginTop: 4,
  },
  presetChip: {
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 9,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  riskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    padding: 12,
    borderRadius: 10,
    borderWidth: 1,
  },
});
