import { useCallback, useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/hooks/use-theme';

export interface RangeSliderProps {
  hint: string;
  min: number;
  max: number;
  step: number;
  value: string;
  onChange: (value: number) => void;
  formatValue: (value: number) => string;
}

export function RangeSlider({
  hint,
  min,
  max,
  step,
  value,
  onChange,
  formatValue,
}: RangeSliderProps) {
  const theme = useTheme();
  const trackWidthRef = useRef(0);
  const onChangeRef = useRef(onChange);
  const [dragPercentage, setDragPercentage] = useState<number | null>(null);
  onChangeRef.current = onChange;
  const safeStep = Math.max(step, 0.000001);
  const numericValue = Number(value);
  const clampedValue = Number.isFinite(numericValue)
    ? Math.min(max, Math.max(min, numericValue))
    : min;
  const steppedValue = Math.min(
    max,
    Math.max(min, Number((min + Math.round((clampedValue - min) / safeStep) * safeStep).toFixed(6))),
  );
  const valuePercentage = max > min ? ((steppedValue - min) / (max - min)) * 100 : 0;
  const percentage = dragPercentage ?? valuePercentage;
  const updateFromTouch = useCallback((locationX: number) => {
    const width = trackWidthRef.current;
    if (width <= 0 || max <= min) return;
    const ratio = Math.min(1, Math.max(0, locationX / width));
    setDragPercentage(ratio * 100);
    const next = min + ratio * (max - min);
    onChangeRef.current(Math.min(max, Math.max(min, Number((min + Math.round((next - min) / safeStep) * safeStep).toFixed(6)))));
  }, [max, min, safeStep]);
  const panResponder = useMemo(() => PanResponder.create({
    onStartShouldSetPanResponder: () => max > min,
    onMoveShouldSetPanResponder: () => max > min,
    onPanResponderGrant: (event) => updateFromTouch(event.nativeEvent.locationX),
    onPanResponderMove: (event) => updateFromTouch(event.nativeEvent.locationX),
    onPanResponderRelease: () => setDragPercentage(null),
    onPanResponderTerminate: () => setDragPercentage(null),
  }), [max, min, updateFromTouch]);

  return (
    <View style={styles.container}>
      <View
        {...panResponder.panHandlers}
        onLayout={(event) => {
          const width = event.nativeEvent.layout.width;
          trackWidthRef.current = width;
        }}
        style={styles.trackContainer}
      >
        <View pointerEvents="none" style={[styles.track, { backgroundColor: theme.border }]}>
          <View style={[{ width: `${percentage}%`, backgroundColor: theme.primary }, styles.trackFill]} />
        </View>
        <View
          pointerEvents="none"
          style={[
            styles.thumb,
            {
              left: `${percentage}%`,
              backgroundColor: theme.surface,
              borderColor: theme.primary,
            },
          ]}
        />
      </View>
      <View style={styles.labels}>
        <AppText color="mutedForeground" style={styles.label}>{formatValue(min)}</AppText>
        <AppText color="mutedForeground" style={styles.label}>{hint}</AppText>
        <AppText color="mutedForeground" style={styles.label}>{formatValue(max)}</AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { gap: 2 },
  trackContainer: { height: 32, justifyContent: 'center' },
  track: { borderRadius: 3, height: 6, overflow: 'hidden', width: '100%' },
  trackFill: { borderRadius: 3, height: '100%' },
  thumb: {
    borderRadius: 10,
    borderWidth: 3,
    elevation: 3,
    height: 20,
    position: 'absolute',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 1.5 },
    shadowOpacity: 0.18,
    shadowRadius: 2.5,
    transform: [{ translateX: -10 }],
    width: 20,
  },
  labels: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  label: { fontSize: 10.5 },
});