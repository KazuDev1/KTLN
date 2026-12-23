import { ScrollView, StyleSheet, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { BarChart2, CheckCircle2, Info, ShieldCheck } from 'lucide-react-native';
import { AppText } from '@/components/ui/app-text';
import { Skeleton } from '@/components/ui/skeleton';
import { useResponsive } from '@/hooks/use-responsive';
import { useAppTheme } from '@/theme/theme-provider';
import { cardLayout, modernBankingColors } from '@/theme/tokens';
import { useI18n } from '@/i18n';
import { useCreditScore } from '../api/credit-score.api';
import { GradientHeader } from '@/components/navigation/app-header';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatVnd } from '@/features/finance/utils/formatters';

export function CreditScoreInfoScreen() {
  const { theme, isDark } = useAppTheme();
  const { contentMaxWidth, horizontalPadding } = useResponsive();
  const { locale, t } = useI18n();
  const { loanId } = useLocalSearchParams<{ loanId?: string }>();
  const { data, loading } = useCreditScore(loanId);
  const router = useRouter();

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <GradientHeader
        onBack={() => router.back()}
        subtitle="Chi tiết xếp hạng & cách đánh giá"
        title="Ý nghĩa điểm tín dụng"
      />

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        overScrollMode="never"
        showsVerticalScrollIndicator={false}
      >
        <View
          style={[
            styles.container,
            {
              maxWidth: contentMaxWidth,
              paddingHorizontal: horizontalPadding,
            },
          ]}
        >
          {/* Card 1: Bảng thang điểm & Xếp loại */}
          <View
            style={[
              styles.card,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <View style={styles.cardHeader}>
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={[
                    styles.cardHeaderIcon,
                    {
                      backgroundColor: isDark ? 'rgba(59, 130, 246, 0.15)' : modernBankingColors.primaryLight,
                    },
                  ]}
                >
                  <BarChart2 color={theme.primary} size={18} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 14.5, fontWeight: '700' }} variant="bodyStrong">
                    {t('creditScore.bands')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 11.5, marginTop: 1 }} variant="caption">
                    Các mốc điểm và xếp loại tương ứng
                  </AppText>
                </View>
              </View>
            </View>

            <View style={[styles.cardDivider, { backgroundColor: theme.border }]} />

            <View style={{ gap: 8 }}>
              {loading || !data ? (
                <>
                  <Skeleton borderRadius={10} height={54} width="100%" />
                  <Skeleton borderRadius={10} height={54} width="100%" />
                  <Skeleton borderRadius={10} height={54} width="100%" />
                </>
              ) : (
                data.bands.map((band) => {
                  const isCurrentBand = band.rating === data.rating;
                  return (
                    <View
                      key={band.rating}
                      style={[
                        styles.bandRow,
                        {
                          backgroundColor: isCurrentBand
                            ? isDark
                              ? 'rgba(59, 130, 246, 0.12)'
                              : `${theme.primary}12`
                            : isDark
                              ? 'rgba(255, 255, 255, 0.02)'
                              : modernBankingColors.surfaceSecondary,
                          borderColor: isCurrentBand
                            ? isDark
                              ? 'rgba(96, 165, 250, 0.35)'
                              : `${theme.primary}35`
                            : 'transparent',
                          borderWidth: isCurrentBand ? 1 : 0,
                        },
                      ]}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                        {isCurrentBand ? (
                          <CheckCircle2 color={theme.primary} size={15} />
                        ) : (
                          <View
                            style={{
                              width: 6,
                              height: 6,
                              borderRadius: 3,
                              backgroundColor: theme.mutedForeground,
                              marginLeft: 4,
                              marginRight: 4,
                            }}
                          />
                        )}
                        <View>
                          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6 }}>
                            <AppText
                              style={{
                                color: isCurrentBand ? theme.primary : theme.foreground,
                                fontWeight: isCurrentBand ? '700' : '600',
                                fontSize: 13,
                              }}
                            >
                              {band.ratingLabel}
                            </AppText>
                            {isCurrentBand ? (
                              <View
                                style={{
                                  backgroundColor: isDark ? 'rgba(59, 130, 246, 0.2)' : modernBankingColors.primaryLight,
                                  borderRadius: 6,
                                  paddingHorizontal: 5,
                                  paddingVertical: 1.5,
                                }}
                              >
                                <AppText style={{ color: theme.primary, fontSize: 10, fontWeight: '700' }}>
                                  Hiện tại
                                </AppText>
                              </View>
                            ) : null}
                          </View>
                          <AppText
                            color={isCurrentBand ? 'primary' : 'mutedForeground'}
                            style={{ fontSize: 11.5, marginTop: 1, fontWeight: isCurrentBand ? '600' : '400' }}
                          >
                            {band.minimumScore} – {band.maximumScore} điểm
                          </AppText>
                        </View>
                      </View>

                      <View style={{ alignItems: 'flex-end' }}>
                        <AppText color="mutedForeground" style={{ fontSize: 10.5 }} variant="caption">
                          Hạn mức vay tối đa
                        </AppText>
                        <AppText
                          style={{
                            color: isCurrentBand ? theme.primary : theme.foreground,
                            fontSize: 13,
                            fontWeight: '700',
                            marginTop: 1,
                          }}
                        >
                          {band.maxLoanAmount != null ? formatVnd(band.maxLoanAmount, locale) : '—'}
                        </AppText>
                      </View>
                    </View>
                  );
                })
              )}
            </View>
          </View>

          {/* Card 2: Nguyên tắc & Cơ chế đánh giá điểm */}
          <View
            style={[
              styles.card,
              {
                backgroundColor: theme.surface,
                borderColor: theme.border,
              },
            ]}
          >
            <View style={styles.cardHeader}>
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={[
                    styles.cardHeaderIcon,
                    {
                      backgroundColor: isDark ? 'rgba(16, 185, 129, 0.15)' : modernBankingColors.successBackground,
                    },
                  ]}
                >
                  <Info color={isDark ? '#4ADE80' : modernBankingColors.success} size={18} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 14.5, fontWeight: '700' }} variant="bodyStrong">
                    {t('creditScore.howUsed')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 11.5, marginTop: 1 }} variant="caption">
                    Cơ chế tính điểm & Quyền lợi
                  </AppText>
                </View>
              </View>
            </View>

            <View style={[styles.cardDivider, { backgroundColor: theme.border }]} />

            <View style={{ gap: 10 }}>
              <AppText color="mutedForeground" style={{ fontSize: 12.5, lineHeight: 19 }}>
                {t('creditScore.explanation')}
              </AppText>

              {/* Hộp khuyến cáo thông tin */}
              <View
                style={[
                  styles.disclaimerBox,
                  {
                    backgroundColor: isDark ? 'rgba(59, 130, 246, 0.08)' : `${theme.primary}0D`,
                    borderColor: isDark ? 'rgba(96, 165, 250, 0.25)' : `${theme.primary}25`,
                  },
                ]}
              >
                <ShieldCheck color={theme.primary} size={16} style={{ marginTop: 1 }} />
                <AppText
                  color="primary"
                  style={{
                    fontSize: 11.5,
                    fontStyle: 'italic',
                    fontWeight: '500',
                    lineHeight: 17,
                    flex: 1,
                  }}
                  variant="caption"
                >
                  {t('creditScore.disclaimer')}
                </AppText>
              </View>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  scrollContent: {
    paddingTop: 8,
    paddingBottom: 28,
  },
  container: {
    alignSelf: 'center',
    gap: 8,
    width: '100%',
  },
  card: {
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: cardLayout.inset,
    paddingVertical: 12,
  },
  cardHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 4,
  },
  cardHeaderIcon: {
    alignItems: 'center',
    borderRadius: 8,
    height: 32,
    justifyContent: 'center',
    marginRight: 10,
    width: 32,
  },
  cardDivider: {
    height: StyleSheet.hairlineWidth,
    marginVertical: 10,
  },
  bandRow: {
    alignItems: 'center',
    borderRadius: 8,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  disclaimerBox: {
    borderRadius: 8,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 8,
    padding: 10,
  },
});

