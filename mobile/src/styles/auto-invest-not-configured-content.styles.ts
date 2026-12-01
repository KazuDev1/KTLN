import { modernBankingColors } from '@/theme/tokens';
import { StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
  hero: {
    overflow: 'hidden',
  },
  heroContent: {
    flexDirection: 'row',
    minHeight: 148,
    paddingLeft: 18,
    paddingRight: 8,
    position: 'relative',
  },
  heroCopy: {
    flex: 1,
    paddingBottom: 22,
    paddingTop: 13,
    zIndex: 1,
  },
  heroTitle: {
    color: modernBankingColors.white,
    fontSize: 23,
    fontWeight: '800',
    letterSpacing: -0.35,
    lineHeight: 28,
    marginBottom: 9,
  },
  heroDescription: {
    color: 'rgba(255,255,255,0.92)',
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 19,
    maxWidth: 225,
  },
  roboImage: {
    alignSelf: 'flex-end',
    height: 137,
    marginLeft: -12,
    width: 91,
  },
  content: {
    backgroundColor: modernBankingColors.surface,
    borderTopLeftRadius: 16,
    borderTopRightRadius: 16,
    height: '100%',
    paddingHorizontal: 16,
  },
  emptySection: {
    alignItems: 'center',
    paddingBottom: 18,
    paddingTop: 27,
  },
  emptyImage: {
    height: 126,
    marginBottom: 13,
    width: 152,
  },
  emptyTitle: {
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 20,
    marginBottom: 5,
    textAlign: 'center',
  },
  emptyDescription: {
    fontSize: 14,
    fontWeight: '500',
    lineHeight: 19,
    maxWidth: 282,
    textAlign: 'center',
  },
  setupButton: {
    alignItems: 'center',
    borderRadius: 24,
    flexDirection: 'row',
    height: 48,
    justifyContent: 'center',
    marginTop: 40,
    width: '100%',
  },
  setupButtonText: {
    color: modernBankingColors.white,
    fontWeight: '700',
    marginRight: 6,
  },
  pressed: {
    opacity: 0.75,
  },
  benefitsCard: {
    borderRadius: 14,
    marginTop: 20,
    paddingHorizontal: 14,
    paddingVertical: 13,
  },
  benefitsTitleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    marginBottom: 8,
  },
  benefitsTitle: {
    fontSize: 14,
    fontWeight: '700',
    lineHeight: 19,
    marginLeft: 7,
  },
  benefitRow: {
    alignItems: 'center',
    flexDirection: 'row',
    marginTop: 7,
  },
  checkIcon: {
    alignItems: 'center',
    borderRadius: 7,
    height: 14,
    justifyContent: 'center',
    marginRight: 8,
    width: 14,
  },
  benefitText: {
    flex: 1,
    fontSize: 13,
    fontWeight: '500',
    lineHeight: 19,
  },
});
