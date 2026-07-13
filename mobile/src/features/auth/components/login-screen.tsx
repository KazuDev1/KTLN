import { CircleDollarSign, CreditCard, TrendingUp } from 'lucide-react-native';
import { StyleSheet, View, useWindowDimensions } from 'react-native';

import { AppLogo } from '@/components/common/app-logo';
import { ScreenContainer } from '@/components/layouts/screen-container';
import { AppText } from '@/components/ui/app-text';
import { LoginForm } from '@/features/auth/components/login-form';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';
import { maxFormWidth, radii, spacing } from '@/theme/tokens';

export function LoginScreen() {
  const theme = useTheme();
  const { t } = useI18n();
  const { width } = useWindowDimensions();
  const isCompact = width < 370;

  return (
    <ScreenContainer>
      <View style={[styles.background, { backgroundColor: theme.background }]}>
        <View style={[styles.glow, { backgroundColor: theme.primary }]} />
        <View style={styles.page}>
          <View style={styles.header}>
            <AppLogo />
          </View>

          {!isCompact ? (
            <View style={[styles.fintechCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <View style={styles.fintechIconRow}>
                <View style={[styles.fintechIcon, { backgroundColor: theme.input }]}>
                  <CreditCard color={theme.primary} size={20} />
                </View>
                <View style={[styles.fintechIcon, { backgroundColor: theme.input }]}>
                  <TrendingUp color={theme.success} size={20} />
                </View>
                <View style={[styles.fintechIcon, { backgroundColor: theme.input }]}>
                  <CircleDollarSign color={theme.primary} size={20} />
                </View>
              </View>
              <View style={styles.signalLines}>
                <View style={[styles.signalLine, { backgroundColor: theme.primary, width: '72%' }]} />
                <View style={[styles.signalLine, { backgroundColor: theme.border, width: '54%' }]} />
                <View style={[styles.signalLine, { backgroundColor: theme.success, width: '38%' }]} />
              </View>
              <AppText variant="caption" color="mutedForeground">
                {t('auth.login.securityNote')}
              </AppText>
            </View>
          ) : null}

          <View style={styles.formWrap}>
            <LoginForm />
          </View>
        </View>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  background: {
    flex: 1,
  },
  glow: {
    borderRadius: 220,
    height: 240,
    opacity: 0.11,
    position: 'absolute',
    right: -80,
    top: -90,
    width: 240,
  },
  page: {
    flex: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
  },
  header: {
    marginBottom: spacing.xl,
  },
  fintechCard: {
    borderRadius: radii.xl,
    borderWidth: 1,
    gap: spacing.md,
    marginBottom: spacing.lg,
    padding: spacing.lg,
  },
  fintechIconRow: {
    flexDirection: 'row',
    gap: spacing.sm,
  },
  fintechIcon: {
    alignItems: 'center',
    borderRadius: radii.md,
    height: 46,
    justifyContent: 'center',
    width: 46,
  },
  signalLines: {
    gap: spacing.xs,
  },
  signalLine: {
    borderRadius: 999,
    height: 8,
  },
  formWrap: {
    alignSelf: 'center',
    maxWidth: maxFormWidth,
    width: '100%',
  },
});
