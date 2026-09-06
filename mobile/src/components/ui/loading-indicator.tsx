import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { IosSpokesSpinner } from '@/components/ui/smooth-refresh-header';
import { useTheme } from '@/hooks/use-theme';

export function LoadingIndicator({ label }: { label?: string }) {
  const theme = useTheme();

  return (
    <View style={styles.container} accessibilityRole="progressbar">
      <IosSpokesSpinner color={theme.primary} size={28} />
      {label ? <AppText variant="caption" color="mutedForeground">{label}</AppText> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    gap: 10,
    justifyContent: 'center',
    minHeight: 52,
  },
});
