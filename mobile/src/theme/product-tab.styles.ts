import { modernBankingColors } from '@/theme/tokens';
import { StyleSheet } from 'react-native';

export const productTabStyles = StyleSheet.create({
  tabPressable: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    height: 54,
  },
  tabInner: {
    alignItems: 'center',
    justifyContent: 'center',
    position: 'relative',
    width: '100%',
    flex: 1,
  },
  childrenWrap: {
    alignItems: 'center',
    justifyContent: 'center',
    gap: 2,
  },
  tabLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    color: modernBankingColors.textSecondary,
  },
  circularHalo: {
    position: 'absolute',
    width: 52,
    height: 52,
    borderRadius: 26,
    alignSelf: 'center',
  },

  centerTabPressable: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'flex-start',
    marginTop: -30,
    zIndex: 20,
  },
  centerTabContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  centerIconWrapper: {
    width: 48,
    height: 48,
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  centerHaloPulse: {
    position: 'absolute',
    width: 48,
    height: 48,
    borderRadius: 24,
    backgroundColor: modernBankingColors.primaryLight,
    zIndex: -1,
  },
  centerIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    backgroundColor: modernBankingColors.primary,
    shadowColor: modernBankingColors.primary,
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 7,
    elevation: 8,
    overflow: 'hidden',
  },
  centerIconCircleActive: {
    borderColor: modernBankingColors.primaryLight,
    shadowColor: modernBankingColors.primary,
    shadowOpacity: 0.65,
  },
  centerIconGradient: {
    width: '100%',
    height: '100%',
    alignItems: 'center',
    justifyContent: 'center',
  },
  centerTabLabel: {
    fontSize: 10,
    fontWeight: '700',
    color: modernBankingColors.textSecondary,
    marginTop: 2,
  },
  centerTabLabelActive: {
    color: modernBankingColors.primary,
    fontWeight: '800',
  },

  container: {
    flex: 1,
    backgroundColor: modernBankingColors.surfaceSecondary,
  },
  filterSection: {
    backgroundColor: modernBankingColors.surface,
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: modernBankingColors.borderSubtle,
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: modernBankingColors.surfaceSecondary,
    borderRadius: 10,
    paddingHorizontal: 12,
    height: 40,
  },
  searchIcon: {
    marginRight: 8,
  },
  searchInput: {
    flex: 1,
    fontSize: 13,
    color: modernBankingColors.textPrimary,
    paddingVertical: 0,
  },
  clearBtn: {
    padding: 4,
  },
  scrollList: {
    flex: 1,
  },
  scrollContent: {
    padding: 16,
  },
  countRow: {
    marginBottom: 12,
  },
  countText: {
    fontSize: 12,
    color: modernBankingColors.textSecondary,
  },
  countNumber: {
    fontWeight: '700',
    color: '#006d77',
  },

  fundCard: {
    backgroundColor: modernBankingColors.surface,
    borderRadius: 14,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: modernBankingColors.border,
    shadowColor: modernBankingColors.textPrimary,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.04,
    shadowRadius: 6,
    elevation: 2,
  },
  cardTopRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
  },
  badgesLeft: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
  },
  tickerBadge: {
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
  },
  tickerBadgeText: {
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  marketBadge: {
    backgroundColor: modernBankingColors.surfaceSecondary,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  marketBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: modernBankingColors.textSecondary,
  },
  investedBadge: {
    backgroundColor: modernBankingColors.primaryLight,
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  investedBadgeText: {
    fontSize: 10,
    fontWeight: '600',
    color: modernBankingColors.primary,
  },
  trendRight: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  changeChip: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 6,
    gap: 2,
  },
  changeChipText: {
    fontSize: 11,
    fontWeight: '700',
  },
  fundFullName: {
    fontSize: 14,
    fontWeight: '600',
    color: modernBankingColors.textPrimary,
    marginBottom: 12,
    lineHeight: 20,
  },

  priceTrioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: modernBankingColors.surfaceSecondary,
    borderRadius: 8,
    paddingVertical: 8,
    paddingHorizontal: 10,
    marginBottom: 12,
  },
  priceTrioItem: {
    flex: 1,
    alignItems: 'center',
  },
  priceTrioLabel: {
    fontSize: 10,
    color: modernBankingColors.textSecondary,
    marginBottom: 2,
  },
  priceTrioVal: {
    fontSize: 12,
    fontWeight: '600',
  },
  priceTrioDivider: {
    width: 1,
    height: 18,
    backgroundColor: modernBankingColors.disabled,
  },

  metricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginBottom: 14,
  },
  metricLabel: {
    fontSize: 11,
    color: modernBankingColors.textSecondary,
    marginBottom: 2,
  },
  metricValue: {
    fontSize: 13,
    fontWeight: '600',
    color: modernBankingColors.textPrimary,
  },
  metricValueHighlight: {
    fontSize: 15,
    fontWeight: '700',
    color: '#006d77',
  },

  cardActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: modernBankingColors.borderSubtle,
    paddingTop: 12,
  },
  detailButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 38,
    borderRadius: 8,
    backgroundColor: modernBankingColors.surfaceSecondary,
    gap: 4,
  },
  detailButtonText: {
    fontSize: 13,
    fontWeight: '600',
    color: '#006d77',
  },
  buyButtonWrapper: {
    flex: 1.5,
    borderRadius: 8,
    overflow: 'hidden',
  },
  buyButtonGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 38,
    paddingHorizontal: 12,
  },
  buyButtonText: {
    fontSize: 13,
    fontWeight: '700',
    color: modernBankingColors.white,
  },

  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 32,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: modernBankingColors.textPrimary,
    marginTop: 12,
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 13,
    color: modernBankingColors.textSecondary,
    textAlign: 'center',
    lineHeight: 18,
  },
});

export const productGradients = {
  heroTabSelected: [modernBankingColors.primary, modernBankingColors.primary, modernBankingColors.primary] as const,
  heroTabUnselected: [modernBankingColors.textSecondary, modernBankingColors.textSecondary, modernBankingColors.textSecondary] as const,
  buyButton: [modernBankingColors.primary, modernBankingColors.primary] as const,
};
