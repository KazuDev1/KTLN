import { ActivityIndicator } from 'react-native';

import { useTheme } from '@/hooks/use-theme';

export interface IosSpokesSpinnerProps {
  color?: string;
  size?: number;
  duration?: number;
}

export function IosSpokesSpinner({
  color,
  size = 28,
}: IosSpokesSpinnerProps) {
  const theme = useTheme();
  const spinnerColor = color || theme.primary;
  const nativeSize = size < 24 ? 'small' : 'large';

  return <ActivityIndicator color={spinnerColor} size={nativeSize} />;
}

export interface SmoothRefreshHeaderProps {
  refreshing: boolean;
  color?: string;
  size?: number;
  height?: number;
}

export function SmoothRefreshHeader(_props: SmoothRefreshHeaderProps) {
  return null;
}

export const SMOOTH_SCROLL_PROPS = {
  scrollEventThrottle: 16,
  decelerationRate: 'normal' as const,
  bounces: true,
  alwaysBounceVertical: true,
  overScrollMode: 'always' as const,
  showsVerticalScrollIndicator: false,
  keyboardShouldPersistTaps: 'handled' as const,
  keyboardDismissMode: 'on-drag' as const,
  canCancelContentTouches: true,
};
