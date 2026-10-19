import { StatusBar } from 'expo-status-bar';
import { LinearGradient } from 'expo-linear-gradient';
import {
  ImageBackground,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StyleSheet,
  View,
} from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppText } from '@/components/ui/app-text';
import { useAppTheme } from '@/theme/theme-provider';
import { LoginForm } from '@/features/auth/components/login-form';

export function LoginScreen() {
  const insets = useSafeAreaInsets();
  const { theme, isDark } = useAppTheme();
  const cardTopOffset = Math.max(190, insets.top + 160);
  const headerHeight = cardTopOffset + 90;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />

      {/* Header ảnh nền – pointerEvents="none" để scroll không bị chặn */}
      <View pointerEvents="none" style={[styles.headerContainer, { height: headerHeight }]}>
        <ImageBackground
          resizeMode="cover"
          source={require('@/assets/backgrounds/auth-bg.jpg')}
          style={StyleSheet.absoluteFill}
        >
          <LinearGradient
            colors={
              isDark
                ? ['rgba(11, 15, 25, 0.42)', 'rgba(11, 15, 25, 0.72)', '#0F172A']
                : ['rgba(15, 23, 42, 0.35)', 'rgba(15, 23, 42, 0.70)', theme.surface]
            }
            locations={[0, 0.55, 1]}
            style={StyleSheet.absoluteFill}
          />
          <View style={[styles.logoSafeArea, { height: cardTopOffset, paddingTop: insets.top + 12 }]}>
            <View style={styles.logoWrapper}>
              <View style={styles.ambientGlow} />
              <View style={styles.brandTitleRow}>
                <AppText style={[styles.logoLend, { color: theme.primary }]}>LEND</AppText>
                <AppText style={styles.logoMate}>Mate</AppText>
                <View style={[styles.brandAccentDot, { backgroundColor: theme.primary }]} />
              </View>
              <View style={styles.sloganRow}>
                <View style={[styles.sloganLine, { backgroundColor: `${theme.primary}66` }]} />
                <AppText style={styles.sloganText}>NGƯỜI BẠN ĐỒNG HÀNH TÀI CHÍNH TIN CẬY</AppText>
                <View style={[styles.sloganLine, { backgroundColor: `${theme.primary}66` }]} />
              </View>
            </View>
          </View>
        </ImageBackground>
      </View>

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        enabled={Platform.OS === 'ios'}
        style={styles.flex}
      >
        <ScrollView
          bounces={false}
          contentContainerStyle={[styles.scrollContent, { paddingTop: cardTopOffset }]}
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              styles.sheetCard,
              {
                backgroundColor: isDark ? '#0F172A' : theme.surface,
                borderColor: isDark ? 'rgba(255, 255, 255, 0.08)' : 'rgba(0, 0, 0, 0.05)',
                paddingBottom: Math.max(insets.bottom, 16) + 24,
              },
            ]}
          >
            <LoginForm />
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
  headerContainer: {
    backgroundColor: '#0F172A',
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
    backgroundColor: 'rgba(245, 190, 96, 0.2)',
    borderRadius: 40,
    height: 60,
    position: 'absolute',
    top: 2,
    width: 220,
  },
  brandTitleRow: {
    alignItems: 'baseline',
    flexDirection: 'row',
  },
  logoLend: {
    fontSize: 34,
    fontWeight: '900',
    letterSpacing: 0.8,
    textShadowColor: 'rgba(217, 119, 6, 0.65)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 14,
  },
  logoMate: {
    color: '#FFFFFF',
    fontSize: 34,
    fontWeight: '700',
    letterSpacing: -0.2,
    textShadowColor: 'rgba(0, 0, 0, 0.55)',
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
          shadowColor: '#D97706',
          shadowOffset: { height: 1, width: 0 },
          shadowOpacity: 0.9,
          shadowRadius: 4,
        }
      : {
          elevation: 4,
        }),
  },
  sloganRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    marginTop: 6,
  },
  sloganLine: {
    height: 1,
    width: 18,
  },
  sloganText: {
    color: '#F1F5F9',
    fontSize: 9.5,
    fontWeight: '600',
    letterSpacing: 1.2,
    opacity: 0.95,
    textAlign: 'center',
  },
  scrollContent: {
    flexGrow: 1,
  },
  sheetCard: {
    borderLeftWidth: 1,
    borderRightWidth: 1,
    borderTopLeftRadius: 28,
    borderTopRightRadius: 28,
    borderTopWidth: 1,
    minHeight: '100%',
    overflow: 'hidden',
    paddingHorizontal: 22,
    paddingTop: 24,
    width: '100%',
    ...(Platform.OS === 'ios'
      ? {
          shadowColor: '#000000',
          shadowOffset: { height: -4, width: 0 },
          shadowOpacity: 0.25,
          shadowRadius: 12,
        }
      : {
          elevation: 8,
        }),
  },
});
