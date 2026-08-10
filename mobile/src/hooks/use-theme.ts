import { useAppTheme } from '@/theme/theme-provider';

export function useTheme() {
  return useAppTheme().theme;
}
