import { modernBankingColors } from '@/theme/tokens';
import { Pressable, ScrollView, View } from 'react-native';
import { Image } from 'expo-image';
import { Check, ChevronRight, Lightbulb } from 'lucide-react-native';

import { AppText } from '@/components/ui/app-text';
import { useResponsive } from '@/hooks/use-responsive';
import { styles } from '@/styles/auto-invest-not-configured-content.styles';

const emptyStateImage = require('@/assets/illustrations/empty_state.png');
const roboImage = require('@/assets/illustrations/robo_with_coin.png');

const BENEFITS = [
  'Tiết kiệm thời gian tìm kiếm khoản vay',
  'Đầu tư theo đúng tiêu chí của bạn',
  'Đa dạng hóa danh mục, giảm rủi ro',
] as const;

type AutoInvestNotConfiguredProps = {
  bottomInset: number;
  foregroundColor: string;
  mutedColor: string;
  onSetupPress: () => void;
  primaryColor: string;
  surfaceColor: string;
};

export function AutoInvestNotConfigured({
  bottomInset,
  foregroundColor,
  mutedColor,
  onSetupPress,
  primaryColor,
  surfaceColor,
}: AutoInvestNotConfiguredProps) {
  const { contentMaxWidth, horizontalPadding, isCompact, isShortHeight } = useResponsive();

  return (
    <>
      <View style={[styles.hero, { backgroundColor: primaryColor }]}> 
        <View
          style={[
            styles.heroContent,
            {
              alignSelf: 'center',
              maxWidth: contentMaxWidth,
              paddingLeft: Math.max(horizontalPadding + 4, 14),
              width: '100%',
            },
          ]}
        >
          <View style={styles.heroCopy}>
            <AppText style={[styles.heroTitle, isCompact && { fontSize: 20, lineHeight: 25 }]}>Để tiền làm việc{`\n`}thay bạn</AppText>
            <AppText style={styles.heroDescription}>
              Hệ thống sẽ tự động tìm kiếm và đầu tư vào các khoản vay phù hợp với tiêu chí bạn đã thiết lập.
            </AppText>
          </View>

          <Image
            accessibilityLabel="Trợ lý đầu tư tự động"
            contentFit="contain"
            source={roboImage}
            style={[styles.roboImage, isCompact && { height: 114, width: 76 }]}
          />
        </View>
      </View>

      <ScrollView
        contentContainerStyle={[
          styles.content,
          {
            alignSelf: 'center',
            maxWidth: contentMaxWidth,
            paddingBottom: Math.max(bottomInset, 20) + 16,
            paddingHorizontal: horizontalPadding,
            width: '100%',
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.emptySection, isShortHeight && { paddingTop: 16 }]}>
          <Image
            accessibilityLabel="Chưa có cấu hình đầu tư"
            contentFit="contain"
            source={emptyStateImage}
            style={[styles.emptyImage, isShortHeight && { height: 96, width: 116 }]}
          />

          <AppText style={[styles.emptyTitle, { color: foregroundColor }]}> 
            Chưa có cấu hình đầu tư tự động
          </AppText>
          <AppText style={[styles.emptyDescription, { color: mutedColor }]}> 
            Hãy thiết lập tiêu chí để hệ thống tự động tìm kiếm và đầu tư giúp bạn.
          </AppText>

          <Pressable
            accessibilityRole="button"
            onPress={onSetupPress}
            style={({ pressed }) => [
              styles.setupButton,
              isShortHeight && { marginTop: 18 },
              { backgroundColor: primaryColor },
              pressed && styles.pressed,
            ]}
          >
            <AppText numberOfLines={1} style={styles.setupButtonText}>
              Thiết lập ngay
            </AppText>
            <ChevronRight color={modernBankingColors.white} size={18} strokeWidth={2.2} />
          </Pressable>
        </View>

        <View style={[styles.benefitsCard, { backgroundColor: surfaceColor }]}> 
          <View style={styles.benefitsTitleRow}>
            <Lightbulb color={primaryColor} size={19} strokeWidth={2} />
            <AppText style={[styles.benefitsTitle, { color: foregroundColor }]}>Lợi ích</AppText>
          </View>

          {BENEFITS.map((benefit) => (
            <View key={benefit} style={styles.benefitRow}>
              <View style={[styles.checkIcon, { backgroundColor: primaryColor }]}> 
                <Check color={modernBankingColors.white} size={9} strokeWidth={3.2} />
              </View>
              <AppText style={[styles.benefitText, { color: foregroundColor }]}>{benefit}</AppText>
            </View>
          ))}
        </View>
      </ScrollView>
    </>
  );
}
