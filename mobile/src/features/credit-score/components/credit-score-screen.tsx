import { ScrollView, TouchableOpacity, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { ChevronRight, Gauge, HelpCircle, ShieldAlert, ShieldCheck } from 'lucide-react-native';
import { GradientHeader } from '@/features/finance/components/account-screens';
import { AppText } from '@/components/ui/app-text';
import { ErrorState } from '@/components/finance/finance-ui';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n';
import { CreditScoreGauge } from './credit-score-gauge';
import { useCreditScore } from '../api/credit-score.api';

const CreditScoreSkeleton = ({ isInvestorView }: { isInvestorView?: boolean }) => {
  const { theme, mode } = useAppTheme();
  const isDark = mode === 'dark';
  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border;

  return (
    <ScrollView contentContainerStyle={{ paddingBottom: 32, paddingHorizontal: 12, paddingTop: 8 }}>
      <View style={{ width: '100%' }}>
        {/* Section 1 Skeleton */}
        <View
          style={{
            paddingHorizontal: 12,
            paddingTop: 16,
            paddingBottom: 12,
            borderWidth: 0.5,
                borderRadius: 8,
                marginBottom: 8,
                backgroundColor: theme.surface,
            borderBottomColor: dividerColor,
          }}
        >
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
              <View style={{ backgroundColor: theme.border, borderRadius: 10, marginRight: 12, width: 38, height: 38, opacity: 0.5 }} />
              <View style={{ flex: 1, gap: 5 }}>
                <View style={{ backgroundColor: theme.border, height: 16, width: '50%', borderRadius: 4, opacity: 0.5 }} />
                <View style={{ backgroundColor: theme.border, height: 12, width: '35%', borderRadius: 4, opacity: 0.5 }} />
              </View>
            </View>
            <View style={{ backgroundColor: theme.border, borderRadius: 12, width: 60, height: 22, opacity: 0.5 }} />
          </View>
          <View style={{ alignItems: 'center', gap: 6, marginVertical: 20 }}>
            <View style={{ backgroundColor: theme.border, height: 130, width: '75%', borderRadius: 12, opacity: 0.3 }} />
          </View>
          {!isInvestorView && (
            <View style={{ gap: 14, marginTop: 8 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={{ backgroundColor: theme.border, height: 14, width: 120, borderRadius: 4, opacity: 0.5 }} />
                <View style={{ backgroundColor: theme.border, height: 14, width: 90, borderRadius: 4, opacity: 0.5 }} />
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={{ backgroundColor: theme.border, height: 14, width: 90, borderRadius: 4, opacity: 0.5 }} />
                <View style={{ backgroundColor: theme.border, height: 14, width: 70, borderRadius: 4, opacity: 0.5 }} />
              </View>
            </View>
          )}
        </View>

        {/* Section 2 Skeleton */}
        {!isInvestorView && (
          <View
            style={{
              paddingHorizontal: 12,
              paddingTop: 12,
              paddingBottom: 12,
              borderWidth: 0.5,
                borderRadius: 8,
                marginBottom: 8,
                backgroundColor: theme.surface,
              borderBottomColor: dividerColor,
            }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View style={{ backgroundColor: theme.border, borderRadius: 10, marginRight: 12, width: 38, height: 38, opacity: 0.5 }} />
                <View style={{ flex: 1, gap: 5 }}>
                  <View style={{ backgroundColor: theme.border, height: 16, width: '50%', borderRadius: 4, opacity: 0.5 }} />
                  <View style={{ backgroundColor: theme.border, height: 12, width: '35%', borderRadius: 4, opacity: 0.5 }} />
                </View>
              </View>
            </View>
            <View style={{ gap: 14, marginTop: 8 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={{ backgroundColor: theme.border, height: 14, width: 100, borderRadius: 4, opacity: 0.5 }} />
                <View style={{ backgroundColor: theme.border, height: 14, width: 70, borderRadius: 4, opacity: 0.5 }} />
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <View style={{ backgroundColor: theme.border, height: 14, width: 110, borderRadius: 4, opacity: 0.5 }} />
                <View style={{ backgroundColor: theme.border, height: 14, width: 90, borderRadius: 4, opacity: 0.5 }} />
              </View>
            </View>
          </View>
        )}
      </View>
    </ScrollView>
  );
};

export type CreditScoreScreenProps = {
  loanId?: string;
  borrowerName?: string;
  isInvestorView?: boolean;
};

export function CreditScoreScreen(props?: CreditScoreScreenProps) {
  const router = useRouter();
  const params = useLocalSearchParams<{ loanId?: string; borrowerName?: string; isInvestorView?: string }>();
  const loanId = props?.loanId ?? params.loanId;
  const borrowerName = props?.borrowerName ?? params.borrowerName;
  const isInvestorView = props?.isInvestorView ?? (params.isInvestorView === 'true' || Boolean(loanId));

  const { theme, mode } = useAppTheme();
  const isDark = mode === 'dark';
  const { locale, t } = useI18n();
  const { data, loading, error, refetch } = useCreditScore(loanId);
  const EligibleIcon = data?.eligibleForNewLoan ? ShieldCheck : ShieldAlert;

  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border;

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <GradientHeader
        onBack={isInvestorView ? () => router.back() : undefined}
        subtitle={
          isInvestorView
            ? borrowerName
              ? `Người vay: ${borrowerName}`
              : t('creditScore.borrowerSubtitle', { defaultValue: 'Điểm tín dụng của người vay' })
            : t('creditScore.subtitle')
        }
        title={t('creditScore.title')}
      />

      {loading && !data ? (
        <CreditScoreSkeleton isInvestorView={isInvestorView} />
      ) : error || !data ? (
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <ErrorState message={error?.message ?? 'Không thể tải điểm tín dụng'} onRetry={refetch} />
        </View>
      ) : (
        <ScrollView
          contentContainerStyle={{ paddingBottom: 36 }}
          showsVerticalScrollIndicator={false}
        >
          {/* Section 1: Điểm tín dụng chính */}
          <View
            style={{
              width: '100%',
              paddingHorizontal: 12,
              paddingTop: 16,
              paddingBottom: 12,
              borderWidth: 0.5,
                borderRadius: 8,
                marginBottom: 8,
                backgroundColor: theme.surface,
              borderBottomColor: dividerColor,
            }}
          >
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View
                  style={{
                    backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : `${theme.primary}15`,
                    borderRadius: 10,
                    marginRight: 12,
                    padding: 8,
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Gauge color={theme.primary} size={22} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 15, fontWeight: '700' }} variant="bodyStrong">
                    {isInvestorView
                      ? borrowerName
                        ? `Điểm tín dụng của ${borrowerName}`
                        : 'Điểm tín dụng người vay'
                      : t('creditScore.yourScore')}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                    {t('creditScore.latestUpdate')}
                  </AppText>
                </View>
              </View>

              <View
                style={{
                  backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : `${theme.primary}15`,
                  borderColor: isDark ? 'rgba(245, 158, 11, 0.28)' : `${theme.primary}30`,
                  borderRadius: 12,
                  borderWidth: 1,
                  paddingHorizontal: 10,
                  paddingVertical: 4,
                }}
              >
                <AppText style={{ color: theme.primary, fontSize: 11.5, fontWeight: '700' }} variant="caption">
                  {data.ratingLabel}
                </AppText>
              </View>
            </View>

            <CreditScoreGauge
              maxScore={data.maxScore}
              minScore={data.minScore}
              score={data.score}
            />

            {!isInvestorView && (
              <>
                <View style={{ borderWidth: 0.5,
                borderRadius: 8,
                marginBottom: 8,
                backgroundColor: theme.surface, borderBottomColor: dividerColor, marginTop: 12, marginBottom: 14 }} />

                <View style={{ gap: 14 }}>
                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <AppText color="mutedForeground" style={{ fontSize: 13 }}>
                      {t('creditScore.currentLimit')}
                    </AppText>
                    <AppText style={{ fontSize: 14.5, fontWeight: '700' }}>
                      {formatVnd(data.maxLoanAmount, locale)}
                    </AppText>
                  </View>

                  <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                    <AppText color="mutedForeground" style={{ fontSize: 13 }}>
                      {t('creditScore.borrowingStatus')}
                    </AppText>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 5, flex: 1, justifyContent: 'flex-end' }}>
                      <EligibleIcon
                        color={data.eligibleForNewLoan ? theme.primary : theme.destructive}
                        size={15}
                      />
                      <AppText
                        numberOfLines={1}
                        style={{
                          color: data.eligibleForNewLoan ? theme.primary : theme.destructive,
                          fontWeight: '600',
                          fontSize: 13,
                          flexShrink: 1,
                        }}
                      >
                        {data.eligibleForNewLoan
                          ? t('creditScore.eligible')
                          : t('creditScore.ineligible')}
                      </AppText>
                    </View>
                  </View>
                </View>
              </>
            )}
          </View>

          {/* Section 2: Mục tiêu thăng hạng (nếu có) */}
          {!isInvestorView && data.nextBand ? (
            <View
              style={{
                width: '100%',
                paddingHorizontal: 12,
                paddingTop: 12,
                paddingBottom: 12,
                borderWidth: 0.5,
                borderRadius: 8,
                marginBottom: 8,
                backgroundColor: theme.surface,
                borderBottomColor: dividerColor,
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 14 }}>
                <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                  <View
                    style={{
                      backgroundColor: isDark ? 'rgba(245, 158, 11, 0.12)' : `${theme.primary}15`,
                      borderRadius: 10,
                      marginRight: 12,
                      padding: 8,
                      alignItems: 'center',
                      justifyContent: 'center',
                    }}
                  >
                    <ShieldCheck color={theme.primary} size={22} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={{ fontSize: 15, fontWeight: '700' }} variant="bodyStrong">
                      {t('creditScore.nextBand')}
                    </AppText>
                    <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                      {t('creditScore.goal')}
                    </AppText>
                  </View>
                </View>
              </View>

              <View style={{ gap: 14 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <AppText color="mutedForeground" style={{ fontSize: 13 }}>
                    {t('creditScore.pointsToNext')}
                  </AppText>
                  <AppText style={{ fontSize: 14, fontWeight: '700', color: theme.primary }}>
                    +{data.nextBand.pointsRequired} điểm
                  </AppText>
                </View>

                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <AppText color="mutedForeground" style={{ fontSize: 13 }}>
                    {t('creditScore.nextLimit')}
                  </AppText>
                  <AppText style={{ fontSize: 14.5, fontWeight: '700' }}>
                    {formatVnd(data.nextBand.maxLoanAmount, locale)}
                  </AppText>
                </View>
              </View>
            </View>
          ) : null}

          {/* Section 3: Lối tắt tìm hiểu ý nghĩa điểm tín dụng */}
          <TouchableOpacity
            activeOpacity={0.75}
            onPress={() => router.push({ pathname: '/(app)/credit-score-info', params: loanId ? { loanId } : undefined } as any)}
            style={{
              width: '100%',
              paddingHorizontal: 12,
              paddingVertical: 18,
              flexDirection: 'row',
              alignItems: 'center',
              justifyContent: 'space-between',
              borderWidth: 0.5,
                borderRadius: 8,
                marginBottom: 8,
                backgroundColor: theme.surface,
              borderBottomColor: dividerColor,
            }}
          >
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, flex: 1 }}>
              <View
                style={{
                  backgroundColor: isDark ? 'rgba(255, 255, 255, 0.06)' : `${theme.border}40`,
                  borderRadius: 10,
                  padding: 8,
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
              >
                <HelpCircle color={theme.foreground} size={20} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={{ fontSize: 14, fontWeight: '600' }}>
                  {t('creditScore.guideTitle')}
                </AppText>
                <AppText color="mutedForeground" style={{ fontSize: 11.5, marginTop: 1 }}>
                  {t('creditScore.guideSubtitle')}
                </AppText>
              </View>
            </View>
            <ChevronRight color={theme.mutedForeground} size={18} />
          </TouchableOpacity>
        </ScrollView>
      )}
    </View>
  );
}
