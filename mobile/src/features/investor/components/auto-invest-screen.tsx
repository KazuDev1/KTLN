import React, { useState } from 'react';
import {
  Platform,
  ScrollView,
  StyleSheet,
  Switch,
  TouchableOpacity,
  View,
} from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import {
  ArrowLeft,
  Bot,
  CheckCircle2,
  ChevronRight,
  Clock,
  Info,
  Percent,
  ShieldCheck,
  Sparkles,
  Wallet,
} from 'lucide-react-native';
import { LinearGradient } from 'expo-linear-gradient';

import { AppText } from '@/components/ui/app-text';
import { useAppTheme } from '@/theme/theme-provider';

export function AutoInvestScreen() {
  const router = useRouter();
  const { theme, isDark } = useAppTheme();

  // State placeholder cho cấu hình tự động đầu tư
  const [isEnabled, setIsEnabled] = useState(false);
  const [selectedRisk, setSelectedRisk] = useState<'LOW' | 'MEDIUM' | 'HIGH'>('MEDIUM');

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      {/* 1. Header có nút quay lại */}
      <View
        style={[
          styles.header,
          {
            backgroundColor: theme.surface,
            borderBottomColor: theme.border,
          },
        ]}
      >
        <TouchableOpacity
          activeOpacity={0.7}
          hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
          onPress={() => router.back()}
          style={styles.backButton}
        >
          <ArrowLeft color={theme.foreground} size={24} />
        </TouchableOpacity>
        <AppText style={[styles.headerTitle, { color: theme.foreground }]}>
          Tự động đầu tư (Auto-Invest)
        </AppText>
        <View style={styles.backButton} />
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* 2. Banner Giới thiệu Tính năng AI */}
        <LinearGradient
          colors={isDark ? ['#78350F', '#92400E', '#B45309'] : ['#F59E0B', '#D97706', '#B45309']}
          end={{ x: 1, y: 1 }}
          start={{ x: 0, y: 0 }}
          style={styles.heroBanner}
        >
          <View style={styles.heroIconWrap}>
            <Bot color="#FFFFFF" size={28} strokeWidth={2.2} />
          </View>
          <View style={styles.heroTextContent}>
            <View style={styles.badgeRow}>
              <View style={styles.aiBadge}>
                <Sparkles color="#FEF3C7" size={12} />
                <AppText style={styles.aiBadgeText}>AI Powered</AppText>
              </View>
            </View>
            <AppText style={styles.heroTitle}>Smart Auto-Invest</AppText>
            <AppText style={styles.heroSubtitle}>
              Tự động giải ngân và phân bổ vốn thông minh vào các khoản vay đáp ứng tiêu chí khẩu vị rủi ro của bạn.
            </AppText>
          </View>
        </LinearGradient>

        {/* 3. Card Bật / Tắt Auto-Invest */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
            },
          ]}
        >
          <View style={styles.switchRow}>
            <View style={{ flex: 1, paddingRight: 12 }}>
              <AppText style={[styles.cardTitle, { color: theme.foreground }]}>
                Kích hoạt Auto-Invest
              </AppText>
              <AppText style={[styles.cardDesc, { color: theme.mutedForeground }]}>
                Hệ thống sẽ tự động ghép lệnh khi xuất hiện khoản vay thỏa mãn quy tắc.
              </AppText>
            </View>
            <Switch
              onValueChange={setIsEnabled}
              thumbColor={Platform.OS === 'android' ? (isEnabled ? '#F59E0B' : '#F3F4F6') : undefined}
              trackColor={{ false: '#D1D5DB', true: '#FDE68A' }}
              value={isEnabled}
            />
          </View>
        </View>

        {/* 4. Khẩu vị rủi ro (Placeholder) */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
            },
          ]}
        >
          <AppText style={[styles.sectionTitle, { color: theme.foreground }]}>
            Chiến lược & Khẩu vị rủi ro
          </AppText>
          <AppText style={[styles.cardDesc, { color: theme.mutedForeground, marginBottom: 14 }]}>
            Lựa chọn mức độ chấp nhận rủi ro để AI đề xuất gói đầu tư phù hợp.
          </AppText>

          <View style={styles.riskSelectorRow}>
            {(['LOW', 'MEDIUM', 'HIGH'] as const).map((level) => {
              const active = selectedRisk === level;
              const labels = {
                LOW: 'Thận trọng (10-12%)',
                MEDIUM: 'Cân bằng (12-16%)',
                HIGH: 'Tăng trưởng (>16%)',
              };
              return (
                <TouchableOpacity
                  key={level}
                  activeOpacity={0.75}
                  onPress={() => setSelectedRisk(level)}
                  style={[
                    styles.riskPill,
                    {
                      backgroundColor: active
                        ? isDark
                          ? 'rgba(245, 158, 11, 0.2)'
                          : '#FEF3C7'
                        : isDark
                          ? 'rgba(255, 255, 255, 0.04)'
                          : '#F9FAFB',
                      borderColor: active ? '#F59E0B' : theme.border,
                    },
                  ]}
                >
                  <AppText
                    style={[
                      styles.riskPillText,
                      {
                        color: active ? '#D97706' : theme.foreground,
                        fontWeight: active ? '700' : '500',
                      },
                    ]}
                  >
                    {labels[level]}
                  </AppText>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>

        {/* 5. Thiết lập tiêu chí lọc (Placeholder để code thêm sau) */}
        <View
          style={[
            styles.card,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
            },
          ]}
        >
          <AppText style={[styles.sectionTitle, { color: theme.foreground, marginBottom: 4 }]}>
            Quy tắc & Tiêu chí đầu tư
          </AppText>
          <AppText style={[styles.cardDesc, { color: theme.mutedForeground, marginBottom: 16 }]}>
            Thiết lập các giới hạn kiểm soát dòng vốn an toàn.
          </AppText>

          {/* Tiêu chí 1: Số tiền tối đa mỗi khoản */}
          <TouchableOpacity
            activeOpacity={0.7}
            style={[styles.criteriaItem, { borderBottomColor: theme.border }]}
          >
            <View style={styles.criteriaLeft}>
              <View style={[styles.criteriaIconWrap, { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#F3F4F6' }]}>
                <Wallet color={theme.foreground} size={18} />
              </View>
              <View>
                <AppText style={[styles.criteriaTitle, { color: theme.foreground }]}>
                  Số tiền đầu tư / khoản
                </AppText>
                <AppText style={[styles.criteriaSub, { color: theme.mutedForeground }]}>
                  Tối đa: 5.000.000 VNĐ
                </AppText>
              </View>
            </View>
            <ChevronRight color={theme.mutedForeground} size={18} />
          </TouchableOpacity>

          {/* Tiêu chí 2: Kỳ hạn ưu tiên */}
          <TouchableOpacity
            activeOpacity={0.7}
            style={[styles.criteriaItem, { borderBottomColor: theme.border }]}
          >
            <View style={styles.criteriaLeft}>
              <View style={[styles.criteriaIconWrap, { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#F3F4F6' }]}>
                <Clock color={theme.foreground} size={18} />
              </View>
              <View>
                <AppText style={[styles.criteriaTitle, { color: theme.foreground }]}>
                  Kỳ hạn vay mong muốn
                </AppText>
                <AppText style={[styles.criteriaSub, { color: theme.mutedForeground }]}>
                  3 - 12 tháng
                </AppText>
              </View>
            </View>
            <ChevronRight color={theme.mutedForeground} size={18} />
          </TouchableOpacity>

          {/* Tiêu chí 3: Lãi suất tối thiểu */}
          <TouchableOpacity
            activeOpacity={0.7}
            style={[styles.criteriaItem, { borderBottomWidth: 0 }]}
          >
            <View style={styles.criteriaLeft}>
              <View style={[styles.criteriaIconWrap, { backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : '#F3F4F6' }]}>
                <Percent color={theme.foreground} size={18} />
              </View>
              <View>
                <AppText style={[styles.criteriaTitle, { color: theme.foreground }]}>
                  Lãi suất tối thiểu
                </AppText>
                <AppText style={[styles.criteriaSub, { color: theme.mutedForeground }]}>
                  Từ 12%/năm trở lên
                </AppText>
              </View>
            </View>
            <ChevronRight color={theme.mutedForeground} size={18} />
          </TouchableOpacity>
        </View>

        {/* 6. Lưu ý an toàn */}
        <View
          style={[
            styles.noticeBox,
            {
              backgroundColor: isDark ? 'rgba(245, 158, 11, 0.08)' : '#FEF3C7',
              borderColor: isDark ? 'rgba(245, 158, 11, 0.25)' : '#FDE68A',
            },
          ]}
        >
          <Info color="#D97706" size={18} style={{ marginTop: 2 }} />
          <AppText style={[styles.noticeText, { color: isDark ? '#FBBF24' : '#92400E' }]}>
            Giao diện này đang ở chế độ chờ phát triển (Placeholder). Bạn có thể chỉnh sửa và liên kết thêm API backend cho tính năng Auto-Invest tại đây.
          </AppText>
        </View>

        {/* 7. Nút Lưu cấu hình (Placeholder) */}
        <TouchableOpacity
          activeOpacity={0.85}
          disabled={!isEnabled}
          onPress={() => {
            /* TODO: Thêm logic lưu cấu hình auto-invest */
          }}
          style={[
            styles.saveButton,
            {
              backgroundColor: isEnabled ? '#F59E0B' : isDark ? 'rgba(255,255,255,0.1)' : '#E5E7EB',
            },
          ]}
        >
          <AppText
            style={[
              styles.saveButtonText,
              {
                color: isEnabled ? '#FFFFFF' : isDark ? 'rgba(255,255,255,0.4)' : '#9CA3AF',
              },
            ]}
          >
            LƯU CẤU HÌNH AUTO-INVEST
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
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingTop: Platform.OS === 'ios' ? 54 : 44,
    paddingBottom: 14,
    borderBottomWidth: 1,
  },
  backButton: {
    width: 36,
    height: 36,
    alignItems: 'center',
    justifyContent: 'center',
  },
  headerTitle: {
    fontSize: 17,
    fontWeight: '700',
  },
  scrollContent: {
    padding: 16,
    paddingBottom: 40,
    gap: 16,
  },
  heroBanner: {
    borderRadius: 16,
    padding: 18,
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 14,
  },
  heroIconWrap: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  heroTextContent: {
    flex: 1,
  },
  badgeRow: {
    flexDirection: 'row',
    marginBottom: 6,
  },
  aiBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: 'rgba(0, 0, 0, 0.2)',
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 12,
  },
  aiBadgeText: {
    color: '#FEF3C7',
    fontSize: 11,
    fontWeight: '700',
  },
  heroTitle: {
    color: '#FFFFFF',
    fontSize: 18,
    fontWeight: '800',
    marginBottom: 4,
  },
  heroSubtitle: {
    color: '#FEF3C7',
    fontSize: 12.5,
    lineHeight: 18,
  },
  card: {
    borderRadius: 16,
    borderWidth: 1,
    padding: 16,
  },
  switchRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '700',
    marginBottom: 4,
  },
  cardDesc: {
    fontSize: 12.5,
    lineHeight: 18,
  },
  sectionTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  riskSelectorRow: {
    gap: 8,
  },
  riskPill: {
    paddingVertical: 12,
    paddingHorizontal: 14,
    borderRadius: 12,
    borderWidth: 1,
  },
  riskPillText: {
    fontSize: 13,
  },
  criteriaItem: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 12,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  criteriaLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
  },
  criteriaIconWrap: {
    width: 36,
    height: 36,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  criteriaTitle: {
    fontSize: 13.5,
    fontWeight: '600',
    marginBottom: 2,
  },
  criteriaSub: {
    fontSize: 12,
  },
  noticeBox: {
    flexDirection: 'row',
    gap: 10,
    padding: 14,
    borderRadius: 14,
    borderWidth: 1,
  },
  noticeText: {
    flex: 1,
    fontSize: 12,
    lineHeight: 17,
  },
  saveButton: {
    height: 48,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 6,
  },
  saveButtonText: {
    fontSize: 13.5,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
});
