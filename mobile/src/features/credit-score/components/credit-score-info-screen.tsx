import { ScrollView, View } from 'react-native';
import { StatusBar } from 'expo-status-bar';
import { BarChart2, Info } from 'lucide-react-native';
import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n';
import { useCreditScore } from '../api/credit-score.api';
import { GradientHeader } from '@/features/finance/components/account-screens';
import { useRouter } from 'expo-router';
import { formatVnd } from '@/features/finance/utils/formatters';

export function CreditScoreInfoScreen() {
  const theme = useTheme();
  const { t } = useI18n();
  const { data } = useCreditScore();
  const router = useRouter();

  return (
    <View style={{ flex: 1, backgroundColor: theme.background }}>
      <StatusBar style="light" />
      <GradientHeader 
        title="Ý nghĩa điểm tín dụng" 
        subtitle="Hiểu rõ về cách thức hoạt động của điểm tín dụng" 
        onBack={() => router.back()} 
      />

      <ScrollView contentContainerStyle={{ paddingHorizontal: 12, paddingTop: 10, paddingBottom: 40, alignItems: 'center' }}>
        <View style={{ width: '100%', maxWidth: 440, gap: 12 }}>
          {/* Card 1: Thang điểm tín dụng */}
          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              paddingHorizontal: 10,
              paddingTop: 12,
              paddingBottom: 16,
              width: '100%',
            }}
          >
            {/* Header Row */}
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View style={{ backgroundColor: theme.primary + '15', borderRadius: 10, marginRight: 12, padding: 6 }}>
                  <BarChart2 color={theme.primary} size={24} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 14, fontWeight: '700' }} variant="bodyStrong">
                    {t('creditScore.bands' as any)}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                    Các mốc điểm và xếp loại tương ứng
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomWidth: 1, borderBottomColor: theme.border, marginBottom: 12 }} />

            <View style={{ gap: 12 }}>
              {data?.bands.map((band) => (
                <View key={band.rating} style={{ flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center', paddingVertical: 4 }}>
                  <AppText style={{ color: band.rating === data.rating ? theme.primary : theme.mutedForeground, fontWeight: band.rating === data.rating ? '700' : '500', fontSize: 13 }}>
                    {band.minimumScore} – {band.maximumScore}
                  </AppText>
                  <View style={{ alignItems: 'flex-end' }}>
                    <AppText style={{ color: band.rating === data.rating ? theme.primary : theme.foreground, fontWeight: band.rating === data.rating ? '700' : '600', fontSize: 13 }}>
                      {band.ratingLabel}
                    </AppText>
                    <AppText style={{ color: band.rating === data.rating ? theme.primary : theme.mutedForeground, fontSize: 11, marginTop: 2, fontWeight: band.rating === data.rating ? '600' : '400' }}>
                      Hạn mức: {band.maxLoanAmount != null ? formatVnd(band.maxLoanAmount) : '...'}
                    </AppText>
                  </View>
                </View>
              ))}
            </View>
          </View>

          {/* Card 2: Ý nghĩa */}
          <View
            style={{
              backgroundColor: theme.input,
              borderColor: theme.border,
              borderRadius: 16,
              borderWidth: 1,
              paddingHorizontal: 10,
              paddingTop: 12,
              paddingBottom: 16,
              width: '100%',
            }}
          >
            {/* Header Row */}
            <View style={{ alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between', marginBottom: 12 }}>
              <View style={{ alignItems: 'center', flexDirection: 'row', flex: 1 }}>
                <View style={{ backgroundColor: theme.primary + '15', borderRadius: 10, marginRight: 12, padding: 6 }}>
                  <Info color={theme.primary} size={24} />
                </View>
                <View style={{ flex: 1 }}>
                  <AppText style={{ fontSize: 14, fontWeight: '700' }} variant="bodyStrong">
                    {t('creditScore.howUsed' as any)}
                  </AppText>
                  <AppText color="mutedForeground" style={{ fontSize: 12 }} variant="caption">
                    Nguyên tắc và ý nghĩa
                  </AppText>
                </View>
              </View>
            </View>

            <View style={{ borderBottomWidth: 1, borderBottomColor: theme.border, marginBottom: 12 }} />

            <View style={{ gap: 8 }}>
              <AppText color="mutedForeground" style={{ lineHeight: 20, fontSize: 13 }}>
                {t('creditScore.explanation' as any)}
              </AppText>
              
              <View style={{ backgroundColor: theme.primary + '10', padding: 12, borderRadius: 8, marginTop: 4 }}>
                <AppText color="primary" variant="caption" style={{ fontStyle: 'italic', fontWeight: '500' }}>
                  {t('creditScore.disclaimer' as any)}
                </AppText>
              </View>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
