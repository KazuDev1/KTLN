import { AlertCircle } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/hooks/use-theme';

export function ErrorMessage({ message }: { message?: string }) {
  const theme = useTheme();

  if (!message) {
    return null;
  }

  return (
    <View style={styles.container} accessibilityLiveRegion="polite">
      <AlertCircle color={theme.destructive} size={14} />
      <AppText variant="caption" color="destructive" style={styles.text}>
        {message}
      </AppText>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    minHeight: 20,
  },
  text: {
    flex: 1,
  },
});
