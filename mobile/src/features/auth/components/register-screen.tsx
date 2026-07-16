import { StyleSheet, View } from 'react-native';

import { AppLogo } from '@/components/common/app-logo';
import { KeyboardAvoidingContainer } from '@/components/layouts/keyboard-avoiding-container';
import { ScreenContainer } from '@/components/layouts/screen-container';
import { RegisterForm } from '@/features/auth/components/register-form';
import { useTheme } from '@/hooks/use-theme';
import { maxFormWidth, spacing } from '@/theme/tokens';

export function RegisterScreen() {
  const theme = useTheme();

  return (
    <ScreenContainer>
      <View style={[styles.background, { backgroundColor: theme.background }]}>
        <View style={[styles.glow, { backgroundColor: theme.primary }]} />
        <KeyboardAvoidingContainer contentContainerStyle={styles.scrollContent}>
          <View style={styles.page}>
            <View style={styles.header}>
              <AppLogo />
            </View>

            <View style={styles.formWrap}>
            <RegisterForm />
            </View>
          </View>
        </KeyboardAvoidingContainer>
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
    flexGrow: 1,
    justifyContent: 'center',
    paddingHorizontal: spacing.lg,
    paddingVertical: spacing.xl,
  },
  scrollContent: {
    flexGrow: 1,
  },
  header: {
    marginBottom: spacing.xl,
  },
  formWrap: {
    alignSelf: 'center',
    maxWidth: maxFormWidth,
    width: '100%',
  },
});
