import React, { useEffect, useRef, useState } from 'react';
import { View, StyleSheet, Animated, Easing } from 'react-native';
import Svg, { Path, Circle, Defs, LinearGradient, Stop } from 'react-native-svg';
import { AppText } from '@/components/ui/app-text';

const AnimatedPath = Animated.createAnimatedComponent(Path);

interface CreditScoreGaugeProps {
  score: number;
  minScore: number;
  maxScore: number;
}

export function CreditScoreGauge({ score, minScore, maxScore }: CreditScoreGaugeProps) {
  const animatedValue = useRef(new Animated.Value(0)).current;
  const [displayScore, setDisplayScore] = useState(minScore);

  // 1. Calculate Score Ratio (Clamped between 0.02 and 1.0)
  const rawRatio = (score - minScore) / Math.max(1, maxScore - minScore);
  const targetRatio = Math.max(0.02, Math.min(1, rawRatio));

  // 2. Exact SVG ViewBox Dimensions
  const viewBoxWidth = 320;
  const viewBoxHeight = 220;
  const strokeWidth = 14;
  const cx = viewBoxWidth / 2; // 160
  const cy = 140;
  const radius = 95;

  // 3. Gauge Arc Geometry: 220 degree arc centered vertically at Top (0deg)
  // Start: -110deg (bottom-left), End: +110deg (bottom-right)
  const startAngle = -110;
  const endAngle = 110;
  const totalAngle = endAngle - startAngle; // 220 deg

  const polarToCartesian = (angleInDegrees: number) => {
    const angleInRadians = (angleInDegrees * Math.PI) / 180.0;
    return {
      x: cx + radius * Math.sin(angleInRadians),
      y: cy - radius * Math.cos(angleInRadians),
    };
  };

  const createArcPath = (start: number, end: number) => {
    const startPt = polarToCartesian(start);
    const endPt = polarToCartesian(end);
    const largeArcFlag = end - start <= 180 ? '0' : '1';
    return `M ${startPt.x.toFixed(2)} ${startPt.y.toFixed(2)} A ${radius} ${radius} 0 ${largeArcFlag} 1 ${endPt.x.toFixed(2)} ${endPt.y.toFixed(2)}`;
  };

  const arcPath = createArcPath(startAngle, endAngle);
  const arcLength = (totalAngle / 360) * (2 * Math.PI * radius);

  // 4. Dynamic Indicator Marker Position on Arc Stroke
  const [indicatorPos, setIndicatorPos] = useState(polarToCartesian(startAngle));

  useEffect(() => {
    animatedValue.setValue(0);
    const anim = Animated.timing(animatedValue, {
      toValue: 1, // Animate from 0 to 1 for normalized interpolation
      duration: 1200,
      easing: Easing.out(Easing.cubic),
      useNativeDriver: false,
    });

    const listenerId = animatedValue.addListener(({ value }) => {
      // Synchronized Counter Animation
      const currentScore = Math.round(minScore + value * (score - minScore));
      setDisplayScore(currentScore);

      // Synchronized Marker Position Animation directly on SVG Arc path
      const currentAngle = startAngle + value * (targetRatio * totalAngle);
      setIndicatorPos(polarToCartesian(currentAngle));
    });

    anim.start();

    return () => {
      animatedValue.removeListener(listenerId);
    };
  }, [score, minScore, maxScore, targetRatio]);

  return (
    <View style={styles.outerContainer}>
      <View style={styles.gaugeWrapper}>
        {/* Layer 1 & 2: SVG Arc Layer & Marker Layer */}
        <Svg
          width="100%"
          height="100%"
          viewBox={`0 0 ${viewBoxWidth} ${viewBoxHeight}`}
        >
          <Defs>
            <LinearGradient id="creditScoreGradient" x1="0%" y1="0%" x2="100%" y2="0%">
              <Stop offset="0%" stopColor="#8B5CF6" />
              <Stop offset="50%" stopColor="#6D3CFF" />
              <Stop offset="100%" stopColor="#4F46E5" />
            </LinearGradient>
          </Defs>

          {/* Background Track Arc */}
          <Path
            d={arcPath}
            fill="none"
            stroke="#E9E6F8"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
          />

          {/* Active Progress Arc */}
          <AnimatedPath
            d={arcPath}
            fill="none"
            stroke="url(#creditScoreGradient)"
            strokeWidth={strokeWidth}
            strokeLinecap="round"
            strokeDasharray={`${arcLength}, ${arcLength}`}
            strokeDashoffset={animatedValue.interpolate({
              inputRange: [0, 1],
              outputRange: [arcLength, arcLength * (1 - targetRatio)],
            })}
          />

          {/* Marker Circle Dot on Arc (100% Synchronized with progress arc tip) */}
          <Circle
            cx={indicatorPos.x}
            cy={indicatorPos.y}
            r={7.5}
            fill="#FFFFFF"
            stroke="#6D3CFF"
            strokeWidth={2.5}
          />
        </Svg>

        {/* Layer 3: Center Overlay Content (Safe zone below arc top) */}
        <View style={styles.centerContentOverlay}>
          <AppText style={styles.subTitleText}>
            ĐIỂM HIỆN TẠI
          </AppText>
          <View style={styles.scoreRow}>
            <AppText style={styles.scoreMainText}>
              {displayScore}
            </AppText>
            <AppText style={styles.scoreMaxText}>
              /{maxScore}
            </AppText>
          </View>
        </View>

        {/* Layer 4: Min / Max Endpoints Labels */}
        <View style={styles.minMaxOverlay}>
          <AppText style={styles.minMaxLabel}>
            {minScore}
          </AppText>
          <AppText style={styles.minMaxLabel}>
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
    paddingVertical: 12,
  },
  gaugeWrapper: {
    width: '100%',
    maxWidth: 320,
    aspectRatio: 320 / 220,
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
  },
  centerContentOverlay: {
    position: 'absolute',
    top: '40%',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 4,
  },
  subTitleText: {
    color: '#7D8391',
    fontSize: 12,
    fontWeight: '600',
    textTransform: 'uppercase',
    letterSpacing: 1,
  },
  scoreRow: {
    flexDirection: 'row',
    alignItems: 'baseline',
    gap: 2,
  },
  scoreMainText: {
    color: '#6D3CFF',
    fontSize: 36,
    fontWeight: '800',
    lineHeight: 42,
  },
  scoreMaxText: {
    color: '#7D8391',
    fontSize: 16,
    fontWeight: '600',
  },
  minMaxOverlay: {
    position: 'absolute',
    bottom: 8,
    left: '16%',
    right: '16%',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  minMaxLabel: {
    color: '#7D8391',
    fontSize: 12,
    fontWeight: '600',
  },
});
