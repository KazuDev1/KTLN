import { Href, useRouter } from 'expo-router';
import { ArrowLeft, ChevronRight, CircleAlert, LucideIcon, RefreshCw } from 'lucide-react-native';
import { ReactNode } from 'react';
import { Pressable, ScrollView, StyleSheet, View, ViewStyle } from 'react-native';

import { ScreenContainer } from '@/components/layouts/screen-container';
import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { AppButton } from '@/components/ui/app-button';
import { BrandTitle } from '@/components/common/app-logo';
import { AppText } from '@/components/ui/app-text';
import { Skeleton } from '@/components/ui/skeleton';
import { useResponsive } from '@/hooks/use-responsive';
import { useTheme } from '@/hooks/use-theme';
import { radii, spacing } from '@/theme/tokens';

type Tone = 'primary' | 'success' | 'warning' | 'danger' | 'neutral';

function toneColor(tone: Tone, theme: ReturnType<typeof useTheme>) {
  if (tone === 'success') return theme.success;
  if (tone === 'warning') return theme.warning;
  if (tone === 'danger') return theme.destructive;
  if (tone === 'neutral') return theme.mutedForeground;
  return theme.primary;
}

export function AppScreen({ children, title, backHref, right }: { children: ReactNode; title?: string; subtitle?: string; backHref?: Href; right?: ReactNode }) {
  const router = useRouter();
  const theme = useTheme();
  const { contentMaxWidth } = useResponsive();

  return (
    <ScreenContainer>
      <ScrollView
        contentContainerStyle={styles.scroll}
        keyboardShouldPersistTaps="handled"
        scrollEventThrottle={16}
        showsVerticalScrollIndicator={false}>
        <View style={[styles.content, { maxWidth: contentMaxWidth }]}>
          {title ? (
            <View style={styles.header}>
              <View style={styles.headerLead}>
                {backHref ? (
                  <Pressable accessibilityLabel="Quay lại" hitSlop={10} onPress={() => router.push(backHref)} style={[styles.back, { backgroundColor: theme.input, borderColor: theme.border }]}>
                    <ArrowLeft color={theme.foreground} size={19} />
                  </Pressable>
                ) : null}
                <BrandTitle title={title} />
              </View>
              {right}
            </View>
          ) : null}
          {children}
        </View>
      </ScrollView>
    </ScreenContainer>
  );
}

export function SectionHeader({ title, actionLabel, onAction }: { title: string; actionLabel?: string; onAction?: () => void }) {
  return (
    <View style={styles.sectionHeader}>
      <AppText style={styles.sectionTitle} variant="title">{title}</AppText>
      {actionLabel ? <Pressable onPress={onAction} style={styles.sectionAction}><AppText color="primary" variant="link">{actionLabel}</AppText></Pressable> : null}
    </View>
  );
}

export function InfoCard({ children, style }: { children: ReactNode; style?: ViewStyle }) {
  const theme = useTheme();
  return <View style={[styles.card, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }, style]}>{children}</View>;
}

export function StatusBadge({ label, tone = 'neutral' }: { label: string; tone?: Tone }) {
  const theme = useTheme();
  const color = toneColor(tone, theme);
  return <View style={[styles.badge, { backgroundColor: tone === 'neutral' ? theme.surfaceSecondary : theme.surface, borderColor: color }]}><AppText style={{ color }} variant="caption">{label}</AppText></View>;
}

export function ProgressBar({ value, color }: { value: number; color?: string }) {
  const theme = useTheme();
  return <View style={[styles.progressTrack, { backgroundColor: theme.input }]}><View style={[styles.progressFill, { backgroundColor: color ?? theme.primary, width: `${Math.max(0, Math.min(value, 100))}%` }]} /></View>;
}

export function StatCard({ label, value, caption, icon: Icon, tone = 'primary' }: { label: string; value: string; caption?: string; icon?: LucideIcon; tone?: Tone }) {
  const theme = useTheme();
  const { isCompact } = useResponsive();
  const color = toneColor(tone, theme);
  return (
    <InfoCard style={{ ...styles.statCard, minWidth: isCompact ? 130 : 145 }}>
      <View style={styles.statTop}>
        <AppText color="mutedForeground" variant="caption">{label}</AppText>
        {Icon ? <View style={[styles.iconWrap, { backgroundColor: theme.input }]}><Icon color={color} size={18} /></View> : null}
      </View>
      <AppText variant="title">{value}</AppText>
      {caption ? <AppText color="mutedForeground" variant="caption">{caption}</AppText> : null}
    </InfoCard>
  );
}

export function ListRow({ title, subtitle, value, icon: Icon, tone = 'primary', onPress }: { title: string; subtitle?: string; value?: string; icon?: LucideIcon; tone?: Tone; onPress?: () => void }) {
  const theme = useTheme();
  const color = toneColor(tone, theme);
  return (
    <AnimatedPressable accessibilityRole={onPress ? 'button' : undefined} disabled={!onPress} onPress={onPress} pressedOpacity={0.72} scaleTo={0.992} style={styles.listRow}>
      {Icon ? <View style={[styles.rowIcon, { backgroundColor: theme.input }]}><Icon color={color} size={18} /></View> : null}
      <View style={styles.rowCopy}><AppText variant="bodyStrong">{title}</AppText>{subtitle ? <AppText color="mutedForeground" variant="caption">{subtitle}</AppText> : null}</View>
      {value ? <AppText variant="bodyStrong">{value}</AppText> : null}
      {onPress ? <ChevronRight color={theme.mutedForeground} size={18} /> : null}
    </AnimatedPressable>
  );
}

export function EmptyState({ title, message, actionLabel, onAction }: { title: string; message: string; actionLabel?: string; onAction?: () => void }) {
  const theme = useTheme();
  return (
    <InfoCard style={styles.empty}><CircleAlert color={theme.mutedForeground} size={30} /><AppText variant="bodyStrong">{title}</AppText><AppText color="mutedForeground" style={styles.center} variant="body">{message}</AppText>{actionLabel ? <AppButton onPress={onAction} style={{ minHeight: 42 }} textStyle={{ fontSize: 13, fontWeight: '600' }}>{actionLabel}</AppButton> : null}</InfoCard>
  );
}

export function LoadingState({ label, count = 3 }: { label?: string; count?: number }) {
  return (
    <View accessibilityLabel={label ?? 'Đang tải dữ liệu'} accessibilityRole="progressbar" style={styles.skeletonStack}>
      {Array.from({ length: count }, (_, index) => (
        <SkeletonCard key={`skeleton-card-${index}`} />
      ))}
    </View>
  );
}

export function ErrorState({ message, onRetry }: { message: string; onRetry?: () => void }) {
  const theme = useTheme();
  return <InfoCard style={styles.empty}><RefreshCw color={theme.destructive} size={28} /><AppText variant="bodyStrong">Không thể tải dữ liệu</AppText><AppText color="mutedForeground" style={styles.center} variant="body">{message}</AppText>{onRetry ? <AppButton onPress={onRetry} style={{ minHeight: 42 }} textStyle={{ fontSize: 13, fontWeight: '600' }}>Thử lại</AppButton> : null}</InfoCard>;
}

export function SkeletonCard() {
  return (
    <InfoCard>
      <View style={styles.skeletonHeaderRow}>
        <Skeleton borderRadius={6} height={15} width="46%" />
        <Skeleton borderRadius={8} height={22} width={76} />
      </View>
      <Skeleton borderRadius={6} height={14} width="82%" />
      <Skeleton borderRadius={6} height={14} width="64%" />
      <View style={styles.skeletonMetricRow}>
        <Skeleton borderRadius={6} height={12} width="32%" />
        <Skeleton borderRadius={6} height={12} width="26%" />
      </View>
    </InfoCard>
  );
}

export function RiskNotice() {
  const theme = useTheme();
  return <View style={[styles.risk, { backgroundColor: theme.input, borderColor: theme.warning }]}><CircleAlert color={theme.warning} size={18} /><AppText color="mutedForeground" style={styles.riskText} variant="caption">Đầu tư có rủi ro. Lợi nhuận dự kiến không phải là cam kết lợi nhuận.</AppText></View>;
}

const styles = StyleSheet.create({
  scroll: { flexGrow: 1 }, content: { alignSelf: 'center', gap: 8, maxWidth: 760, paddingBottom: 8, paddingTop: 4, width: '100%' },
  header: { alignItems: 'center', flexDirection: 'row', gap: spacing.componentGap, justifyContent: 'space-between', minHeight: 48 }, headerLead: { alignItems: 'center', flex: 1, flexDirection: 'row', gap: spacing.componentGap }, back: { alignItems: 'center', borderRadius: radii.md, borderWidth: 1, height: 40, justifyContent: 'center', width: 40 },
  sectionHeader: { alignItems: 'center', flexDirection: 'row', gap: spacing.sm, justifyContent: 'space-between', marginTop: spacing.sectionGap },
  sectionTitle: { flex: 1, minWidth: 0, fontSize: 16, lineHeight: 22 },
  sectionAction: { flexShrink: 0 },
  card: { borderRadius: radii.md, borderWidth: StyleSheet.hairlineWidth, gap: spacing.componentGap, padding: spacing.cardPadding }, badge: { alignSelf: 'flex-start', borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, paddingHorizontal: spacing.xs, paddingVertical: spacing.xxs },
  progressTrack: { borderRadius: 99, height: 6, overflow: 'hidden', width: '100%' }, progressFill: { borderRadius: 99, height: '100%' },
  statCard: { flex: 1, minWidth: 145 }, statTop: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' }, iconWrap: { alignItems: 'center', borderRadius: radii.sm, height: 34, justifyContent: 'center', width: 34 },
  listRow: { alignItems: 'center', flexDirection: 'row', gap: spacing.componentGap, minHeight: 50 }, rowIcon: { alignItems: 'center', borderRadius: radii.sm, height: 36, justifyContent: 'center', width: 36 }, rowCopy: { flex: 1, gap: 2 },
  empty: { alignItems: 'center', gap: spacing.componentGap, padding: spacing.cardPadding }, center: { textAlign: 'center' }, risk: { alignItems: 'flex-start', borderRadius: radii.md, borderWidth: 1, flexDirection: 'row', gap: spacing.componentGap, padding: spacing.cardPadding }, riskText: { flex: 1 },
  skeletonStack: { gap: 8, width: '100%' },
  skeletonHeaderRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  skeletonMetricRow: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginTop: spacing.xxs },
});
