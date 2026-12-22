import { LinearGradient } from 'expo-linear-gradient';
import * as SplashScreen from 'expo-splash-screen';
import { StatusBar } from 'expo-status-bar';
import { ShieldCheck } from 'lucide-react-native';
import { useEffect, useState } from 'react';
import { Animated, Easing, StyleSheet, View } from 'react-native';
import { useReducedMotion } from 'react-native-reanimated';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { AppLogo } from '@/components/common/app-logo';
import { AppText } from '@/components/ui/app-text';
import { useAuthStore } from '@/features/auth/stores/auth.store';
import { useEkycStore } from '@/features/ekyc/stores/ekyc.store';
import { useAppTheme } from '@/theme/theme-provider';

const INTRO_MS = 1400;
const FADE_OUT_MS = 380;
const FADE_SAFETY_BUFFER_MS = 150;
const MAX_WAIT_MS = 3400;

export function StartupSplash() {
  const { theme, isDark } = useAppTheme();
  const insets = useSafeAreaInsets();
  const reducedMotion = useReducedMotion();

  const isHydrated = useAuthStore((state) => state.isHydrated);
  const isAuthenticated = useAuthStore((state) => state.isAuthenticated);
  const isEkycHydrated = useEkycStore((state) => state.isHydrated);
  const appReady = isHydrated && (!isAuthenticated || isEkycHydrated);

  const [minPlayDone, setMinPlayDone] = useState(false);
  const [timedOut, setTimedOut] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  const [anims] = useState(() => ({
    coverOpacity: new Animated.Value(1),
    coverScale: new Animated.Value(1),
    orbOpacity: new Animated.Value(0),
    orbScale: new Animated.Value(0.85),
    ring1Scale: new Animated.Value(0.75),
    ring1Opacity: new Animated.Value(0.45),
    ring2Scale: new Animated.Value(0.75),
    ring2Opacity: new Animated.Value(0.45),
    logoOpacity: new Animated.Value(0),
    logoScale: new Animated.Value(0.86),
    logoTranslateY: new Animated.Value(16),
    contentOpacity: new Animated.Value(0),
    contentTranslateY: new Animated.Value(8),
    shimmerX: new Animated.Value(-90),
    footerOpacity: new Animated.Value(0),
  }));

  useEffect(() => {
    void SplashScreen.hideAsync().catch(() => undefined);
  }, []);

  useEffect(() => {
    const fallbackTimer = setTimeout(() => setTimedOut(true), MAX_WAIT_MS);
    if (reducedMotion) {
      return () => clearTimeout(fallbackTimer);
    }

    const introTimer = setTimeout(() => setMinPlayDone(true), INTRO_MS);

    const createRingLoop = (scaleVal: Animated.Value, opacityVal: Animated.Value, delayMs: number) => {
      const pulse = Animated.loop(
        Animated.sequence([
          Animated.parallel([
            Animated.timing(scaleVal, {
              toValue: 1.45,
              duration: 1600,
              easing: Easing.out(Easing.cubic),
              useNativeDriver: true,
            }),
            Animated.timing(opacityVal, {
              toValue: 0,
              duration: 1600,
              easing: Easing.out(Easing.quad),
              useNativeDriver: true,
            }),
          ]),
          Animated.parallel([
            Animated.timing(scaleVal, {
              toValue: 0.75,
              duration: 0,
              useNativeDriver: true,
            }),
            Animated.timing(opacityVal, {
              toValue: 0.45,
              duration: 0,
              useNativeDriver: true,
            }),
          ]),
        ]),
      );
      return delayMs > 0 ? Animated.sequence([Animated.delay(delayMs), pulse]) : pulse;
    };

    const entrance = Animated.parallel([
      Animated.timing(anims.orbOpacity, {
        toValue: 1,
        duration: 620,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(anims.orbScale, {
        toValue: 1,
        duration: 800,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(anims.logoOpacity, {
        toValue: 1,
        duration: 480,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.spring(anims.logoScale, {
        toValue: 1,
        damping: 15,
        mass: 0.85,
        stiffness: 135,
        useNativeDriver: true,
      }),
      Animated.timing(anims.logoTranslateY, {
        toValue: 0,
        duration: 480,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.sequence([
        Animated.delay(180),
        Animated.parallel([
          Animated.timing(anims.contentOpacity, {
            toValue: 1,
            duration: 420,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(anims.contentTranslateY, {
            toValue: 0,
            duration: 420,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
          Animated.timing(anims.footerOpacity, {
            toValue: 1,
            duration: 460,
            easing: Easing.out(Easing.cubic),
            useNativeDriver: true,
          }),
        ]),
      ]),
    ]);

    const ring1Loop = createRingLoop(anims.ring1Scale, anims.ring1Opacity, 0);
    const ring2Loop = createRingLoop(anims.ring2Scale, anims.ring2Opacity, 780);
    const shimmerLoop = Animated.loop(
      Animated.sequence([
        Animated.timing(anims.shimmerX, {
          toValue: 160,
          duration: 1100,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(anims.shimmerX, {
          toValue: -90,
          duration: 0,
          useNativeDriver: true,
        }),
      ]),
    );

    entrance.start();
    ring1Loop.start();
    ring2Loop.start();
    shimmerLoop.start();

    return () => {
      clearTimeout(fallbackTimer);
      clearTimeout(introTimer);
      entrance.stop();
      ring1Loop.stop();
      ring2Loop.stop();
      shimmerLoop.stop();
    };
  }, [anims, reducedMotion]);

  const canDismiss = (appReady || timedOut) && (minPlayDone || reducedMotion);

  useEffect(() => {
    if (!canDismiss || dismissed || reducedMotion) return;

    let active = true;
    const finish = () => {
      if (active) setDismissed(true);
    };
    const safetyTimer = setTimeout(finish, FADE_OUT_MS + FADE_SAFETY_BUFFER_MS);
    const exitAnim = Animated.parallel([
      Animated.timing(anims.coverOpacity, {
        toValue: 0,
        duration: FADE_OUT_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
      Animated.timing(anims.coverScale, {
        toValue: 1.04,
        duration: FADE_OUT_MS,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: true,
      }),
    ]);
    exitAnim.start(finish);

    return () => {
      active = false;
      exitAnim.stop();
      clearTimeout(safetyTimer);
    };
  }, [anims.coverOpacity, anims.coverScale, canDismiss, dismissed, reducedMotion]);

  if (dismissed || (canDismiss && reducedMotion)) return null;

  const fading = canDismiss && !reducedMotion;
  const backdropColors = isDark
    ? (['#060D21', '#0B1736', '#0F172A'] as const)
    : (['#F4F8FF', '#FFFFFF', '#EEF4FF'] as const);
  const topOrbColor = isDark ? 'rgba(59, 130, 246, 0.14)' : 'rgba(0, 60, 244, 0.065)';
  const bottomOrbColor = isDark ? 'rgba(99, 102, 241, 0.12)' : 'rgba(59, 130, 246, 0.055)';
  const ringBorderColor = isDark ? 'rgba(96, 165, 250, 0.35)' : 'rgba(0, 60, 244, 0.22)';
  const shimmerTrackBg = isDark ? 'rgba(148, 163, 184, 0.18)' : 'rgba(15, 23, 42, 0.08)';
  const pillBg = isDark ? 'rgba(30, 41, 59, 0.72)' : 'rgba(255, 255, 255, 0.88)';

  return (
    <Animated.View
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents={fading ? 'none' : 'auto'}
      style={[
        styles.cover,
        {
          opacity: anims.coverOpacity,
          transform: [{ scale: anims.coverScale }],
        },
      ]}
    >
      <StatusBar style={isDark ? 'light' : 'dark'} />

      <LinearGradient
        colors={backdropColors}
        end={{ x: 1, y: 1 }}
        start={{ x: 0, y: 0 }}
        style={StyleSheet.absoluteFill}
      />

      <Animated.View
        style={[
          styles.orbTopRight,
          {
            backgroundColor: topOrbColor,
            opacity: reducedMotion ? 1 : anims.orbOpacity,
            transform: [{ scale: reducedMotion ? 1 : anims.orbScale }],
          },
        ]}
      />
      <Animated.View
        style={[
          styles.orbBottomLeft,
          {
            backgroundColor: bottomOrbColor,
            opacity: reducedMotion ? 1 : anims.orbOpacity,
            transform: [{ scale: reducedMotion ? 1 : anims.orbScale }],
          },
        ]}
      />

      <View style={styles.centerContent}>
        <View style={styles.logoStage}>
          <Animated.View
            style={[
              styles.haloRing,
              {
                borderColor: ringBorderColor,
                opacity: reducedMotion ? 0.16 : anims.ring1Opacity,
                transform: [{ scale: reducedMotion ? 1 : anims.ring1Scale }],
              },
            ]}
          />
          <Animated.View
            style={[
              styles.haloRing,
              {
                borderColor: ringBorderColor,
                opacity: reducedMotion ? 0 : anims.ring2Opacity,
                transform: [{ scale: reducedMotion ? 1 : anims.ring2Scale }],
              },
            ]}
          />

          <Animated.View
            style={[
              styles.brandBlock,
              {
                opacity: reducedMotion ? 1 : anims.logoOpacity,
                transform: [
                  { scale: reducedMotion ? 1 : anims.logoScale },
                  { translateY: reducedMotion ? 0 : anims.logoTranslateY },
                ],
              },
            ]}
          >
            <AppLogo width={214} />
          </Animated.View>
        </View>

        <Animated.View
          style={[
            styles.subContent,
            {
              opacity: reducedMotion ? 1 : anims.contentOpacity,
              transform: [{ translateY: reducedMotion ? 0 : anims.contentTranslateY }],
            },
          ]}
        >
          <AppText style={[styles.tagline, { color: theme.mutedForeground }]}>
            Kết nối tài chính thông minh &amp; minh bạch
          </AppText>

          <View style={[styles.shimmerTrack, { backgroundColor: shimmerTrackBg }]}>
            {reducedMotion ? (
              <View style={[styles.shimmerStatic, { backgroundColor: theme.primary }]} />
            ) : (
              <Animated.View
                style={[
                  styles.shimmerThumb,
                  { transform: [{ translateX: anims.shimmerX }] },
                ]}
              >
                <LinearGradient
                  colors={['transparent', theme.primary, '#60A5FA', 'transparent']}
                  end={{ x: 1, y: 0.5 }}
                  start={{ x: 0, y: 0.5 }}
                  style={StyleSheet.absoluteFill}
                />
              </Animated.View>
            )}
          </View>
        </Animated.View>
      </View>

      <Animated.View
        style={[
          styles.footer,
          {
            opacity: reducedMotion ? 1 : anims.footerOpacity,
            paddingBottom: Math.max(insets.bottom, 20) + 12,
          },
        ]}
      >
        <View style={[styles.securityPill, { backgroundColor: pillBg, borderColor: theme.border }]}>
          <ShieldCheck color={theme.primary} size={13} strokeWidth={2.2} />
          <AppText style={[styles.securityText, { color: theme.foreground }]}>
            Bảo mật eKYC · Ký số SmartCA
          </AppText>
        </View>

        <AppText style={[styles.footerText, { color: theme.mutedForeground }]}>
          PERA · P2P Lending
        </AppText>
      </Animated.View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  cover: {
    ...StyleSheet.absoluteFill,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    zIndex: 9999,
  },
  orbTopRight: {
    borderRadius: 160,
    height: 320,
    position: 'absolute',
    right: -95,
    top: -90,
    width: 320,
  },
  orbBottomLeft: {
    borderRadius: 150,
    bottom: -95,
    height: 300,
    left: -100,
    position: 'absolute',
    width: 300,
  },
  centerContent: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 28,
  },
  logoStage: {
    alignItems: 'center',
    height: 160,
    justifyContent: 'center',
    position: 'relative',
    width: 240,
  },
  haloRing: {
    borderRadius: 88,
    borderWidth: 1.5,
    height: 176,
    position: 'absolute',
    width: 176,
  },
  brandBlock: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  subContent: {
    alignItems: 'center',
    marginTop: 6,
  },
  tagline: {
    fontSize: 13.5,
    fontWeight: '500',
    textAlign: 'center',
  },
  shimmerTrack: {
    borderRadius: 999,
    height: 3.5,
    marginTop: 18,
    overflow: 'hidden',
    width: 156,
  },
  shimmerThumb: {
    borderRadius: 999,
    height: '100%',
    width: 90,
  },
  shimmerStatic: {
    borderRadius: 999,
    height: '100%',
    opacity: 0.7,
    width: '60%',
  },
  footer: {
    alignItems: 'center',
    bottom: 0,
    gap: 8,
    left: 0,
    position: 'absolute',
    right: 0,
  },
  securityPill: {
    alignItems: 'center',
    borderRadius: 999,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 6,
    paddingHorizontal: 12,
    paddingVertical: 5,
  },
  securityText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  footerText: {
    fontSize: 11.5,
    fontWeight: '500',
    letterSpacing: 0.4,
  },
});
