import { ScrollView, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { useRouter } from 'expo-router';
import { Gauge, ShieldCheck, ShieldAlert, HelpCircle } from 'lucide-react-native';
import { GradientHeader } from '@/features/finance/components/account-screens';
import { AppText } from '@/components/ui/app-text';
import { ErrorState, LoadingState, InfoCard, ProgressBar, StatCard } from '@/components/finance/finance-ui';
import { formatVnd } from '@/features/finance/utils/formatters';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n';
import { useCreditScore } from '../api/credit-score.api';

const CreditScoreSkeleton = () => {
  const theme = useTheme();
  return (
    <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 40, alignItems: 'center' }}>
      <View style={{ width: '100%', maxWidth: 440, gap: 12 }}>
        {/* Card 1 Skeleton */}
        <View style={{ backgroundColor: theme.input, borderColor: theme.border, borderRadius: 16, borderWidth: 1, paddingHorizontal: 12, paddingTop: 14, paddingBottom: 16, width: '100%' }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
              <View style={{ backgroundColor: theme.border, borderRadius: 10, marginRight: 12, width: 36, height: 36, opacity: 0.5 }} />
              <View style={{ flex: 1, gap: 4 }}>
                <View style={{ backgroundColor: theme.border, height: 16, width: '50%', borderRadius: 4, opacity: 0.5 }} />
                <View style={{ backgroundColor: theme.border, height: 12, width: '40%', borderRadius: 4, opacity: 0.5 }} />
              </View>
            </View>
            <View style={{ backgroundColor: theme.border, borderRadius: 12, width: 60, height: 20, opacity: 0.5 }} />
          </View>
          <View style={{ borderBottomWidth: 1, borderBottomColor: theme.border, marginBottom: 16 }} />
          <View style={{ alignItems: 'center', gap: 6, marginBottom: 20 }}>
            <View style={{ backgroundColor: theme.border, height: 40, width: 100, borderRadius: 8, opacity: 0.5 }} />
            <View style={{ width: '100%' }}>
              <View style={{ backgroundColor: theme.border, height: 8, width: '100%', borderRadius: 4, opacity: 0.5, marginVertical: 6 }} />
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
                <View style={{ backgroundColor: theme.border, height: 12, width: 30, borderRadius: 4, opacity: 0.5 }} />
                <View style={{ backgroundColor: theme.border, height: 12, width: 30, borderRadius: 4, opacity: 0.5 }} />
              </View>
            </View>
          </View>
          <View style={{ gap: 12 }}>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ backgroundColor: theme.border, height: 14, width: 100, borderRadius: 4, opacity: 0.5 }} />
              <View style={{ backgroundColor: theme.border, height: 14, width: 80, borderRadius: 4, opacity: 0.5 }} />
            </View>
            <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
              <View style={{ backgroundColor: theme.border, height: 14, width: 90, borderRadius: 4, opacity: 0.5 }} />
              <View style={{ backgroundColor: theme.border, height: 14, width: 60, borderRadius: 4, opacity: 0.5 }} />
            </View>
          </View>
        </View>

        {/* Card 2 Skeleton */}
        <View style={{ backgroundColor: theme.input, borderColor: theme.border, borderRadius: 16, borderWidth: 1, paddingHorizontal: 12, paddingTop: 14, paddingBottom: 16, width: '100%' }}>
          <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 }}>
            <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
              <View style={{ backgroundColor: theme.border, borderRadius: 10, marginRight: 12, width: 36, height: 36, opacity: 0.5 }} />
              <View style={{ flex: 1, gap: 4 }}>
                <View style={{ backgroundColor: theme.border, height: 16, width: '50%', borderRadius: 4, opacity: 0.5 }} />
                <View style={{ backgroundColor: theme.border, height: 12, width: '40%', borderRadius: 4, opacity: 0.5 }} />
              </View>
            </View>
          </View>
          <View style={{ borderBottomWidth: 1, borderBottomColor: theme.border, marginBottom: 12 }} />
          <View style={{ gap: 12 }}>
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
      </View>
    </ScrollView>
  );
};

export function CreditScoreScreen() {
  const theme = useTheme();
  const { t } = useI18n();
  const { data, loading, error, refetch } = useCreditScore();
  const router = useRouter();
  const progress = data ? Math.max(0, Math.min(1, (data.score - data.minScore) / (data.maxScore - data.minScore))) : 0;
  const EligibleIcon = data?.eligibleForNewLoan ? ShieldCheck : ShieldAlert;

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />
      <GradientHeader 
        title={t('creditScore.title' as any)} 
        subtitle={t('creditScore.subtitle' as any)} 
        rightIcon={HelpCircle}
        onRightPress={() => router.push('/(app)/credit-score-info' as any)}
      />
      
      {loading && !data ? (
        <CreditScoreSkeleton />
      ) : error || !data ? (
        <View style={{ flex: 1, justifyContent: 'center' }}>
          <ErrorState message={error?.message ?? 'Không thể tải điểm tín dụng'} onRetry={refetch} />
        </View>
      ) : (
        <ScrollView contentContainerStyle={{ padding: 12, paddingBottom: 40, alignItems: 'center' }}>
          <View style={{ width: '100%', maxWidth: 440, gap: 12 }}>
          
          {/* Card 1: Điểm tín dụng của bạn */}
          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              paddingHorizontal: 12,
              paddingTop: 14,
              paddingBottom: 16,
              width: '100%',
            }}
          >
            {/* Header Row */}
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View style={{ backgroundColor: theme.primary + '15', borderRadius: 10, marginRight: 12, padding: 6, alignItems: 'center', justifyContent: 'center' }}>
                  <Gauge color={theme.primary} size={24} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 14, fontWeight: '700' }} variant="bodyStrong">
                    {t('creditScore.yourScore' as any)}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                    Cập nhật mới nhất
                  </AppText>
                </View>
              </View>
              <View style={{ backgroundColor: theme.primary + '15', borderColor: theme.primary + '30', borderRadius: 12, borderWidth: 1, paddingHorizontal: 10, paddingVertical: 4 }}>
                <AppText style={{ color: theme.primary, fontSize: 11, fontWeight: '700' }} variant="caption">
                  {data.ratingLabel}
                </AppText>
              </View>
            </View>

            <View style={{ borderBottomWidth: 1, borderBottomColor: theme.border, marginBottom: 16 }} />

            {/* Score Content */}
            <View style={{ alignItems: 'center', gap: 6, marginBottom: 20 }}>
              <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 4 }}>
                <AppText style={{ color: theme.primary, fontSize: 32, lineHeight: 40, fontWeight: '800' }}>
                  {data.score}
                </AppText>
                <AppText style={{ fontSize: 14, fontWeight: '600', color: theme.mutedForeground }}>
                  / {data.maxScore}
                </AppText>
              </View>
              <View style={{ width: '100%' }}>
                <ProgressBar value={progress * 100} color={theme.primary} />
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', marginTop: 6 }}>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">{data.minScore}</AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">{data.maxScore}</AppText>
                </View>
              </View>
            </View>

            {/* Limit Info */}
            <View style={{ gap: 12 }}>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <AppText color="mutedForeground" style={{ fontSize: 12 }}>{t('creditScore.currentLimit' as any)}</AppText>
                <AppText style={{ fontSize: 13, fontWeight: '700' }}>{formatVnd(data.maxLoanAmount)}</AppText>
              </View>
              <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                <AppText color="mutedForeground" style={{ fontSize: 12 }}>Trạng thái vay</AppText>
                <View style={{ flexDirection: 'row', alignItems: 'center', gap: 4, flex: 1, justifyContent: 'flex-end' }}>
                  <EligibleIcon color={data.eligibleForNewLoan ? theme.primary : theme.destructive} size={14} />
                  <AppText numberOfLines={1} style={{ color: data.eligibleForNewLoan ? theme.primary : theme.destructive, fontWeight: '600', fontSize: 12, flexShrink: 1 }}>
                    {data.eligibleForNewLoan ? t('creditScore.eligible' as any) : t('creditScore.ineligible' as any)}
                  </AppText>
                </View>
              </View>
            </View>
          </View>

          {/* Card 2: Mục tiêu tiếp theo */}
          {data.nextBand ? (
            <View
              style={{
                backgroundColor: theme.input,
                borderColor: theme.border,
                borderRadius: 16,
                borderWidth: 1,
                paddingHorizontal: 12,
                paddingTop: 14,
                paddingBottom: 16,
                width: '100%',
              }}
            >
              <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 16 }}>
                <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                  <View style={{ backgroundColor: theme.primary + '15', borderRadius: 10, marginRight: 12, padding: 6, alignItems: 'center', justifyContent: 'center' }}>
                    <ShieldCheck color={theme.primary} size={24} />
                  </View>
                  <View style={{ flex: 1 }}>
                    <AppText style={{ fontSize: 14, fontWeight: '700' }} variant="bodyStrong">
                      {t('creditScore.nextBand' as any)}
                    </AppText>
                    <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                      Mục tiêu thăng hạng
                    </AppText>
                  </View>
                </View>
              </View>

              <View style={{ borderBottomWidth: 1, borderBottomColor: theme.border, marginBottom: 12 }} />

              <View style={{ gap: 12 }}>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }}>Điểm cần thêm</AppText>
                  <AppText style={{ fontSize: 13, fontWeight: '600', color: theme.primary }}>+{data.nextBand.pointsRequired} điểm</AppText>
                </View>
                <View style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' }}>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }}>Hạn mức sẽ đạt</AppText>
                  <AppText style={{ fontSize: 13, fontWeight: '700' }}>{formatVnd(data.nextBand.maxLoanAmount)}</AppText>
                </View>
              </View>
            </View>
          ) : null}




        </View>
      </ScrollView>
      )}
    </View>
  );
}
