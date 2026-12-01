import { modernBankingColors } from '@/theme/tokens';
import { StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
  container: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    justifyContent: 'center',
    paddingHorizontal: 22,
    paddingVertical: 16,
  },
  step: {
    alignItems: 'center',
    width: 58,
  },
  circle: {
    alignItems: 'center',
    backgroundColor: '#E7EAF0',
    borderRadius: 15,
    height: 30,
    justifyContent: 'center',
    width: 30,
  },
  number: {
    color: '#8A94A6',
    fontSize: 14,
    fontWeight: '700',
  },
  activeNumber: {
    color: modernBankingColors.white,
  },
  label: {
    color: '#7B8494',
    fontSize: 13,
    fontWeight: '500',
    marginTop: 7,
    textAlign: 'center',
  },
  activeLabel: {
    fontWeight: '700',
  },
  line: {
    backgroundColor: '#DDE1E8',
    height: 2,
    marginHorizontal: -2,
    marginTop: 14,
    width: 42,
  },
});
