import { X } from 'lucide-react-native';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  TouchableOpacity,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import type { ApiLoan } from '@/features/finance/api/finance.api';
import { LoanOverduePreview } from '@/features/finance/components/loan-overdue-preview';
import { formatLocaleDate, formatVnd } from '@/features/finance/utils/formatters';
import { useResponsive } from '@/hooks/use-responsive';
import { useI18n } from '@/i18n/i18n-provider';
import { useAppTheme } from '@/theme/theme-provider';

export type SchedulePreviewTab = 'schedule' | 'overdue';

interface LoanSchedulePreviewModalProps {
  visible: boolean;
  activeTab: SchedulePreviewTab;
  onTabChange: (tab: SchedulePreviewTab) => void;
  preview: NonNullable<ApiLoan['acceptedRepaymentPreview']>;
  onClose: () => void;
}

export function LoanSchedulePreviewModal({
  visible,
  activeTab,
  onTabChange,
  preview,
  onClose,
}: LoanSchedulePreviewModalProps) {
  const { theme, isDark } = useAppTheme();
  const { locale } = useI18n();
  const { sheetMaxWidth } = useResponsive();
  const insets = useSafeAreaInsets();
  const isEn = locale === 'en';

  const installments = Array.isArray(preview.installments) ? preview.installments : [];
  const hasSchedule = installments.length > 0;
  const hasOverdue = Boolean(preview.overduePreview);
  const resolvedTab: SchedulePreviewTab =
    activeTab === 'overdue' && hasOverdue ? 'overdue' : 'schedule';

  const totalRepayment = preview.totalRepayment ?? preview.expectedTotalRepayment ?? 0;

  return (
    <Modal
      animationType="fade"
      navigationBarTranslucent
      onRequestClose={onClose}
      statusBarTranslucent
      transparent
      visible={visible}
    >
      <View style={styles.overlay}>
        <Pressable
          accessibilityLabel={isEn ? 'Close' : 'Đóng'}
          onPress={onClose}
          style={[StyleSheet.absoluteFill, styles.backdrop]}
        />

        <View
          style={[
            styles.sheet,
            {
              backgroundColor: theme.surface,
              borderColor: theme.border,
              maxWidth: sheetMaxWidth,
              paddingBottom: Math.max(insets.bottom + 12, 20),
            },
          ]}
        >
          <View style={styles.handleWrap}>
            <View
              style={[
                styles.handle,
                { backgroundColor: isDark ? 'rgba(255,255,255,0.2)' : theme.border },
              ]}
            />
          </View>

          <View style={styles.headerRow}>
            <View style={styles.headerTextWrap}>
              <AppText style={[styles.headerTitle, { color: theme.foreground }]}>
                {isEn ? 'Schedule & Overdue Preview' : 'Lịch trả nợ & Mô phỏng quá hạn'}
              </AppText>
              <AppText style={[styles.headerSubtitle, { color: theme.mutedForeground }]}>
                {isEn
                  ? 'Snapshot agreed at loan submission'
                  : 'Bảng tính dự kiến theo hồ sơ đã nộp'}
              </AppText>
            </View>

            <TouchableOpacity
              accessibilityLabel={isEn ? 'Close' : 'Đóng'}
              accessibilityRole="button"
              activeOpacity={0.75}
              onPress={onClose}
              style={[
                styles.closeBtn,
                {
                  backgroundColor: theme.surfaceSecondary,
                  borderColor: theme.border,
                },
              ]}
            >
              <X color={theme.foreground} size={18} strokeWidth={2} />
            </TouchableOpacity>
          </View>

          {hasSchedule && hasOverdue ? (
            <View
              style={[
                styles.segmentedWrap,
                {
                  backgroundColor: theme.surfaceSecondary,
                  borderColor: theme.border,
                },
              ]}
            >
              <TouchableOpacity
                accessibilityRole="tab"
                accessibilityState={{ selected: resolvedTab === 'schedule' }}
                activeOpacity={0.8}
                onPress={() => onTabChange('schedule')}
                style={[
                  styles.segmentBtn,
                  resolvedTab === 'schedule' && {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                  },
                ]}
              >
                <AppText
                  style={[
                    styles.segmentText,
                    {
                      color:
                        resolvedTab === 'schedule' ? theme.primary : theme.mutedForeground,
                      fontWeight: resolvedTab === 'schedule' ? '700' : '500',
                    },
                  ]}
                >
                  {isEn ? 'Estimated schedule' : 'Lịch dự kiến'}
                </AppText>
              </TouchableOpacity>

              <TouchableOpacity
                accessibilityRole="tab"
                accessibilityState={{ selected: resolvedTab === 'overdue' }}
                activeOpacity={0.8}
                onPress={() => onTabChange('overdue')}
                style={[
                  styles.segmentBtn,
                  resolvedTab === 'overdue' && {
                    backgroundColor: theme.surface,
                    borderColor: theme.border,
                  },
                ]}
              >
                <AppText
                  style={[
                    styles.segmentText,
                    {
                      color:
                        resolvedTab === 'overdue' ? theme.primary : theme.mutedForeground,
                      fontWeight: resolvedTab === 'overdue' ? '700' : '500',
                    },
                  ]}
                >
                  {isEn ? 'Overdue preview' : 'Mô phỏng quá hạn'}
                </AppText>
              </TouchableOpacity>
            </View>
          ) : null}

          <ScrollView
            contentContainerStyle={styles.scrollBody}
            showsVerticalScrollIndicator={false}
          >
            {resolvedTab === 'overdue' && hasOverdue ? (
              <LoanOverduePreview
                preview={{ installments, overduePreview: preview.overduePreview }}
              />
            ) : (
              <View style={styles.scheduleSection}>
                <View
                  style={[
                    styles.summaryStrip,
                    {
                      backgroundColor: theme.surfaceSecondary,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  <View style={styles.summaryCol}>
                    <AppText style={[styles.summaryLabel, { color: theme.mutedForeground }]}>
                      {isEn ? 'Periods' : 'Số kỳ'}
                    </AppText>
                    <AppText style={[styles.summaryValue, { color: theme.foreground }]}>
                      {installments.length}
                    </AppText>
                  </View>

                  <View
                    style={[
                      styles.summaryCol,
                      styles.summaryDivider,
                      { borderLeftColor: theme.divider },
                    ]}
                  >
                    <AppText style={[styles.summaryLabel, { color: theme.mutedForeground }]}>
                      {isEn ? 'Est. interest' : 'Tổng lãi dự kiến'}
                    </AppText>
                    <AppText
                      adjustsFontSizeToFit
                      minimumFontScale={0.78}
                      numberOfLines={1}
                      style={[styles.summaryValue, { color: theme.foreground }]}
                    >
                      {formatVnd(preview.totalInterest ?? 0, locale)}
                    </AppText>
                  </View>

                  <View
                    style={[
                      styles.summaryCol,
                      styles.summaryDivider,
                      { borderLeftColor: theme.divider },
                    ]}
                  >
                    <AppText style={[styles.summaryLabel, { color: theme.mutedForeground }]}>
                      {isEn ? 'Total repayable' : 'Tổng phải trả'}
                    </AppText>
                    <AppText
                      adjustsFontSizeToFit
                      minimumFontScale={0.78}
                      numberOfLines={1}
                      style={[styles.summaryValue, { color: theme.primary }]}
                    >
                      {formatVnd(totalRepayment, locale)}
                    </AppText>
                  </View>
                </View>

                <View
                  style={[
                    styles.installmentCard,
                    {
                      backgroundColor: theme.background,
                      borderColor: theme.border,
                    },
                  ]}
                >
                  {installments.map((item, index) => {
                    const isLast = index === installments.length - 1;
                    return (
                      <View
                        key={item.installmentNumber}
                        style={[
                          styles.installmentRow,
                          !isLast && {
                            borderBottomColor: theme.divider,
                            borderBottomWidth: StyleSheet.hairlineWidth,
                          },
                        ]}
                      >
                        <View style={styles.installmentLeft}>
                          <AppText style={[styles.installmentPeriod, { color: theme.foreground }]}>
                            {isEn ? `Period ${item.installmentNumber}` : `Kỳ ${item.installmentNumber}`}
                          </AppText>
                          <AppText style={[styles.installmentDate, { color: theme.mutedForeground }]}>
                            {formatLocaleDate(item.dueDate, locale)}
                          </AppText>
                        </View>

                        <View style={styles.installmentRight}>
                          <AppText style={[styles.installmentTotal, { color: theme.primary }]}>
                            {formatVnd(item.total, locale)}
                          </AppText>
                          <AppText
                            numberOfLines={1}
                            style={[styles.installmentBreakdown, { color: theme.mutedForeground }]}
                          >
                            {isEn
                              ? `Prin. ${formatVnd(item.principal, locale)} · Int. ${formatVnd(item.interest, locale)}`
                              : `Gốc ${formatVnd(item.principal, locale)} · Lãi ${formatVnd(item.interest, locale)}`}
                          </AppText>
                        </View>
                      </View>
                    );
                  })}
                </View>

                <AppText style={[styles.disclaimer, { color: theme.mutedForeground }]}>
                  {isEn
                    ? 'Estimated schedule at application submission; official schedule is finalized upon disbursement.'
                    : 'Lịch dự kiến tại thời điểm nộp hồ sơ; lịch chính thức được chốt sau khi giải ngân.'}
                </AppText>
              </View>
            )}
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  overlay: {
    flex: 1,
    justifyContent: 'flex-end',
    alignItems: 'center',
  },
  backdrop: {
    backgroundColor: 'rgba(15, 23, 42, 0.55)',
  },
  sheet: {
    width: '100%',
    maxHeight: '86%',
    borderTopLeftRadius: 22,
    borderTopRightRadius: 22,
    borderWidth: StyleSheet.hairlineWidth,
    borderBottomWidth: 0,
    paddingHorizontal: 14,
    paddingTop: 10,
  },
  handleWrap: {
    alignItems: 'center',
    paddingBottom: 10,
  },
  handle: {
    width: 36,
    height: 4,
    borderRadius: 2,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    marginBottom: 12,
  },
  headerTextWrap: {
    flex: 1,
    minWidth: 0,
    gap: 2,
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '700',
    lineHeight: 21,
  },
  headerSubtitle: {
    fontSize: 12.5,
    lineHeight: 17,
  },
  closeBtn: {
    width: 34,
    height: 34,
    borderRadius: 17,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentedWrap: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 3,
    gap: 4,
    marginBottom: 12,
  },
  segmentBtn: {
    flex: 1,
    height: 34,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    borderColor: 'transparent',
    alignItems: 'center',
    justifyContent: 'center',
  },
  segmentText: {
    fontSize: 13,
    lineHeight: 17,
  },
  scrollBody: {
    paddingBottom: 6,
  },
  scheduleSection: {
    gap: 10,
  },
  summaryStrip: {
    flexDirection: 'row',
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingVertical: 10,
    paddingHorizontal: 8,
  },
  summaryCol: {
    flex: 1,
    alignItems: 'center',
    gap: 3,
    paddingHorizontal: 4,
  },
  summaryDivider: {
    borderLeftWidth: StyleSheet.hairlineWidth,
  },
  summaryLabel: {
    fontSize: 11.5,
    lineHeight: 15,
    textAlign: 'center',
  },
  summaryValue: {
    fontSize: 13.5,
    lineHeight: 18,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  installmentCard: {
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
  },
  installmentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingVertical: 10,
  },
  installmentLeft: {
    gap: 2,
  },
  installmentPeriod: {
    fontSize: 13.5,
    fontWeight: '600',
  },
  installmentDate: {
    fontSize: 12,
  },
  installmentRight: {
    flex: 1,
    alignItems: 'flex-end',
    gap: 2,
  },
  installmentTotal: {
    fontSize: 13.5,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  installmentBreakdown: {
    fontSize: 11.5,
    fontVariant: ['tabular-nums'],
  },
  disclaimer: {
    fontSize: 12,
    lineHeight: 17,
    textAlign: 'center',
    paddingHorizontal: 6,
  },
});
