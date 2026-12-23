import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  Animated,
  Easing,
  Pressable,
  StyleSheet,
  TouchableOpacity,
  View,
  type LayoutChangeEvent,
  type ViewStyle,
} from 'react-native';
import { ChevronRight, Eye, EyeOff } from 'lucide-react-native';
import Svg, {
  Circle,
  ClipPath,
  Defs,
  G,
  LinearGradient as SvgLinearGradient,
  Rect,
  Stop,
} from 'react-native-svg';

import { AppLogo } from '@/components/common/app-logo';
import { AppText } from '@/components/ui/app-text';
import { useI18n } from '@/i18n/i18n-provider';
import { useAppTheme } from '@/theme/theme-provider';

const LIGHT_HERO_GRADIENT = ['#447BE8', '#2C61CF', '#1F49A3'] as const;
const DARK_HERO_GRADIENT = ['#2B4F99', '#1E3A75', '#142752'] as const;
const BACK_HERO_GRADIENT_LIGHT = ['#213B73', '#162A56', '#0E1C3B'] as const;
const BACK_HERO_GRADIENT_DARK = ['#182C59', '#102042', '#0A152E'] as const;
const HERO_SURFACE_COLOR = {
  frontLight: '#2C61CF',
  frontDark: '#1E3A75',
  backLight: '#162A56',
  backDark: '#102042',
} as const;
const FRONT_DARK_BORDER = 'rgba(147, 197, 253, 0.22)';
const EYE_HIT_SLOP = { top: 10, bottom: 10, left: 10, right: 10 };

interface DecorCircleSpec {
  key: string;
  cx: string;
  cy: string;
  r: number;
  fill: string;
  opacity: number;
}

const FRONT_DECOR_CIRCLES: readonly DecorCircleSpec[] = [
  { key: 'primary', cx: '92%', cy: '14%', r: 74, fill: '#FFFFFF', opacity: 0.07 },
  { key: 'secondary', cx: '8%', cy: '94%', r: 62, fill: '#FFFFFF', opacity: 0.04 },
];

const BACK_DECOR_CIRCLES: readonly DecorCircleSpec[] = [
  { key: 'gold', cx: '10%', cy: '14%', r: 76, fill: '#D4A437', opacity: 0.09 },
  { key: 'soft', cx: '92%', cy: '94%', r: 68, fill: '#FFFFFF', opacity: 0.04 },
];

export interface HomeAssetHeroMetric {
  key: string;
  label: string;
  value: string;
  maskable?: boolean;
}

export interface HomeAssetHeroCardProps {
  greeting: string;
  holderName?: string;
  roleBadge?: string;
  totalValueLabel: string;
  formattedTotalValue: string;
  noticeTitle?: string;
  noticeMessage?: string;
  hideBalance: boolean;
  onToggleHideBalance: () => void;
  metrics: readonly HomeAssetHeroMetric[];
  actionLabel: string;
  onActionPress: () => void;
  horizontalMargin: number;
  isCompact?: boolean;
}

export function formatGreetingName(fullName?: string | null): string {
  const trimmed = fullName?.trim() ?? '';
  if (!trimmed || trimmed.includes('@')) return '';
  return trimmed
    .toLowerCase()
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => word.charAt(0).toUpperCase() + word.slice(1))
    .join(' ');
}

function HeroCardBackdrop({
  gradientId,
  colors,
  decorCircles,
}: {
  gradientId: string;
  colors: readonly [string, string, string];
  decorCircles: readonly DecorCircleSpec[];
}) {
  const clipId = `clip-${gradientId}`;
  return (
    <Svg pointerEvents="none" style={StyleSheet.absoluteFill} width="100%" height="100%">
      <Defs>
        <SvgLinearGradient id={gradientId} x1="0%" y1="0%" x2="100%" y2="100%">
          <Stop offset="0%" stopColor={colors[0]} />
          <Stop offset="50%" stopColor={colors[1]} />
          <Stop offset="100%" stopColor={colors[2]} />
        </SvgLinearGradient>
        <ClipPath id={clipId}>
          <Rect x="0" y="0" width="100%" height="100%" rx={15} ry={15} />
        </ClipPath>
      </Defs>
      <Rect x="0" y="0" width="100%" height="100%" rx={15} ry={15} fill={`url(#${gradientId})`} />
      <G clipPath={`url(#${clipId})`}>
        {decorCircles.map((circle) => (
          <Circle
            key={circle.key}
            cx={circle.cx}
            cy={circle.cy}
            r={circle.r}
            fill={circle.fill}
            fillOpacity={circle.opacity}
          />
        ))}
      </G>
    </Svg>
  );
}

function buildFlipFaceStyles(flipAnim: Animated.Value, reduceMotion: boolean) {
  const frontRotateY = flipAnim.interpolate({ inputRange: [0, 1], outputRange: ['0deg', '180deg'] });
  const backRotateY = flipAnim.interpolate({ inputRange: [0, 1], outputRange: ['180deg', '360deg'] });
  const flipScale = flipAnim.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0.96, 1] });
  const range = reduceMotion ? [0, 1] : [0, 0.499, 0.5, 1];
  const frontOpacity = flipAnim.interpolate({
    inputRange: range,
    outputRange: reduceMotion ? [1, 0] : [1, 1, 0, 0],
  });
  const backOpacity = flipAnim.interpolate({
    inputRange: range,
    outputRange: reduceMotion ? [0, 1] : [0, 0, 1, 1],
  });
  const wrap = (
    opacity: Animated.AnimatedInterpolation<number | string>,
    rotateY: Animated.AnimatedInterpolation<string | number>,
  ): Animated.WithAnimatedObject<ViewStyle> =>
    reduceMotion
      ? { opacity }
      : { opacity, transform: [{ perspective: 1100 }, { scale: flipScale }, { rotateY }] };

  return {
    animatedFrontStyle: wrap(frontOpacity, frontRotateY),
    animatedBackStyle: wrap(backOpacity, backRotateY),
  };
}

function useHeroCardFlip() {
  const [isFlipped, setIsFlipped] = useState(false);
  const [isFlipping, setIsFlipping] = useState(false);
  const [reduceMotion, setReduceMotion] = useState(false);
  const [flipAnim] = useState(() => new Animated.Value(0));
  const flipTokenRef = useRef(0);

  useEffect(() => {
    let cancelled = false;
    void AccessibilityInfo.isReduceMotionEnabled()
      .catch(() => false)
      .then((enabled) => {
        if (!cancelled) setReduceMotion(enabled);
      });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!isFlipping) return undefined;
    const token = flipTokenRef.current;
    const animation = Animated.timing(flipAnim, {
      toValue: isFlipped ? 1 : 0,
      duration: reduceMotion ? 220 : 540,
      easing: reduceMotion ? Easing.out(Easing.quad) : Easing.inOut(Easing.cubic),
      useNativeDriver: true,
    });
    animation.start(({ finished }) => {
      if (finished && flipTokenRef.current === token) setIsFlipping(false);
    });
    return () => animation.stop();
  }, [isFlipping, isFlipped, reduceMotion, flipAnim]);

  const { animatedFrontStyle, animatedBackStyle } = useMemo(
    () => buildFlipFaceStyles(flipAnim, reduceMotion),
    [flipAnim, reduceMotion],
  );

  const toggleFlip = () => {
    flipTokenRef.current += 1;
    setIsFlipped((prev) => !prev);
    setIsFlipping(true);
  };

  return { isFlipped, isFlipping, toggleFlip, animatedFrontStyle, animatedBackStyle };
}

function HeroFrontMetricsStrip({
  metrics,
  hideBalance,
}: {
  metrics: readonly HomeAssetHeroMetric[];
  hideBalance: boolean;
}) {
  return (
    <View style={styles.metricsStrip}>
      {metrics.map((metric, index) => {
        const displayValue = hideBalance && metric.maskable !== false ? '••••' : metric.value;
        return (
          <React.Fragment key={metric.key}>
            {index > 0 ? <View style={styles.metricDivider} /> : null}
            <View style={styles.metricCell}>
              <AppText adjustsFontSizeToFit minimumFontScale={0.82} numberOfLines={1} style={styles.metricLabel}>
                {metric.label}
              </AppText>
              <AppText adjustsFontSizeToFit minimumFontScale={0.68} numberOfLines={1} style={styles.metricValue}>
                {displayValue}
              </AppText>
            </View>
          </React.Fragment>
        );
      })}
    </View>
  );
}

function HomeAssetHeroFrontFace({
  greeting,
  totalValueLabel,
  formattedTotalValue,
  noticeTitle,
  noticeMessage,
  hideBalance,
  onToggleHideBalance,
  metrics,
  actionLabel,
  onActionPress,
  isDarkMode,
  isCompact,
  onFlip,
  onLayout,
}: HomeAssetHeroCardProps & {
  isDarkMode: boolean;
  onFlip: () => void;
  onLayout: (event: LayoutChangeEvent) => void;
}) {
  const { locale } = useI18n();
  const hasNotice = Boolean(noticeTitle || noticeMessage);
  const canShowEyeToggle = !noticeTitle;

  return (
    <Pressable
      accessibilityLabel={locale === 'vi' ? 'Chạm để lật thẻ PERA' : 'Tap to flip PERA card'}
      accessibilityRole="button"
      onLayout={onLayout}
      onPress={onFlip}
    >
      <View
        style={[
          styles.cardGradient,
          {
            backgroundColor: isDarkMode ? HERO_SURFACE_COLOR.frontDark : HERO_SURFACE_COLOR.frontLight,
            borderColor: isDarkMode ? FRONT_DARK_BORDER : 'transparent',
          },
        ]}
      >
        <HeroCardBackdrop
          gradientId={isDarkMode ? 'pera-hero-front-dark' : 'pera-hero-front-light'}
          colors={isDarkMode ? DARK_HERO_GRADIENT : LIGHT_HERO_GRADIENT}
          decorCircles={FRONT_DECOR_CIRCLES}
        />
        <View style={styles.cardContent}>
          <View style={styles.headerRow}>
            <AppText numberOfLines={1} style={styles.greetingText}>
              {greeting}
            </AppText>
            <TouchableOpacity
              accessibilityLabel={actionLabel}
              accessibilityRole="button"
              activeOpacity={0.8}
              onPress={(event) => {
                event?.stopPropagation?.();
                onActionPress();
              }}
              style={styles.actionPill}
            >
              <AppText style={styles.actionPillText}>{actionLabel}</AppText>
              <ChevronRight color="rgba(255, 255, 255, 0.92)" size={13} strokeWidth={2.4} />
            </TouchableOpacity>
          </View>

          <View style={styles.balanceLabelRow}>
            <AppText style={styles.balanceLabel}>{totalValueLabel}</AppText>
            {canShowEyeToggle ? (
              <TouchableOpacity
                accessibilityLabel={
                  hideBalance
                    ? locale === 'vi'
                      ? 'Hiện số liệu'
                      : 'Show balance'
                    : locale === 'vi'
                      ? 'Ẩn số liệu'
                      : 'Hide balance'
                }
                accessibilityRole="button"
                activeOpacity={0.75}
                hitSlop={EYE_HIT_SLOP}
                onPress={(event) => {
                  event?.stopPropagation?.();
                  onToggleHideBalance();
                }}
                style={styles.eyeButton}
              >
                {hideBalance ? (
                  <EyeOff color="rgba(255, 255, 255, 0.88)" size={16} strokeWidth={2} />
                ) : (
                  <Eye color="rgba(255, 255, 255, 0.88)" size={16} strokeWidth={2} />
                )}
              </TouchableOpacity>
            ) : null}
          </View>

          {hasNotice ? (
            <View style={styles.noticeBlock}>
              {noticeTitle ? (
                <AppText numberOfLines={1} style={styles.noticeTitle}>
                  {noticeTitle}
                </AppText>
              ) : null}
              {noticeMessage ? (
                <AppText numberOfLines={2} style={styles.noticeMessage}>
                  {noticeMessage}
                </AppText>
              ) : null}
            </View>
          ) : (
            <AppText
              adjustsFontSizeToFit
              minimumFontScale={0.75}
              numberOfLines={1}
              style={[styles.balanceAmount, isCompact && styles.balanceAmountCompact]}
            >
              {hideBalance ? '•••••••• VNĐ' : formattedTotalValue}
            </AppText>
          )}

          <HeroFrontMetricsStrip hideBalance={hideBalance} metrics={metrics} />
        </View>
      </View>
    </Pressable>
  );
}

function HomeAssetHeroBackFace({
  holderName,
  roleBadge,
  isDarkMode,
  cardHeight,
  onFlip,
}: {
  holderName?: string;
  roleBadge?: string;
  isDarkMode: boolean;
  cardHeight?: number;
  onFlip: () => void;
}) {
  const { locale } = useI18n();
  const localeTag = locale === 'en' ? 'en-US' : 'vi-VN';
  const fallbackHolder = locale === 'vi' ? 'THÀNH VIÊN PERA' : 'PERA MEMBER';
  const displayHolder = holderName?.trim()
    ? holderName.trim().toLocaleUpperCase(localeTag)
    : fallbackHolder;

  return (
    <Pressable
      accessibilityLabel={locale === 'vi' ? 'Chạm để lật lại mặt trước' : 'Tap to flip to front'}
      accessibilityRole="button"
      onPress={onFlip}
      style={styles.backPressable}
    >
      <View
        style={[
          styles.cardGradient,
          styles.backGradient,
          { backgroundColor: isDarkMode ? HERO_SURFACE_COLOR.backDark : HERO_SURFACE_COLOR.backLight },
          cardHeight ? { minHeight: cardHeight } : undefined,
        ]}
      >
        <HeroCardBackdrop
          gradientId={isDarkMode ? 'pera-hero-back-dark' : 'pera-hero-back-light'}
          colors={isDarkMode ? BACK_HERO_GRADIENT_DARK : BACK_HERO_GRADIENT_LIGHT}
          decorCircles={BACK_DECOR_CIRCLES}
        />
        <View style={[styles.cardContent, styles.backContent]}>
          <View style={styles.backHeaderRow}>
            <AppLogo tone="light" variant="header" width={96} />
            {roleBadge ? <AppText style={styles.backRoleBadge}>{roleBadge}</AppText> : null}
          </View>
          <View style={styles.backCenterBlock}>
            <View style={styles.backGoldBar} />
            <AppText numberOfLines={2} style={styles.backSlogan}>
              {locale === 'vi' ? 'Kết nối vốn minh bạch' : 'Transparent P2P Capital'}
            </AppText>
            <AppText numberOfLines={2} style={styles.backSubSlogan}>
              {locale === 'vi'
                ? 'Định danh eKYC · Ký số SmartCA · Lưu vết Blockchain'
                : 'eKYC Verified · SmartCA Signed · Blockchain Audited'}
            </AppText>
          </View>
          <View style={styles.backFooterRow}>
            <AppText numberOfLines={1} style={styles.backHolderName}>
              {displayHolder}
            </AppText>
            <AppText style={styles.backHintText}>
              {locale === 'vi' ? 'Chạm để lật lại' : 'Tap to flip back'}
            </AppText>
          </View>
        </View>
      </View>
    </Pressable>
  );
}

/** Displays the 3D flippable PERA summary card on Home. */
export function HomeAssetHeroCard(props: HomeAssetHeroCardProps) {
  const { mode } = useAppTheme();
  const isDarkMode = mode === 'dark';
  const { isFlipped, isFlipping, toggleFlip, animatedFrontStyle, animatedBackStyle } = useHeroCardFlip();
  const [cardHeight, setCardHeight] = useState<number | undefined>(undefined);

  const handleFrontLayout = (event: LayoutChangeEvent) => {
    const nextHeight = Math.round(event.nativeEvent.layout.height);
    if (nextHeight > 0 && nextHeight !== cardHeight) setCardHeight(nextHeight);
  };

  const frontFace = (
    <HomeAssetHeroFrontFace
      {...props}
      isDarkMode={isDarkMode}
      onFlip={toggleFlip}
      onLayout={handleFrontLayout}
    />
  );

  const backFace = (
    <HomeAssetHeroBackFace
      cardHeight={cardHeight}
      holderName={props.holderName}
      isDarkMode={isDarkMode}
      onFlip={toggleFlip}
      roleBadge={props.roleBadge}
    />
  );

  return (
    <View style={[styles.cardShadow, { marginHorizontal: props.horizontalMargin }]}>
      <View style={styles.flipStage}>
        {!isFlipping ? (
          <View style={styles.cardFace}>{isFlipped ? backFace : frontFace}</View>
        ) : (
          <>
            <Animated.View
              collapsable={false}
              pointerEvents={isFlipped ? 'none' : 'auto'}
              style={[styles.cardFace, animatedFrontStyle]}
            >
              {frontFace}
            </Animated.View>
            <Animated.View
              collapsable={false}
              pointerEvents={isFlipped ? 'auto' : 'none'}
              style={[styles.cardBackFace, animatedBackStyle]}
            >
              {backFace}
            </Animated.View>
          </>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  cardShadow: {
    marginTop: 4,
    marginBottom: 8,
    borderRadius: 16,
    shadowColor: '#0F2557',
    shadowOffset: { width: 0, height: 6 },
    shadowOpacity: 0.18,
    shadowRadius: 12,
  },
  flipStage: {
    position: 'relative',
  },
  cardFace: {},
  cardBackFace: {
    position: 'absolute',
    top: 0,
    right: 0,
    bottom: 0,
    left: 0,
  },
  backPressable: {
    flex: 1,
  },
  cardGradient: {
    borderRadius: 16,
    borderWidth: 1,
    position: 'relative',
    elevation: 4,
  },
  cardContent: {
    paddingHorizontal: 16,
    paddingTop: 15,
    paddingBottom: 14,
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 8,
  },
  greetingText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 18,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.85)',
  },
  actionPill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2,
    paddingHorizontal: 9,
    paddingVertical: 4,
    borderRadius: 999,
    backgroundColor: 'rgba(255, 255, 255, 0.14)',
  },
  actionPillText: {
    fontSize: 11.5,
    lineHeight: 15,
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.92)',
  },
  balanceLabelRow: {
    marginTop: 10,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  balanceLabel: {
    fontSize: 12,
    lineHeight: 16,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.78)',
  },
  eyeButton: {
    padding: 2,
  },
  balanceAmount: {
    marginTop: 4,
    fontSize: 25,
    lineHeight: 30,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.4,
    fontVariant: ['tabular-nums'],
  },
  balanceAmountCompact: {
    fontSize: 22,
    lineHeight: 27,
  },
  noticeBlock: {
    marginTop: 4,
    gap: 3,
  },
  noticeTitle: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
    color: '#FFFFFF',
  },
  noticeMessage: {
    fontSize: 12.5,
    lineHeight: 18,
    fontWeight: '400',
    color: 'rgba(255, 255, 255, 0.82)',
  },
  metricsStrip: {
    marginTop: 12,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(255, 255, 255, 0.18)',
    flexDirection: 'row',
    alignItems: 'center',
  },
  metricDivider: {
    width: StyleSheet.hairlineWidth,
    height: 22,
    backgroundColor: 'rgba(255, 255, 255, 0.2)',
  },
  metricCell: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 5,
    gap: 2,
  },
  metricLabel: {
    fontSize: 10,
    lineHeight: 13,
    fontWeight: '500',
    color: 'rgba(255, 255, 255, 0.78)',
    textAlign: 'center',
  },
  metricValue: {
    fontSize: 12.5,
    lineHeight: 16,
    fontWeight: '700',
    color: '#FFFFFF',
    fontVariant: ['tabular-nums'],
    textAlign: 'center',
  },
  backGradient: {
    flex: 1,
    borderColor: 'rgba(212, 164, 55, 0.42)',
  },
  backContent: {
    flex: 1,
    justifyContent: 'space-between',
  },
  backHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  backRoleBadge: {
    fontSize: 10,
    lineHeight: 14,
    fontWeight: '600',
    letterSpacing: 0.9,
    color: 'rgba(232, 197, 110, 0.9)',
  },
  backCenterBlock: {
    paddingVertical: 8,
    gap: 4,
  },
  backGoldBar: {
    width: 28,
    height: 2,
    borderRadius: 1,
    backgroundColor: '#D4A437',
    marginBottom: 4,
  },
  backSlogan: {
    fontSize: 16,
    lineHeight: 22,
    fontWeight: '700',
    color: '#FFFFFF',
    letterSpacing: -0.2,
  },
  backSubSlogan: {
    fontSize: 11.5,
    lineHeight: 16,
    fontWeight: '400',
    color: 'rgba(255, 255, 255, 0.78)',
  },
  backFooterRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 10,
    borderTopWidth: StyleSheet.hairlineWidth,
    borderTopColor: 'rgba(212, 164, 55, 0.25)',
  },
  backHolderName: {
    flex: 1,
    fontSize: 10.5,
    lineHeight: 14,
    fontWeight: '600',
    letterSpacing: 1.1,
    color: 'rgba(255, 255, 255, 0.85)',
  },
  backHintText: {
    fontSize: 10.5,
    lineHeight: 14,
    fontWeight: '500',
    color: '#E8C56E',
  },
});
