import { modernBankingColors } from '@/theme/tokens';
import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import {
  ArrowLeft,
  ChevronRight,
  HandCoins,
  TrendingUp,
} from 'lucide-react-native';
import {
  ImageBackground,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/hooks/use-theme';

export function RegistrationTypeScreen() {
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

          <Pressable
            accessibilityLabel="Quay lại đăng nhập"
            accessibilityRole="button"
            onPress={() => router.replace('/login')}
            style={[styles.backButton, { backgroundColor: modernBankingColors.primaryLight, top: insets.top + 10 }]}
          >
            <ArrowLeft color={modernBankingColors.primary} size={19} strokeWidth={2.5} />
          </Pressable>

          <View style={[styles.logoSafeArea, { height: cardTopOffset, paddingTop: insets.top + 12 }]}>
            <View style={styles.logoWrapper}>
              <View style={styles.brandTitleRow}>
                <AppText style={[styles.logoLend, { color: theme.primary }]}>PERA</AppText>
                <AppText style={styles.logoMate}>Mate</AppText>
              </View>
              <View style={styles.dotsRow}>
                {[...Array(6)].map((_, i) => (
                  <View key={i} style={[styles.amberDot, { backgroundColor: theme.primary }]} />
                ))}
              </View>
              <AppText style={styles.sloganText}>NGƯỜI BẠN ĐỒNG HÀNH TÀI CHÍNH TIN CẬY</AppText>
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
            <View style={styles.header}>
              <AppText style={styles.title}>Chọn vai trò đăng ký</AppText>
              <AppText style={styles.subtitle}>
                Chọn mục tiêu tham gia phù hợp với bạn
              </AppText>
            </View>

            <View style={styles.optionsList}>
              <AnimatedPressable
                accessibilityRole="button"
                onPress={() => router.push('/register/borrower')}
                scaleTo={0.98}
                style={styles.cardPressable}
              >
                <View style={[styles.roleCard, styles.borrowerCard]}>
                  <View style={[styles.iconContainer, { backgroundColor: modernBankingColors.warningBackground }]}>
                    <HandCoins color={modernBankingColors.warning} size={22} strokeWidth={2.2} />
                  </View>

                  <View style={styles.headerInfo}>
                    <View style={styles.roleTitleRow}>
                      <AppText style={styles.roleTitle}>Tôi muốn vay</AppText>
                      <View style={[styles.roleBadge, { backgroundColor: modernBankingColors.warningBackground }]}>
                        <AppText style={[styles.roleBadgeText, { color: modernBankingColors.warning }]}>
                          Người vay
                        </AppText>
                      </View>
                    </View>
                    <AppText style={styles.roleSubtitle}>
                      Hạn mức tới 500tr • Duyệt online nhanh
                    </AppText>
                  </View>

                  <ChevronRight color={modernBankingColors.textMuted} size={18} strokeWidth={2.2} />
                </View>
              </AnimatedPressable>

              <AnimatedPressable
                accessibilityRole="button"
                onPress={() => router.push('/register/investor')}
                scaleTo={0.98}
                style={styles.cardPressable}
              >
                <View style={[styles.roleCard, styles.investorCard]}>
                  <View style={[styles.iconContainer, { backgroundColor: modernBankingColors.successBackground }]}>
                    <TrendingUp color={modernBankingColors.success} size={22} strokeWidth={2.2} />
                  </View>

                  <View style={styles.headerInfo}>
                    <View style={styles.roleTitleRow}>
                      <AppText style={styles.roleTitle}>Tôi muốn đầu tư</AppText>
                      <View style={[styles.roleBadge, { backgroundColor: modernBankingColors.successBackground }]}>
                        <AppText style={[styles.roleBadgeText, { color: modernBankingColors.success }]}>
                          Nhà đầu tư
                        </AppText>
                      </View>
                    </View>
                    <AppText style={styles.roleSubtitle}>
                      Lợi nhuận 14 - 22%/năm • An toàn
                    </AppText>
                  </View>

                  <ChevronRight color={modernBankingColors.textMuted} size={18} strokeWidth={2.2} />
                </View>
              </AnimatedPressable>
            </View>

            <View style={styles.loginRow}>
              <AppText style={styles.loginPrompt}>Đã có tài khoản? </AppText>
              <Pressable
                accessibilityRole="link"
                onPress={() => router.replace('/login')}
                style={styles.linkButton}
              >
                <AppText style={[styles.loginLink, { color: theme.primaryDark }]}>
                  Đăng nhập
                </AppText>
              </Pressable>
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
  backButton: {
    alignItems: 'center',
    backgroundColor: 'rgba(255, 255, 255, 0.18)',
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    left: 16,
    position: 'absolute',
    width: 36,
    zIndex: 20,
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
  brandTitleRow: {
    alignItems: 'baseline',
    flexDirection: 'row',
  },
  logoLend: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  logoMate: {
    color: modernBankingColors.textPrimary,
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  dotsRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
    marginVertical: 3,
  },
  amberDot: {
    borderRadius: 2,
    height: 3,
    width: 3,
  },
  sloganText: {
    color: modernBankingColors.textSecondary,
    fontSize: 13,
    fontWeight: '600',
    letterSpacing: 1.1,
    marginTop: 3,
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
    paddingTop: 18,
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
  header: {
    marginBottom: 14,
  },
  title: {
    color: modernBankingColors.textPrimary,
    fontSize: 21,
    fontWeight: '700',
    lineHeight: 25,
  },
  subtitle: {
    color: modernBankingColors.textSecondary,
    fontSize: 14,
    lineHeight: 19,
    marginTop: 3,
  },
  optionsList: {
    gap: 12,
    width: '100%',
  },
  cardPressable: {
    width: '100%',
  },
  roleCard: {
    alignItems: 'center',
    backgroundColor: modernBankingColors.surface,
    borderRadius: 14,
    borderWidth: 1.2,
    flexDirection: 'row',
    gap: 12,
    minHeight: 70,
    paddingHorizontal: 14,
    paddingVertical: 12,
    width: '100%',
    ...(Platform.OS === 'ios'
      ? {
          shadowColor: modernBankingColors.textPrimary,
          shadowOffset: { height: 1, width: 0 },
          shadowOpacity: 0.05,
          shadowRadius: 6,
        }
      : {
          elevation: 1.5,
        }),
  },
  borrowerCard: {
    borderColor: modernBankingColors.border,
  },
  investorCard: {
    borderColor: modernBankingColors.border,
  },
  iconContainer: {
    alignItems: 'center',
    borderRadius: 10,
    height: 42,
    justifyContent: 'center',
    width: 42,
  },
  headerInfo: {
    flex: 1,
    gap: 2,
  },
  roleTitleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 7,
  },
  roleTitle: {
    color: modernBankingColors.textPrimary,
    fontSize: 15,
    fontWeight: '700',
  },
  roleBadge: {
    borderRadius: 999,
    paddingHorizontal: 7,
    paddingVertical: 1.5,
  },
  roleBadgeText: {
    fontSize: 13,
    fontWeight: '700',
  },
  roleSubtitle: {
    color: modernBankingColors.textSecondary,
    fontSize: 14,
    lineHeight: 19,
  },
  loginRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 16,
    minHeight: 32,
  },
  loginPrompt: {
    color: modernBankingColors.textSecondary,
    fontSize: 14,
  },
  linkButton: {
    justifyContent: 'center',
  },
  loginLink: {
    fontSize: 14,
    fontWeight: '700',
  },
  appFooter: {
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 20,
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
