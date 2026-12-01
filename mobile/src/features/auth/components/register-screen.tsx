import { StatusBar } from 'expo-status-bar';
import {
  KeyboardAvoidingView,
  Platform,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { RegisterForm } from '@/features/auth/components/register-form';
import type { RegistrationRole } from '@/features/auth/types/auth.types';
import { useAppTheme } from '@/theme/theme-provider';

export function RegisterScreen({ role }: { role: RegistrationRole }) {
  const insets = useSafeAreaInsets();
  const { theme, isDark } = useAppTheme();

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <View
          style={[
            styles.contentWrapper,
            {
              paddingTop: insets.top + 12,
              paddingBottom: Math.max(insets.bottom, 16) + 12,
            },
          ]}
        >
          <RegisterForm role={role} />
        </View>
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
  contentWrapper: {
    flex: 1,
    paddingHorizontal: 12,
    width: '100%',
  },
});
