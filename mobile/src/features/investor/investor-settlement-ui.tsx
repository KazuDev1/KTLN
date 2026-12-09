import { modernBankingColors } from '@/theme/tokens';
import React from 'react';
import { View } from 'react-native';
import { CheckCircle2, Clock, Info, XCircle } from 'lucide-react-native';
import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/hooks/use-theme';
import { useAppTheme } from '@/theme/theme-provider';
import { styles } from './investor-settlement.styles';

const statusLabel: Record<string, string> = {
  INVESTOR_VOTING: 'Đang biểu quyết NĐT',
  WAITING_BORROWER: 'Chờ người vay quyết định',
  BORROWER_ACCEPTED: 'Người vay đã đồng ý',
  BORROWER_REJECTED: 'Người vay đã từ chối',
  REJECTED_BY_INVESTORS: 'Bị NĐT từ chối',
  SETTLING: 'Đang tất toán',
  COMPLETED: 'Đã tất toán thành công',
  CANCELLED: 'Đã hủy',
  EXPIRED: 'Đã hết hạn',
  FAILED: 'Thất bại',
  STALE_REQUIRES_REVIEW: 'Cần rà soát thay đổi',
  RECONCILIATION_REQUIRED: 'Đang đối soát',
};

export function getStatusBadgeConfig(status: string, isDark: boolean) {
  switch (status) {
    case 'COMPLETED':
    case 'BORROWER_ACCEPTED':
      return {
        label: statusLabel[status] ?? status,
        color: modernBankingColors.success,
        bg: isDark ? 'rgba(16, 185, 129, 0.15)' : modernBankingColors.successBackground,
        border: isDark ? 'rgba(16, 185, 129, 0.35)' : modernBankingColors.border,
        icon: CheckCircle2,
      };
    case 'INVESTOR_VOTING':
    case 'WAITING_BORROWER':
    case 'SETTLING':
      return {
        label: statusLabel[status] ?? status,
        color: modernBankingColors.warning,
        bg: isDark ? 'rgba(245, 158, 11, 0.15)' : modernBankingColors.warningBackground,
        border: isDark ? 'rgba(245, 158, 11, 0.35)' : modernBankingColors.border,
        icon: Clock,
      };
    case 'BORROWER_REJECTED':
    case 'REJECTED_BY_INVESTORS':
    case 'FAILED':
    case 'CANCELLED':
    case 'EXPIRED':
      return {
        label: statusLabel[status] ?? status,
        color: modernBankingColors.error,
        bg: isDark ? 'rgba(239, 68, 68, 0.15)' : modernBankingColors.errorBackground,
        border: isDark ? 'rgba(239, 68, 68, 0.35)' : modernBankingColors.border,
        icon: XCircle,
      };
    default:
      return {
        label: statusLabel[status] ?? status,
        color: '#6366F1',
        bg: isDark ? 'rgba(99, 102, 241, 0.15)' : '#EEF2FF',
        border: isDark ? 'rgba(99, 102, 241, 0.35)' : '#C7D2FE',
        icon: Info,
      };
  }
}

export function SpecRow({
  label,
  value,
  freeBadge = false,
  strong = false,
}: {
  label: string;
  value: string;
  freeBadge?: boolean;
  strong?: boolean;
}) {
  const theme = useTheme();
  const { isDark } = useAppTheme();
  return (
    <View style={styles.specRow}>
      <AppText color="mutedForeground" style={styles.specLabel}>
        {label}
      </AppText>
      <View style={styles.specValueRow}>
        {freeBadge ? (
          <View
            style={[
              styles.freePill,
              { backgroundColor: isDark ? 'rgba(16, 185, 129, 0.18)' : modernBankingColors.successBackground },
            ]}
          >
            <AppText style={styles.freePillText}>Miễn phí</AppText>
          </View>
        ) : null}
        <AppText
          style={[
            styles.specValue,
            {
              color: strong ? theme.primary : theme.foreground,
              fontWeight: strong ? '800' : '600',
            },
          ]}
        >
          {value}
        </AppText>
      </View>
    </View>
  );
}

export function TimelineRow({
  icon: Icon,
  label,
  value,
  highlight = false,
}: {
  icon: React.ComponentType<{ color: string; size: number }>;
  label: string;
  value: string;
  highlight?: boolean;
}) {
  const theme = useTheme();
  return (
    <View style={styles.timelineRow}>
      <View style={styles.timelineLabelGroup}>
        <Icon color={highlight ? theme.primary : theme.mutedForeground} size={14} />
        <AppText
          style={[
            styles.timelineLabel,
            { color: highlight ? theme.foreground : theme.mutedForeground, fontWeight: highlight ? '700' : '500' },
          ]}
        >
          {label}
        </AppText>
      </View>
      <AppText
        numberOfLines={1}
        style={[
          styles.timelineValue,
          {
            color: highlight ? theme.primary : theme.foreground,
            fontWeight: highlight ? '800' : '600',
          },
        ]}
      >
        {value}
      </AppText>
    </View>
  );
}
