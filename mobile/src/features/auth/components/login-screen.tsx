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
import { useTheme } from '@/hooks/use-theme';
import { LoginForm } from '@/features/auth/components/login-form';

export function LoginScreen() {
  const insets = useSafeAreaInsets();
  const theme = useTheme();
  const cardTopOffset = Math.max(190, insets.top + 163);
  const headerHeight = cardTopOffset + 80;

  return (
    <View style={[styles.container, { backgroundColor: theme.background }]}>
      <StatusBar style="light" />

      <View style={[styles.headerContainer, { height: headerHeight }]}>
        <ImageBackground
          resizeMode="cover"
          source={require('@/assets/images/auth-bg.jpg')}
          style={StyleSheet.absoluteFill}
        >
          <LinearGradient
            colors={['rgba(15, 23, 42, 0.35)', 'rgba(15, 23, 42, 0.65)']}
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

      <KeyboardAvoidingView
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
        style={styles.flex}
      >
        <ScrollView
          bounces={false}
          contentContainerStyle={[styles.scrollContent, { paddingTop: cardTopOffset }]}
          keyboardDismissMode="on-drag"
          keyboardShouldPersistTaps="handled"
          showsVerticalScrollIndicator={false}
        >
          <View
            style={[
              styles.sheetCard,
              {
                backgroundColor: theme.surface,
                paddingBottom: Math.max(insets.bottom, 16) + 16,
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
    backgroundColor: 'rgba(217, 119, 6, 0.14)',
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
    textShadowColor: 'rgba(217, 119, 6, 0.65)',
    textShadowOffset: { width: 0, height: 2 },
    textShadowRadius: 12,
  },
  logoMate: {
    color: '#FFFFFF',
    fontSize: 32,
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
          shadowColor: '#D97706',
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
    backgroundColor: 'rgba(255, 255, 255, 0.28)',
    height: 0.75,
    width: 14,
  },
  sloganText: {
    color: '#FFFFFF',
    fontSize: 8.5,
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
    paddingHorizontal: 20,
    paddingTop: 20,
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
});
