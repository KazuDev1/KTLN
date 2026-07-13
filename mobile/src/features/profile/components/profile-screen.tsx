import { UserRound } from 'lucide-react-native';

import { FeaturePlaceholderScreen } from '@/components/common/feature-placeholder-screen';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';

export function ProfileScreen() {
  const theme = useTheme();
  const { t } = useI18n();

  return (
    <FeaturePlaceholderScreen
      icon={<UserRound color={theme.primary} size={28} />}
      title={t('profile.title')}
      subtitle={t('profile.subtitle')}
    />
  );
}
