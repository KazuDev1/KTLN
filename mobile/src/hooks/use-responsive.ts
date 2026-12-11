import { useMemo } from 'react';
import { useWindowDimensions } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { getViewportMetrics, ViewportMetrics } from '@/theme/responsive';

/** Reactive viewport breakpoint and layout dimensions hook backed by useWindowDimensions. */
export function useResponsive(): ViewportMetrics {
  const { width, height } = useWindowDimensions();

  return useMemo(
    () => getViewportMetrics({ width, height }),
    [width, height],
  );
}

/** Convenience hook exposing both responsive viewport metrics and safe area insets. */
export function useResponsiveSafeInsets() {
  const metrics = useResponsive();
  const insets = useSafeAreaInsets();

  return {
    ...metrics,
    insets,
    safeHorizontalPadding: Math.max(metrics.horizontalPadding, insets.left, insets.right),
  };
}
