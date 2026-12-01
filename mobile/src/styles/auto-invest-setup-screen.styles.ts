import { modernBankingColors } from '@/theme/tokens';
import { StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
  container: {
    backgroundColor: modernBankingColors.surface,
    flex: 1,
  },
  navigationBar: {
    alignItems: 'center',
    backgroundColor: modernBankingColors.surface,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 12,
  },
  headerAction: {
    alignItems: 'center',
    height: 36,
    justifyContent: 'center',
    width: 36,
  },
  pressed: {
    opacity: 0.6,
  },
  navigationTitle: {
    color: '#172033',
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
  },
});
