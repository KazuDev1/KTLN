import { StatusBar } from 'expo-status-bar';
import {
  Image,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { useAppTheme } from '@/theme/theme-provider';
import { LoginForm } from '@/features/auth/components/login-form';

export function LoginScreen() {
  const insets = useSafeAreaInsets();
  const { theme, isDark } = useAppTheme();

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        enabled={Platform.OS === 'ios'}
        style={styles.flex}
      >
        <ScrollView
          bounces={false}
          contentContainerStyle={[
            styles.scrollContent,
            { paddingTop: Math.max(insets.top, 12) + 12, paddingBottom: Math.max(insets.bottom, 12) },
          ]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View style={styles.content}>
            <View style={styles.brand}>
              <Image
                accessibilityLabel="PERA P2P Lending"
                source={require('../../../../assets/branding/pera-login-logo.png')}
                resizeMode="contain"
                style={styles.brandLogo}
              />
            </View>
            <View style={[styles.sheetCard, { backgroundColor: theme.surface, borderColor: theme.border }]}>
              <LoginForm />
            </View>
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
    paddingHorizontal: 12,
  },
  content: { alignSelf: 'center', gap: 12, maxWidth: 430, width: '100%' },
  brand: { alignItems: 'center', gap: 4, marginBottom: 4 },
  brandLogo: { width: '100%', maxWidth: 300, height: 112 },
  sheetCard: {
    borderRadius: 12,
    borderWidth: 1,
    padding: 12,
    width: '100%',
  },
});
