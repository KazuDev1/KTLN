import { ScrollView, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { BarChart2, Info, X } from 'lucide-react-native';
import { AppText } from '@/components/ui/app-text';
import { useAppTheme } from '@/theme/theme-provider';
import { useI18n } from '@/i18n';
import { useCreditScore } from '../api/credit-score.api';
import { GradientHeader } from '@/components/navigation/app-header';
import { useLocalSearchParams, useRouter } from 'expo-router';
import { formatVnd } from '@/features/finance/utils/formatters';

export function CreditScoreInfoScreen() {
  const { theme, mode } = useAppTheme();
  const isDark = mode === 'dark';
  const { locale, t } = useI18n();
  const { loanId } = useLocalSearchParams<{ loanId?: string }>();
  const { data } = useCreditScore(loanId);
  const router = useRouter();

  const dividerColor = isDark ? 'rgba(255, 255, 255, 0.08)' : theme.border;

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />
      <GradientHeader 
        onBack={() => router.back()}
        onRightPress={() => router.back()} 
        rightIcon={X}
        title="Ý nghĩa điểm tín dụng" 
      />

      <ScrollView
        contentContainerStyle={{ paddingBottom: 36 }}
        showsVerticalScrollIndicator={false}
      >
        {/* Section 1: Thang điểm */}
        <View
          style={{
            width: '100%',
            paddingHorizontal: 16,
            paddingTop: 16,
            paddingBottom: 20,
            borderBottomWidth: 1,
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
                <BarChart2 color={theme.primary} size={22} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={{ fontSize: 15, fontWeight: '700' }} variant="bodyStrong">
                  {t('creditScore.bands')}
                </AppText>
                <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                  Các mốc điểm và xếp loại tương ứng
                </AppText>
              </View>
            </View>
          </View>

          <View style={{ gap: 14 }}>
            {data?.bands.map((band) => {
              const isCurrentBand = band.rating === data.rating;
              return (
                <View
                  key={band.rating}
                  style={{
                    flexDirection: 'row',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    paddingVertical: 6,
                    paddingHorizontal: isCurrentBand ? 10 : 0,
                    borderRadius: isCurrentBand ? 8 : 0,
                    backgroundColor: isCurrentBand
                      ? isDark
                        ? 'rgba(245, 158, 11, 0.1)'
                        : `${theme.primary}12`
                      : 'transparent',
                  }}
                >
                  <AppText
                    style={{
                      color: isCurrentBand ? theme.primary : theme.mutedForeground,
                      fontWeight: isCurrentBand ? '700' : '500',
                      fontSize: 13.5,
                    }}
                  >
                    {band.minimumScore} – {band.maximumScore}
                  </AppText>
                  <View style={{ alignItems: 'flex-end' }}>
                    <AppText
                      style={{
                        color: isCurrentBand ? theme.primary : theme.foreground,
                        fontWeight: isCurrentBand ? '700' : '600',
                        fontSize: 13.5,
                      }}
                    >
                      {band.ratingLabel}
                    </AppText>
                    <AppText
                      style={{
                        color: isCurrentBand ? theme.primary : theme.mutedForeground,
                        fontSize: 11.5,
                        marginTop: 2,
                        fontWeight: isCurrentBand ? '600' : '400',
                      }}
                    >
                      Hạn mức: {band.maxLoanAmount != null ? formatVnd(band.maxLoanAmount, locale) : '...'}
                    </AppText>
                  </View>
                </View>
              );
            })}
          </View>
        </View>

        {/* Section 2: Nguyên tắc & Ý nghĩa */}
        <View
          style={{
            width: '100%',
            paddingHorizontal: 16,
            paddingTop: 18,
            paddingBottom: 24,
            borderBottomWidth: 1,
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
                <Info color={theme.primary} size={22} />
              </View>
              <View style={{ flex: 1 }}>
                <AppText style={{ fontSize: 15, fontWeight: '700' }} variant="bodyStrong">
                  {t('creditScore.howUsed')}
                </AppText>
                <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                  Nguyên tắc và ý nghĩa
                </AppText>
              </View>
            </View>
          </View>

          <View style={{ gap: 12 }}>
            <AppText color="mutedForeground" style={{ lineHeight: 22, fontSize: 13.5 }}>
              {t('creditScore.explanation')}
            </AppText>
            
            <View
              style={{
                backgroundColor: isDark ? 'rgba(245, 158, 11, 0.08)' : `${theme.primary}10`,
                borderColor: isDark ? 'rgba(245, 158, 11, 0.25)' : `${theme.primary}30`,
                borderWidth: 1,
                padding: 12,
                borderRadius: 10,
                marginTop: 4,
              }}
            >
              <AppText color="primary" variant="caption" style={{ fontStyle: 'italic', fontWeight: '500', lineHeight: 18 }}>
                {t('creditScore.disclaimer')}
              </AppText>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
