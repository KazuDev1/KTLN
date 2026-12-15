import { modernBankingColors } from '@/theme/tokens';
import { useCallback, useEffect, useState } from 'react';
import { AccessibilityInfo, Animated, Easing, type LayoutChangeEvent, StyleSheet, View } from 'react-native';
import Svg,{ Circle, Defs, LinearGradient, Path, Stop } from 'react-native-svg';
import { useIsFocused } from 'expo-router';

import { AppText } from '@/components/ui/app-text';
import { getCreditGaugeMetrics } from '@/theme/responsive';

const AnimatedPath = Animated.createAnimatedComponent(Path);

let isReducedMotionGlobal = false;
AccessibilityInfo.isReduceMotionEnabled()
  .then((enabled) => {
    isReducedMotionGlobal = enabled;
  })
  .catch(() => {});

interface CreditScoreGaugeProps {
  score: number;
  minScore: number;
  maxScore: number;
}

export function CreditScoreGauge({ score, minScore, maxScore }: CreditScoreGaugeProps) {
  const isFocused = useIsFocused();
  const [animatedValue] = useState(() => new Animated.Value(0));
  const [displayScore, setDisplayScore] = useState(minScore);
  const [measuredWidth, setMeasuredWidth] = useState(340);
  const gaugeMetrics = getCreditGaugeMetrics(measuredWidth);

  const handleLayout = (event: LayoutChangeEvent) => {
    const nextWidth = event.nativeEvent.layout.width;
    if (nextWidth > 0 && Math.abs(nextWidth - measuredWidth) > 2) {
      setMeasuredWidth(nextWidth);
    }
  };

  // 1. Calculate Score Ratio (Clamped between 0.02 and 1.0)
  const rawRatio = (score - minScore) / Math.max(1, maxScore - minScore);
  const targetRatio = Math.max(0.02, Math.min(1, rawRatio));

  // 2. Exact SVG ViewBox & Gauge Geometry (Optimized & Spaced)
  const viewBoxWidth = 340;
  const viewBoxHeight = 220;
  const strokeWidth = 16;
  const cx = viewBoxWidth / 2; // 170
  const cy = 138;
  const radius = 125;

  // 3. Gauge Arc Geometry: 220 degree arc centered vertically at Top (0deg)
  const startAngle = -110;
  const endAngle = 110;
  const totalAngle = endAngle - startAngle; // 220 deg

  const polarToCartesian = useCallback(
    (angleInDegrees: number) => {
      const angleInRadians = (angleInDegrees * Math.PI) / 180.0;
      return {
        x: cx + radius * Math.sin(angleInRadians),
        y: cy - radius * Math.cos(angleInRadians),
      };
    },
    [cx, cy, radius],
  );

  const createArcPath = (start: number, end: number) => {
    const startPt = polarToCartesian(start);
    const endPt = polarToCartesian(end);
    const largeArcFlag = end - start <= 180 ? '0' : '1';
    return `M ${startPt.x.toFixed(2)} ${startPt.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArcFlag} 1 ${endPt.x.toFixed(2)} ${endPt.y.toFixed(2)}`;
  };

  const arcPath = createArcPath(startAngle, endAngle);
  const arcLength = (totalAngle / 360) * (2 * Math.PI * radius);

  // 4. Dynamic Indicator Marker Position on Arc Stroke
  const [indicatorPos, setIndicatorPos] = useState(() => polarToCartesian(startAngle));

  useEffect(() => {
    if (!isFocused) return;

    let listenerId: string | undefined;
    let anim: Animated.CompositeAnimation | undefined;
    let deferredUpdate: ReturnType<typeof setTimeout> | undefined;

    if (isReducedMotionGlobal) {
      animatedValue.setValue(1);
      deferredUpdate = setTimeout(() => {
        setDisplayScore(score);
        setIndicatorPos(polarToCartesian(startAngle + targetRatio * totalAngle));
      }, 0);
    } else {
      animatedValue.setValue(0);
      deferredUpdate = setTimeout(() => {
        setDisplayScore(minScore);
        setIndicatorPos(polarToCartesian(startAngle));
      }, 0);

      listenerId = animatedValue.addListener(({ value }) => {
        // Synchronized Counter Animation
        const currentScore = Math.round(minScore + value * (score - minScore));
        setDisplayScore(currentScore);

        // Synchronized Marker Position Animation directly on SVG Arc path
        const currentAngle = startAngle + value * (targetRatio * totalAngle);
        setIndicatorPos(polarToCartesian(currentAngle));
      });

      anim = Animated.timing(animatedValue, {
        toValue: 1,
        duration: 900,
        easing: Easing.out(Easing.cubic),
        useNativeDriver: false,
      });

      anim.start();
    }

    return () => {
      if (deferredUpdate) clearTimeout(deferredUpdate);
      if (anim) {
        anim.stop();
      }
      if (listenerId) {
        animatedValue.removeListener(listenerId);
      }
    };
  }, [isFocused, score, minScore, maxScore, targetRatio, startAngle, totalAngle, animatedValue, polarToCartesian]);

  return (
    <View style={styles.outerContainer}>
      <View onLayout={handleLayout} style={styles.gaugeWrapper}>
        <Svg
          height="100%"
          viewBox={`0 0 ${viewBoxWidth} ${viewBoxHeight}`}
          width="100%"
        >
          <Defs>
            <LinearGradient id="creditScoreGradient" x1="0%" x2="100%" y1="0%" y2="0%">
              <Stop offset="0%" stopColor="#8B5CF6" />
              <Stop offset="50%" stopColor="#6D3CFF" />
              <Stop offset="100%" stopColor="#4F46E5" />
            </LinearGradient>
          </Defs>

          <Path
            d={arcPath}
            fill="none"
            stroke="#E9E6F8"
            strokeLinecap="round"
            strokeWidth={strokeWidth}
          />

          <AnimatedPath
            d={arcPath}
            fill="none"
            stroke="url(#creditScoreGradient)"
            strokeDasharray={`${arcLength}, ${arcLength}`}
            strokeDashoffset={animatedValue.interpolate({
              inputRange: [0, 1],
              outputRange: [arcLength, arcLength * (1 - targetRatio)],
            })}
            strokeLinecap="round"
            strokeWidth={strokeWidth}
          />

          <Circle
            cx={indicatorPos.x}
            cy={indicatorPos.y}
            fill={modernBankingColors.white}
            r={8.5}
            stroke="#6D3CFF"
            strokeWidth={2.5}
          />
        </Svg>

        <View style={styles.centerContentOverlay}>
          <AppText style={[styles.subTitleText, { fontSize: gaugeMetrics.subTitleFontSize }]}>
            ĐIỂM HIỆN TẠI
          </AppText>
          <View style={styles.scoreRow}>
            <AppText
              style={[
                styles.scoreMainText,
                { fontSize: gaugeMetrics.scoreFontSize, lineHeight: gaugeMetrics.scoreLineHeight },
              ]}
            >
              {displayScore}
            </AppText>
            <AppText style={[styles.scoreMaxText, { fontSize: gaugeMetrics.maxScoreFontSize }]}>
              /{maxScore}
            </AppText>
          </View>
        </View>

        <View style={styles.minMaxOverlay}>
          <AppText style={[styles.minMaxLabel, { fontSize: gaugeMetrics.minMaxFontSize }]}>
            {minScore}
          </AppText>
          <AppText style={[styles.minMaxLabel, { fontSize: gaugeMetrics.minMaxFontSize }]}>
            {maxScore}
          </AppText>
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  outerContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    width: '100%',
    paddingVertical: 4,
  },
  gaugeWrapper: {
    width: '100%',
    maxWidth: 380,
    aspectRatio: 340 / 220,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    alignSelf: 'center',
  },
  centerContentOverlay: {
    position: 'absolute',
    top: '36%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  subTitleText: {
    color: '#7D8391',
    fontSize: 11,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 1.2,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 2,
  },
  scoreMainText: {
    color: '#6D3CFF',
    fontSize: 40,
    fontWeight: '800',
    lineHeight: 44,
  },
  scoreMaxText: {
    color: '#7D8391',
    fontSize: 17,
    fontWeight: '600',
  },
  minMaxOverlay: {
    position: 'absolute',
    bottom: 4,
    left: '10%',
    right: '10%',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  minMaxLabel: {
    color: '#7D8391',
    fontSize: 12,
    fontWeight: '600',
  },
});
