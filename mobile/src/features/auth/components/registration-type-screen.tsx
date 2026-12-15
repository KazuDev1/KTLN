import { useRouter } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import { ArrowLeft, ChevronRight, HandCoins, TrendingUp } from 'lucide-react-native';
import { Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AnimatedPressable } from '@/components/ui/animated-pressable';
import { AppText } from '@/components/ui/app-text';
import { useResponsive } from '@/hooks/use-responsive';
import { useAppTheme } from '@/theme/theme-provider';
import { modernBankingColors } from '@/theme/tokens';

export function RegistrationTypeScreen() {
  const router = useRouter();
  const insets = useSafeAreaInsets();
  const { theme, isDark } = useAppTheme();
  const { formMaxWidth, horizontalPadding, isTablet } = useResponsive();

  function handleBack() {
    if (router.canGoBack()) {
      router.back();
    } else {
      router.replace('/welcome');
    }
  }

  return (
    <View style={[styles.container, { backgroundColor: theme.surface }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <ScrollView
        bounces={false}
        contentContainerStyle={[
          styles.scrollContent,
          {
            justifyContent: isTablet ? 'center' : 'flex-start',
            paddingHorizontal: Math.max(horizontalPadding + 8, insets.left + 12, insets.right + 12),
            paddingTop: Math.max(insets.top, 12) + 8,
            paddingBottom: Math.max(insets.bottom, 16) + 16,
          },
        ]}
        showsVerticalScrollIndicator={false}
      >
        <View style={[styles.content, { maxWidth: formMaxWidth }]}>
          <View style={styles.headerRow}>
            <Pressable
              accessibilityLabel="Quay lại"
              accessibilityRole="button"
              hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
              onPress={handleBack}
              style={({ pressed }) => [styles.backButton, { opacity: pressed ? 0.65 : 1 }]}
            >
              <ArrowLeft color={theme.foreground} size={22} strokeWidth={2} />
            </Pressable>
            <AppText style={[styles.title, { color: theme.foreground }]}>
              Tạo tài khoản
            </AppText>
          </View>

          <AppText style={[styles.subtitle, { color: theme.mutedForeground }]}>
            Chọn vai trò tham gia phù hợp với nhu cầu của bạn
          </AppText>

          <View style={styles.optionsList}>
            <AnimatedPressable
              accessibilityRole="button"
              onPress={() => router.push('/register/borrower')}
              scaleTo={0.98}
            >
              <View
                style={[
                  styles.roleCard,
                  { backgroundColor: theme.input, borderColor: theme.border },
                ]}
              >
                <View
                  style={[
                    styles.iconContainer,
                    { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.16)' : modernBankingColors.warningBackground },
                  ]}
                >
                  <HandCoins color={theme.warning} size={22} strokeWidth={2.2} />
                </View>

                <View style={styles.headerInfo}>
                  <View style={styles.roleTitleRow}>
                    <AppText style={[styles.roleTitle, { color: theme.foreground }]}>
                      Tôi muốn vay
                    </AppText>
                    <View
                      style={[
                        styles.roleBadge,
                        { backgroundColor: isDark ? 'rgba(245, 158, 11, 0.16)' : modernBankingColors.warningBackground },
                      ]}
                    >
                      <AppText style={[styles.roleBadgeText, { color: theme.warning }]}>
                        Người vay
                      </AppText>
                    </View>
                  </View>
                  <AppText style={[styles.roleSubtitle, { color: theme.mutedForeground }]}>
                    Hạn mức tới 500tr · Duyệt online nhanh
                  </AppText>
                </View>

                <ChevronRight color={theme.mutedForeground} size={18} strokeWidth={2.2} />
              </View>
            </AnimatedPressable>

            <AnimatedPressable
              accessibilityRole="button"
              onPress={() => router.push('/register/investor')}
              scaleTo={0.98}
            >
              <View
                style={[
                  styles.roleCard,
                  { backgroundColor: theme.input, borderColor: theme.border },
                ]}
              >
                <View
                  style={[
                    styles.iconContainer,
                    { backgroundColor: isDark ? 'rgba(34, 197, 94, 0.16)' : modernBankingColors.successBackground },
                  ]}
                >
                  <TrendingUp color={theme.success} size={22} strokeWidth={2.2} />
                </View>

                <View style={styles.headerInfo}>
                  <View style={styles.roleTitleRow}>
                    <AppText style={[styles.roleTitle, { color: theme.foreground }]}>
                      Tôi muốn đầu tư
                    </AppText>
                    <View
                      style={[
                        styles.roleBadge,
                        { backgroundColor: isDark ? 'rgba(34, 197, 94, 0.16)' : modernBankingColors.successBackground },
                      ]}
                    >
                      <AppText style={[styles.roleBadgeText, { color: theme.success }]}>
                        Nhà đầu tư
                      </AppText>
                    </View>
                  </View>
                  <AppText style={[styles.roleSubtitle, { color: theme.mutedForeground }]}>
                    Lợi nhuận 14 - 22%/năm · Minh bạch
                  </AppText>
                </View>

                <ChevronRight color={theme.mutedForeground} size={18} strokeWidth={2.2} />
              </View>
            </AnimatedPressable>
          </View>

          <View style={styles.loginRow}>
            <AppText style={[styles.loginPrompt, { color: theme.mutedForeground }]}>
              Đã có tài khoản?{' '}
            </AppText>
            <Pressable
              accessibilityRole="link"
              hitSlop={8}
              onPress={() => router.replace('/login')}
              style={styles.linkButton}
            >
              <AppText style={[styles.loginLink, { color: theme.primary }]}>
                Đăng nhập
              </AppText>
            </Pressable>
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
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
  },
  content: {
    alignSelf: 'center',
    maxWidth: 460,
    width: '100%',
  },
  headerRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    marginBottom: 6,
  },
  backButton: {
    alignItems: 'center',
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    marginLeft: -8,
    width: 36,
  },
  title: {
    flex: 1,
    flexShrink: 1,
    fontSize: 21,
    fontWeight: '700',
    lineHeight: 28,
  },
  subtitle: {
    fontSize: 13.5,
    lineHeight: 20,
    marginBottom: 24,
  },
  optionsList: {
    gap: 12,
  },
  roleCard: {
    alignItems: 'center',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    gap: 12,
    paddingHorizontal: 14,
    paddingVertical: 15,
  },
  iconContainer: {
    alignItems: 'center',
    borderRadius: 10,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  headerInfo: {
    flex: 1,
    gap: 3,
    minWidth: 0,
  },
  roleTitleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 7,
  },
  roleTitle: {
    fontSize: 15.5,
    fontWeight: '700',
    lineHeight: 22,
  },
  roleBadge: {
    borderRadius: 999,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  roleBadgeText: {
    fontSize: 12,
    fontWeight: '700',
    lineHeight: 16,
  },
  roleSubtitle: {
    fontSize: 13,
    lineHeight: 19,
  },
  loginRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'center',
    marginTop: 22,
  },
  loginPrompt: {
    fontSize: 13.5,
    lineHeight: 20,
  },
  linkButton: {
    justifyContent: 'center',
    minHeight: 36,
  },
  loginLink: {
    fontSize: 13.5,
    fontWeight: '700',
    lineHeight: 20,
  },
});
