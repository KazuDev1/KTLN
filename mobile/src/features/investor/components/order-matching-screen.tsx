import React, { useState, useEffect } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { useSafeAreaInsets } from 'react-native-safe-area-context';
import {
  ArrowLeft,
  Check,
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
  { key: 'MEDIUM', label: 'Hạng B (Vừa)', desc: 'Cân bằng · Lợi nhuận ổn định', tone: '#F59E0B' },
  { key: 'HIGH', label: 'Hạng C (Cao)', desc: 'Lợi nhuận cao · Chấp nhận rủi ro', tone: '#EF4444' },
];

export function OrderMatchingScreen({ showBack = false }: { showBack?: boolean } = {}) {
  const router = useRouter();
  const theme = useTheme();
  const insets = useSafeAreaInsets();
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
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />

      {/* Header Gradient */}
      <View style={{ width: '100%' }}>
        <LinearGradient
          colors={[theme.primary, `${theme.primary}D8`]}
          end={{ x: 0, y: 1 }}
          start={{ x: 0, y: 0 }}
          style={{
            paddingTop: Math.max(insets.top, 12) + 4,
            paddingBottom: 12,
            paddingHorizontal: 14,
            width: '100%',
          }}
        >
          <View style={styles.headerTopRow}>
            {showBack ? (
              <Pressable hitSlop={10} onPress={() => (router.canGoBack() ? router.back() : router.replace('/settings'))} style={styles.headerBack}>
                <ArrowLeft color="#FFFFFF" size={18} />
              </Pressable>
            ) : null}
            <View style={styles.headerTitleWrap}>
              <SlidersHorizontal color="#FFFFFF" size={16} />
              <AppText style={styles.headerTitle}>
                Đặt lệnh tự động (Auto-Invest)
              </AppText>
            </View>
            <View style={[styles.activeStatusBadge, { backgroundColor: criteria.enabled ? '#10B98130' : 'rgba(255,255,255,0.2)' }]}>
              <View style={[styles.activeStatusDot, { backgroundColor: criteria.enabled ? '#10B981' : '#FFFFFF' }]} />
              <AppText style={styles.activeStatusText}>
                {criteria.enabled ? 'Đang bật' : 'Đang tắt'}
              </AppText>
            </View>
          </View>
          <AppText style={styles.headerSubtitle}>
            Hệ thống tự động khớp lệnh khi có khoản vay phù hợp với tiêu chí của bạn.
          </AppText>
        </LinearGradient>
      </View>

      <ScrollView contentContainerStyle={styles.scrollContent} showsVerticalScrollIndicator={false}>
        {/* 1. Trạng thái tự động khớp lệnh */}
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.cardHeaderRow}>
            <View style={styles.cardHeaderLeft}>
              <View style={[styles.iconSquare, { backgroundColor: `${theme.primary}15` }]}>
                <Zap color={theme.primary} size={15} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={styles.cardTitle}>Chế độ khớp lệnh</AppText>
                <AppText color="mutedForeground" style={styles.cardSubtitle}>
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
          <View style={styles.cardHeaderLeft}>
            <View style={[styles.iconSquare, { backgroundColor: `${theme.primary}15` }]}>
              <Coins color={theme.primary} size={15} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText style={styles.cardTitle}>Số tiền đầu tư / khoản vay</AppText>
              <AppText color="mutedForeground" style={styles.cardSubtitle}>
                Số tiền tối đa bạn muốn góp vào mỗi hồ sơ
              </AppText>
            </View>
          </View>

          <View style={[styles.amountDisplay, { backgroundColor: theme.input, borderColor: theme.border }]}>
            <AppText style={[styles.microLabel, { color: theme.mutedForeground }]}>MỨC ĐẦU TƯ MỖI KHOẢN VAY</AppText>
            <AppText style={[styles.amountText, { color: theme.primary }]}>
              {formatVnd(criteria.amountPerLoan)}
            </AppText>
          </View>

          <View style={styles.presetRow}>
            {AMOUNT_PRESETS.map((amt) => {
              const active = criteria.amountPerLoan === amt;
              return (
                <TouchableOpacity
                  key={amt}
                  activeOpacity={0.7}
                  onPress={() => setCriteria((prev) => ({ ...prev, amountPerLoan: amt }))}
                  style={[
                    styles.presetChip,
                    {
                      backgroundColor: active ? `${theme.primary}15` : theme.input,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <AppText
                    style={[
                      styles.presetChipText,
                      {
                        fontWeight: active ? '700' : '500',
                        color: active ? theme.primary : theme.mutedForeground,
                      },
                    ]}
                  >
                    {amt / 1000000} triệu
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* 3. Lãi suất tối thiểu */}
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.cardHeaderLeft}>
            <View style={[styles.iconSquare, { backgroundColor: `${theme.primary}15` }]}>
              <Percent color={theme.primary} size={15} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText style={styles.cardTitle}>Lãi suất kỳ vọng tối thiểu</AppText>
              <AppText color="mutedForeground" style={styles.cardSubtitle}>
                Chỉ khớp với các khoản vay từ mức lãi này trở lên
              </AppText>
            </View>
          </View>

          <View style={styles.presetRow}>
            {RATE_PRESETS.map((rate) => {
              const active = criteria.minInterestRate === rate;
              return (
                <TouchableOpacity
                  key={rate}
                  activeOpacity={0.7}
                  onPress={() => setCriteria((prev) => ({ ...prev, minInterestRate: rate }))}
                  style={[
                    styles.presetChip,
                    {
                      backgroundColor: active ? `${theme.primary}15` : theme.input,
                      borderColor: active ? theme.primary : theme.border,
                    },
                  ]}
                >
                  <AppText
                    style={[
                      styles.presetChipText,
                      {
                        fontWeight: active ? '700' : '500',
                        color: active ? theme.primary : theme.mutedForeground,
                      },
                    ]}
                  >
                    ≥ {rate}%/năm
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* 4. Khẩu vị rủi ro */}
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.cardHeaderLeft}>
            <View style={[styles.iconSquare, { backgroundColor: `${theme.primary}15` }]}>
              <Filter color={theme.primary} size={15} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText style={styles.cardTitle}>Khẩu vị rủi ro & Xếp hạng AI</AppText>
              <AppText color="mutedForeground" style={styles.cardSubtitle}>
                Chọn phân khúc xếp hạng tín nhiệm chấp nhận tham gia
              </AppText>
            </View>
          </View>

          <View style={{ gap: 6, marginTop: 2 }}>
            {RISK_OPTIONS.map((opt) => {
              const selected = criteria.riskLevels.includes(opt.key);
              return (
                <TouchableOpacity
                  key={opt.key}
                  activeOpacity={0.7}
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
                    <AppText style={[styles.riskTitle, { color: opt.tone }]}>
                      {opt.label}
                    </AppText>
                    <AppText color="mutedForeground" style={styles.riskDesc}>
                      {opt.desc}
                    </AppText>
                  </View>
                  {selected && <CheckCircle2 color={opt.tone} size={16} />}
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* 5. Kỳ hạn khoản vay */}
        <View style={[styles.card, { backgroundColor: theme.surface, borderColor: theme.border }]}>
          <View style={styles.cardHeaderLeft}>
            <View style={[styles.iconSquare, { backgroundColor: `${theme.primary}15` }]}>
              <Clock color={theme.primary} size={15} />
            </View>
            <View style={{ flex: 1 }}>
              <AppText style={styles.cardTitle}>Kỳ hạn vay</AppText>
              <AppText color="mutedForeground" style={styles.cardSubtitle}>
                Các kỳ hạn thanh toán chấp nhận khớp lệnh
              </AppText>
            </View>
          </View>

          <View style={styles.presetRow}>
            {TERM_OPTIONS.map((item) => {
              const active = criteria.terms.includes(item.value);
              return (
                <TouchableOpacity
                  key={item.value}
                  activeOpacity={0.7}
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
                    style={[
                      styles.presetChipText,
                      {
                        fontWeight: active ? '700' : '500',
                        color: active ? theme.primary : theme.mutedForeground,
                      },
                    ]}
                  >
                    {item.label}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* Nút lưu cấu hình */}
        <TouchableOpacity
          activeOpacity={0.8}
          onPress={handleSave}
          style={[styles.saveButton, { backgroundColor: theme.primary }]}
        >
          <Sparkles color="#FFFFFF" size={14} />
          <AppText style={styles.saveButtonText}>
            {isSaved ? 'Đã lưu tiêu chí' : 'Lưu tiêu chí khớp lệnh'}
          </AppText>
        </TouchableOpacity>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerTopRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  headerBack: {
    alignItems: 'center',
    height: 32,
    justifyContent: 'center',
    marginRight: 8,
    width: 32,
  },
  headerTitleWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    flex: 1,
  },
  headerTitle: {
    color: '#FFFFFF',
    fontSize: 15.5,
    fontWeight: '700',
  },
  headerSubtitle: {
    color: 'rgba(255,255,255,0.85)',
    fontSize: 11,
    marginTop: 2,
  },
  activeStatusBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  activeStatusDot: {
    width: 6,
    height: 6,
    borderRadius: 3,
  },
  activeStatusText: {
    color: '#FFFFFF',
    fontSize: 10,
    fontWeight: '700',
  },

  scrollContent: {
    padding: 10,
    gap: 10,
    paddingBottom: 32,
  },

  /* Card */
  card: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    gap: 8,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.03,
    shadowRadius: 2,
    elevation: 1,
  },
  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  cardHeaderLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    flex: 1,
  },
  iconSquare: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cardTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  cardSubtitle: {
    fontSize: 10.5,
    marginTop: 0.5,
  },

  /* Amount */
  amountDisplay: {
    borderRadius: 8,
    borderWidth: 1,
    paddingVertical: 8,
    paddingHorizontal: 12,
    alignItems: 'center',
    justifyContent: 'center',
  },
  microLabel: {
    fontSize: 8.5,
    fontWeight: '600',
    letterSpacing: 0.2,
    marginBottom: 2,
  },
  amountText: {
    fontSize: 16,
    fontWeight: '800',
  },

  /* Presets */
  presetRow: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 6,
  },
  presetChip: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 6,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  presetChipText: {
    fontSize: 11.5,
  },

  /* Risk */
  riskRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 8,
    borderRadius: 8,
    borderWidth: 1,
  },
  riskTitle: {
    fontSize: 12,
    fontWeight: '700',
  },
  riskDesc: {
    fontSize: 10,
    marginTop: 1,
  },

  /* Save Button */
  saveButton: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    height: 42,
    borderRadius: 8,
    marginTop: 4,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1 },
    shadowOpacity: 0.1,
    shadowRadius: 2,
    elevation: 2,
  },
  saveButtonText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '700',
    letterSpacing: 0.2,
  },
});
