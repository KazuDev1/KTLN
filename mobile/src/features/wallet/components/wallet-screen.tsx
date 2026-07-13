import { WalletCards } from 'lucide-react-native';

import { FeaturePlaceholderScreen } from '@/components/common/feature-placeholder-screen';
import { useTheme } from '@/hooks/use-theme';
import { useI18n } from '@/i18n/i18n-provider';

export function WalletScreen() {
  const theme = useTheme();
  const { t } = useI18n();

  return (
    <FeaturePlaceholderScreen
      icon={<WalletCards color={theme.primary} size={28} />}
      title={t('wallet.title')}
      subtitle={t('wallet.subtitle')}
    />
  );
}
