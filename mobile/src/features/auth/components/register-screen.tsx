import { StatusBar } from 'expo-status-bar';
import { KeyboardAvoidingView, Platform, ScrollView, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RegisterForm } from '@/features/auth/components/register-form';
import type { RegistrationRole } from '@/features/auth/types/auth.types';
import { useResponsive } from '@/hooks/use-responsive';
import { getSafeKeyboardBehavior } from '@/theme/responsive';
import { useAppTheme } from '@/theme/theme-provider';

export function RegisterScreen({ role }: { role: RegistrationRole }) {
  const insets = useSafeAreaInsets();
  const { theme, isDark } = useAppTheme();
  const { formMaxWidth, horizontalPadding, isTablet } = useResponsive();

  return (
    <View style={[styles.container, { backgroundColor: theme.surface }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <KeyboardAvoidingView
        behavior={getSafeKeyboardBehavior(Platform.OS)}
        style={styles.flex}
      >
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
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={[styles.content, { maxWidth: formMaxWidth }]}>
            <RegisterForm role={role} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  flex: {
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
});
