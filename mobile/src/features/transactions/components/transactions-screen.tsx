import { ListChecks } from 'lucide-react-native';

import { FeaturePlaceholderScreen } from '@/components/common/feature-placeholder-screen';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';

export function TransactionsScreen() {
  const theme = useTheme();
  const { t } = useI18n();

  return (
    <FeaturePlaceholderScreen
      icon={<ListChecks color={theme.primary} size={28} />}
      title={t('transactions.title')}
      subtitle={t('transactions.subtitle')}
    />
  );
}
