import { useMemo } from 'react';
import { StyleSheet, View } from 'react-native';
import Svg, { Circle, G } from 'react-native-svg';

import { AppText } from '@/components/ui/app-text';
import type { ApiInvestment } from '@/features/finance/api/finance.api';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';
import { cardLayout } from '@/theme/tokens';

const CHART_SIZE = 112;
const STROKE_WIDTH = 14;
const CENTER = CHART_SIZE / 2;
const RADIUS = (CHART_SIZE - STROKE_WIDTH) / 2;
const CIRCUMFERENCE = 2 * Math.PI * RADIUS;

type BucketKey = 'earning' | 'funding' | 'settled' | 'other';

interface AllocationSegment {
  key: BucketKey;
  label: string;
  color: string;
  amount: number;
  percentage: number;
  strokeDasharray: string;
  strokeDashoffset: number;
}

export function InvestmentAllocationChart({
  investments,
  showBalance,
}: {
  investments: ApiInvestment[];
  showBalance: boolean;
}) {
  const theme = useTheme();
  const { locale } = useI18n();
  const isEn = locale === 'en';

  const { totalAmount, totalContracts, segments } = useMemo(() => {
    const sums: Record<BucketKey, number> = {
      earning: 0,
      funding: 0,
      settled: 0,
      other: 0,
    };
    let count = 0;

    for (const item of investments) {
      const status = (item.status || '').toUpperCase();
      if (status === 'CANCELLED') continue;

      const amount = Number(item.investedPrincipal ?? item.amount) || 0;
      count += 1;

      if (status === 'ACTIVE') {
        sums.earning += amount;
      } else if (status === 'CONFIRMED' || status === 'FUNDING') {
        sums.funding += amount;
      } else if (status === 'COMPLETED' || status === 'TRANSFERRED') {
        sums.settled += amount;
      } else {
        sums.other += amount;
      }
    }

    const total = sums.earning + sums.funding + sums.settled + sums.other;
    if (total <= 0) {
      return { totalAmount: 0, totalContracts: 0, segments: [] as AllocationSegment[] };
    }

    const rawBuckets: { key: BucketKey; label: string; color: string; amount: number }[] = [
      { key: 'earning', label: isEn ? 'Earning' : 'Đang sinh lời', color: '#10B981', amount: sums.earning },
      { key: 'funding', label: isEn ? 'Funding' : 'Đang gọi vốn', color: '#3B82F6', amount: sums.funding },
      { key: 'settled', label: isEn ? 'Settled' : 'Đã tất toán', color: '#6366F1', amount: sums.settled },
      { key: 'other', label: isEn ? 'Other' : 'Khác / Quá hạn', color: '#F59E0B', amount: sums.other },
    ];

    const activeBuckets = rawBuckets.filter((bucket) => bucket.amount > 0);
    let offset = 0;
    const computed: AllocationSegment[] = activeBuckets.map((bucket) => {
      const ratio = bucket.amount / total;
      const segmentLength = activeBuckets.length === 1 ? CIRCUMFERENCE : Math.max(ratio * CIRCUMFERENCE - 2, 2);
      const entry: AllocationSegment = {
        ...bucket,
        percentage: Math.round(ratio * 100),
        strokeDasharray: `${segmentLength} ${CIRCUMFERENCE}`,
        strokeDashoffset: -offset,
      };
      offset += ratio * CIRCUMFERENCE;
      return entry;
    });

    return { totalAmount: total, totalContracts: count, segments: computed };
  }, [investments, isEn]);

  if (totalAmount <= 0 || segments.length === 0) {
    return null;
  }

  return (
    <View
      style={[
        styles.card,
        {
          backgroundColor: theme.surface,
          borderColor: theme.border,
        },
      ]}
    >
      <View style={styles.headerRow}>
        <AppText style={[styles.title, { color: theme.foreground }]}>
          {isEn ? 'Portfolio allocation' : 'Phân bổ danh mục vốn'}
        </AppText>
        <AppText color="mutedForeground" style={styles.caption}>
          {totalContracts} {isEn ? 'contracts' : 'hợp đồng'}
        </AppText>
      </View>

      <View style={styles.contentRow}>
        <View style={styles.donutWrap}>
          <Svg height={CHART_SIZE} width={CHART_SIZE} viewBox={`0 0 ${CHART_SIZE} ${CHART_SIZE}`}>
            <Circle
              cx={CENTER}
              cy={CENTER}
              fill="none"
              r={RADIUS}
              stroke={theme.surfaceSecondary}
              strokeWidth={STROKE_WIDTH}
            />
            <G origin={`${CENTER}, ${CENTER}`} rotation={-90}>
              {segments.map((segment) => (
                <Circle
                  key={segment.key}
                  cx={CENTER}
                  cy={CENTER}
                  fill="none"
                  r={RADIUS}
                  stroke={segment.color}
                  strokeDasharray={segment.strokeDasharray}
                  strokeDashoffset={segment.strokeDashoffset}
                  strokeLinecap={segments.length === 1 ? 'butt' : 'round'}
                  strokeWidth={STROKE_WIDTH}
                />
              ))}
            </G>
          </Svg>
          <View pointerEvents="none" style={styles.donutCenter}>
            <AppText style={[styles.centerCount, { color: theme.foreground }]}>
              {totalContracts}
            </AppText>
            <AppText color="mutedForeground" style={styles.centerLabel}>
              {isEn ? 'Contracts' : 'Hợp đồng'}
            </AppText>
          </View>
        </View>

        <View style={styles.legendList}>
          {segments.map((segment) => (
            <View key={segment.key} style={styles.legendItem}>
              <View style={styles.legendLeft}>
                <View style={[styles.legendDot, { backgroundColor: segment.color }]} />
                <AppText numberOfLines={1} style={[styles.legendLabel, { color: theme.foreground }]}>
                  {segment.label}
                </AppText>
                <AppText color="mutedForeground" style={styles.legendPercent}>
                  {segment.percentage}%
                </AppText>
              </View>
              <AppText numberOfLines={1} style={[styles.legendValue, { color: theme.foreground }]}>
                {showBalance ? formatVnd(segment.amount, locale) : '•••••••• ₫'}
              </AppText>
            </View>
          ))}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
    paddingHorizontal: cardLayout.inset,
    paddingVertical: 12,
    width: '100%',
  },
  headerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  title: {
    fontSize: 13.5,
    fontWeight: '700',
  },
  caption: {
    fontSize: 12,
    fontWeight: '500',
  },
  contentRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 14,
  },
  donutWrap: {
    alignItems: 'center',
    height: CHART_SIZE,
    justifyContent: 'center',
    position: 'relative',
    width: CHART_SIZE,
  },
  donutCenter: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'absolute',
  },
  centerCount: {
    fontSize: 17,
    fontWeight: '700',
  },
  centerLabel: {
    fontSize: 10.5,
    fontWeight: '500',
  },
  legendList: {
    flex: 1,
    gap: 8,
    minWidth: 0,
  },
  legendItem: {
    gap: 2,
  },
  legendLeft: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  legendDot: {
    borderRadius: 4,
    height: 8,
    width: 8,
  },
  legendLabel: {
    flex: 1,
    fontSize: 12.5,
    fontWeight: '600',
  },
  legendPercent: {
    fontSize: 12,
    fontWeight: '600',
  },
  legendValue: {
    fontSize: 12,
    fontWeight: '500',
    paddingLeft: 14,
  },
});
