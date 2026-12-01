import { ReactNode } from 'react';
import { StyleSheet, View } from 'react-native';

import { ScreenContainer } from '@/components/layouts/screen-container';
import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/hooks/use-theme';
import { radii, spacing } from '@/theme/tokens';

type FeaturePlaceholderScreenProps = {
  icon: ReactNode;
  title: string;
  subtitle: string;
};

export function FeaturePlaceholderScreen({ icon, title, subtitle }: FeaturePlaceholderScreenProps) {
  const theme = useTheme();

  return (
    <ScreenContainer style={styles.container}>
      <View style={[styles.card, { backgroundColor: theme.surfaceElevated, borderColor: theme.border }]}>
        <View style={[styles.iconWrap, { backgroundColor: theme.input }]}>{icon}</View>
        <AppText variant="title">{title}</AppText>
        <AppText variant="body" color="mutedForeground" style={styles.subtitle}>
          {subtitle}
        </AppText>
      </View>
    </ScreenContainer>
  );
}

const styles = StyleSheet.create({
  container: {
    justifyContent: 'center',
    padding: spacing.cardPadding,
  },
  card: {
    alignItems: 'center',
    borderRadius: radii.md,
    borderWidth: 1,
    gap: spacing.componentGap,
    padding: spacing.cardPadding,
  },
  iconWrap: {
    alignItems: 'center',
    borderRadius: radii.lg,
    height: 64,
    justifyContent: 'center',
    width: 64,
  },
  subtitle: {
    textAlign: 'center',
  },
});
