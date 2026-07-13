import { ShieldCheck } from 'lucide-react-native';
import { StyleSheet, View } from 'react-native';

import { AppText } from '@/components/ui/app-text';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';
import { radii, spacing } from '@/theme/tokens';

export function AppLogo() {
  const theme = useTheme();
  const { t } = useI18n();

  return (
    <View style={styles.container}>
      <View style={[styles.mark, { backgroundColor: theme.primary }]}>
        <ShieldCheck color={theme.primaryForeground} size={22} />
      </View>
      <View>
        <AppText variant="bodyStrong">{t('app.name')}</AppText>
        <AppText variant="caption" color="mutedForeground">
          {t('auth.login.securityNote')}
        </AppText>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: spacing.sm,
  },
  mark: {
    alignItems: 'center',
    borderRadius: radii.md,
    height: 46,
    justifyContent: 'center',
    width: 46,
  },
});
