import { useCallback, useMemo, useRef, useState } from 'react';
import { PanResponder, StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';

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
        <View style={styles.track}>
          <View style={[{ width: `${percentage}%` }, styles.trackFill]} />
        </View>
        <View style={[{ left: `${percentage}%` }, styles.thumb]} />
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
  trackContainer: { height: 30, justifyContent: 'center' },
  track: { backgroundColor: 'border', borderRadius: 4, height: 4, overflow: 'hidden', width: '100%' },
  trackFill: { backgroundColor: 'primary', height: '100%' },
  thumb: { backgroundColor: 'primary', borderColor: 'background', borderRadius: 10, borderWidth: 2, height: 16, position: 'absolute', transform: [{ translateX: -8 }], width: 16 },
  labels: { alignItems: 'center', flexDirection: 'row', justifyContent: 'space-between' },
  label: { fontSize: 10 },
});