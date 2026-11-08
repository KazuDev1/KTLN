import { modernBankingColors } from '@/theme/tokens';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ArrowRight, CheckCircle2, ShieldCheck } from 'lucide-react-native';
import {
  ImageBackground,
  Platform,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/hooks/use-theme';

export function RegisterSuccessScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const theme = useTheme();

  const cardTopOffset = Math.max(180, insets.top + 155);
  const headerHeight = cardTopOffset + 75;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="dark" />

      <View style={[styles.headerContainer, { height: headerHeight }]}>
        <ImageBackground
          resizeMode="cover"
          source={require('@/assets/backgrounds/auth-bg.jpg')}
          style={StyleSheet.absoluteFill}
        >
          <View style={[StyleSheet.absoluteFill, { backgroundColor: modernBankingColors.surface }]} />
          <View style={[styles.logoSafeArea, { height: cardTopOffset, paddingTop: insets.top + 12 }]}>
            <View style={styles.logoWrapper}>
              <View style={styles.ambientGlow} />
              <View style={styles.brandTitleRow}>
                <AppText style={[styles.logoLend, { color: theme.primary }]}>PERA</AppText>
                <AppText style={styles.logoMate}>Mate</AppText>
                <View style={[styles.brandAccentDot, { backgroundColor: theme.primary }]} />
              </View>
              <View style={styles.dotsRow}>
                {[0.4, 0.75, 1, 0.75, 0.4].map((opacity, i) => (
                  <View
                    key={i}
                    style={[
                      styles.amberDot,
                      {
                        backgroundColor: theme.primary,
                        opacity,
                        width: i === 2 ? 14 : 4,
                      },
                    ]}
                  />
                ))}
              </View>
              <View style={styles.sloganRow}>
                <View style={styles.sloganLine} />
                <AppText style={styles.sloganText}>NGƯỜI BẠN ĐỒNG HÀNH TÀI CHÍNH TIN CẬY</AppText>
                <View style={styles.sloganLine} />
              </View>
            </View>
          </View>
        </ImageBackground>
      </View>

      <ScrollView
        bounces={false}
        contentContainerStyle={[styles.scrollContent, { paddingTop: cardTopOffset }]}
        showsVerticalScrollIndicator={false}
      >
        <View
          style={[
            styles.sheetCard,
            {
              backgroundColor: theme.surface,
              paddingBottom: Math.max(insets.bottom, 16) + 12,
            },
          ]}
        >
          <View style={styles.contentWrapper}>
            <View style={styles.mainSection}>
              <View style={styles.badgeWrapper}>
                <View style={styles.outerCircle}>
                  <View style={styles.innerCircle}>
                    <CheckCircle2 color={modernBankingColors.success} size={32} strokeWidth={2.4} />
                  </View>
                </View>
              </View>

              <AppText style={styles.title}>Đăng ký thành công!</AppText>
              <AppText style={styles.subtitle}>
                Số điện thoại của bạn đã được xác minh thành công.
              </AppText>

              <View style={styles.tipsBox}>
                <View style={styles.tipRow}>
                  <ShieldCheck color={modernBankingColors.warning} size={16} strokeWidth={2.2} />
                  <AppText style={styles.tipText}>
                    Đăng nhập bằng số điện thoại và mật khẩu vừa tạo.
                  </AppText>
                </View>
                <View style={styles.tipDivider} />
                <View style={styles.tipRow}>
                  <ShieldCheck color={modernBankingColors.success} size={16} strokeWidth={2.2} />
                  <AppText style={styles.tipText}>
                    Hoàn tất eKYC sau khi đăng nhập để kích hoạt hạn mức.
                  </AppText>
                </View>
              </View>

              <AnimatedPressable
                accessibilityRole="button"
                onPress={() => router.replace('/login')}
                scaleTo={0.98}
                style={styles.buttonWrapper}
              >
                <View style={[styles.primaryButton, { backgroundColor: theme.primary }]}>
                  <AppText style={styles.primaryButtonText}>Đăng nhập ngay</AppText>
                  <ArrowRight color={modernBankingColors.white} size={16} strokeWidth={2.4} />
                </View>
              </AnimatedPressable>
            </View>

            <View style={styles.appFooter}>
              <AppText style={styles.versionText}>Version 1.0.0</AppText>
              <AppText style={styles.creditsText}>
                Được thiết kế và phát triển bởi{' '}
                <Text style={[styles.creditsBrand, { color: theme.primaryDark }]}>
                  Fusion Dream
                </Text>
              </AppText>
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  headerContainer: {
    backgroundColor: modernBankingColors.surface,
    left: 0,
    overflow: 'hidden',
    position: 'absolute',
    right: 0,
    top: 0,
    width: '100%',
  },
  logoSafeArea: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingBottom: 16,
  },
  logoWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  ambientGlow: {
    backgroundColor: 'rgba(29, 78, 216, 0.06)',
    borderRadius: 30,
    height: 54,
    position: 'absolute',
    top: 4,
    width: 180,
  },
  brandTitleRow: {
    alignItems: 'baseline',
    flexDirection: 'row',
  },
  logoLend: {
    fontSize: 32,
    fontWeight: '900',
    letterSpacing: 0.8,
    textShadowColor: 'rgba(29, 78, 216, 0.18)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 12,
  },
  logoMate: {
    color: modernBankingColors.textPrimary,
    fontSize: 32,
    fontWeight: '700',
    letterSpacing: -0.2,
    textShadowColor: 'rgba(17, 24, 39, 0.12)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 8,
  },
  brandAccentDot: {
    borderRadius: 3,
    height: 6,
    marginBottom: 4,
    marginLeft: 3,
    width: 6,
    ...(Platform.OS === 'ios'
      ? {
          shadowColor: modernBankingColors.primary,
          shadowOffset: { height: 1, width: 0 },
          shadowOpacity: 0.9,
          shadowRadius: 4,
        }
      : {
          elevation: 4,
        }),
  },
  dotsRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
    marginVertical: 4,
  },
  amberDot: {
    borderRadius: 2,
    height: 3.5,
    ...(Platform.OS === 'ios'
      ? {
          shadowColor: modernBankingColors.primary,
          shadowOffset: { height: 1, width: 0 },
          shadowOpacity: 0.8,
          shadowRadius: 3,
        }
      : {}),
  },
  sloganRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 7,
    marginTop: 2,
  },
  sloganLine: {
    backgroundColor: modernBankingColors.borderSubtle,
    height: 0.75,
    width: 14,
  },
  sloganText: {
    color: modernBankingColors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 1.3,
    opacity: 0.9,
    textAlign: 'center',
  },
  scrollContent: {
    flexGrow: 1,
  },
  sheetCard: {
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    flex: 1,
    overflow: 'hidden',
    paddingHorizontal: 12,
    paddingTop: 24,
    width: '100%',
    ...(Platform.OS === 'ios'
      ? {
          shadowColor: '#000000',
          shadowOffset: { height: -3, width: 0 },
          shadowOpacity: 0.1,
          shadowRadius: 10,
        }
      : {}),
  },
  contentWrapper: {
    flex: 1,
    justifyContent: 'space-between',
    width: '100%',
  },
  mainSection: {
    alignItems: 'center',
    width: '100%',
  },
  badgeWrapper: {
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 14,
  },
  outerCircle: {
    alignItems: 'center',
    backgroundColor: modernBankingColors.successBackground,
    borderRadius: 36,
    height: 68,
    justifyContent: 'center',
    width: 68,
  },
  innerCircle: {
    alignItems: 'center',
    backgroundColor: modernBankingColors.successBackground,
    borderRadius: 26,
    height: 50,
    justifyContent: 'center',
    width: 50,
  },
  title: {
    color: modernBankingColors.textPrimary,
    fontSize: 21,
    fontWeight: '700',
    lineHeight: 25,
    textAlign: 'center',
  },
  subtitle: {
    color: modernBankingColors.textSecondary,
    fontSize: 14,
    lineHeight: 19,
    marginTop: 4,
    textAlign: 'center',
  },
  tipsBox: {
    backgroundColor: modernBankingColors.surfaceSecondary,
    borderColor: modernBankingColors.border,
    borderRadius: 12,
    borderWidth: 1,
    gap: 8,
    marginTop: 18,
    padding: 12,
    width: '100%',
  },
  tipRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  tipText: {
    color: modernBankingColors.textPrimary,
    flex: 1,
    fontSize: 14,
    lineHeight: 19,
  },
  tipDivider: {
    backgroundColor: modernBankingColors.disabled,
    height: 1,
    width: '100%',
  },
  buttonWrapper: {
    marginTop: 20,
    width: '100%',
  },
  primaryButton: {
    alignItems: 'center',
    borderRadius: 9,
    flexDirection: 'row',
    gap: 6,
    height: 44,
    justifyContent: 'center',
    paddingHorizontal: 16,
    width: '100%',
  },
  primaryButtonText: {
    color: modernBankingColors.white,
    fontSize: 14.5,
    fontWeight: '700',
  },
  appFooter: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 24,
    paddingBottom: 4,
    width: '100%',
  },
  versionText: {
    color: modernBankingColors.textMuted,
    fontSize: 13,
    fontWeight: '500',
    letterSpacing: 0.3,
  },
  creditsText: {
    color: modernBankingColors.textMuted,
    fontSize: 13,
    fontWeight: '400',
    marginTop: 2,
    textAlign: 'center',
  },
  creditsBrand: {
    fontSize: 13,
    fontWeight: '700',
  },
});
