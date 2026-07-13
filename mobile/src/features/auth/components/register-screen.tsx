import { ArrowLeft } from 'lucide-react-native';
import { useRouter } from 'expo-router';
import { Pressable, StyleSheet, View } from 'react-native';

import { AppLogo } from '@/components/common/app-logo';
import { ScreenContainer } from '@/components/layouts/screen-container';
import { AppText } from '@/components/ui/app-text';
import { RegisterForm } from '@/features/auth/components/register-form';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';
import { maxFormWidth, radii, spacing } from '@/theme/tokens';

export function RegisterScreen() {
  const router = useRouter();
  const theme = useTheme();
  const { t } = useI18n();

  return (
    <ScreenContainer>
      <View style={[styles.background, { backgroundColor: theme.background }]}>
        <View style={[styles.glow, { backgroundColor: theme.primary }]} />
        <View style={styles.page}>
          <View style={styles.topBar}>
            <Pressable
              accessibilityLabel={t('auth.register.back')}
              accessibilityRole="button"
              hitSlop={10}
              onPress={() => router.replace('/login')}
              style={({ pressed }) => [
                styles.backButton,
                { backgroundColor: theme.input, borderColor: theme.border, opacity: pressed ? 0.72 : 1 },
              ]}>
              <ArrowLeft color={theme.foreground} size={20} />
            </Pressable>
            <AppLogo />
          </View>

          <View style={styles.formWrap}>
            <View style={styles.titleGroup}>
              <AppText variant="display">{t('auth.register.title')}</AppText>
              <AppText variant="body" color="mutedForeground">
                {t('auth.register.subtitle')}
              </AppText>
            </View>
            <RegisterForm />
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
  topBar: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.md,
    marginBottom: spacing.lg,
  },
  backButton: {
    alignItems: 'center',
    borderRadius: radii.md,
    borderWidth: 1,
    height: 44,
    justifyContent: 'center',
    width: 44,
  },
  formWrap: {
    alignSelf: 'center',
    gap: spacing.lg,
    maxWidth: maxFormWidth,
    width: '100%',
  },
  titleGroup: {
    gap: spacing.xs,
  },
});
