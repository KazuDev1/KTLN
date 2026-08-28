import { StyleSheet } from 'react-native';

/**
 * Product & Tab Styles copied and adapted from hdcap/mobile-app
 */

export const productTabStyles = StyleSheet.create({
  // ==========================================
  // 1. Regular Tab Bar Button
  // ==========================================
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
    color: '#64748B',
  },
  circularHalo: {
    position: 'absolute',
    width: 52,
    height: 52,
    borderRadius: 26,
    alignSelf: 'center',
  },

  // ==========================================
  // 2. Center Hero Tab Button (Nút Sản phẩm nhô vòm ở giữa)
  // ==========================================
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
    backgroundColor: '#06B6D4',
    zIndex: -1,
  },
  centerIconCircle: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 3,
    borderColor: '#FFFFFF',
    backgroundColor: '#0284C7',
    shadowColor: '#0284C7',
    shadowOffset: { width: 0, height: 4 },
    shadowOpacity: 0.45,
    shadowRadius: 7,
    elevation: 8,
    overflow: 'hidden',
  },
  centerIconCircleActive: {
    borderColor: '#E0F2FE',
    shadowColor: '#06B6D4',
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
    color: '#64748B',
    marginTop: 2,
  },
  centerTabLabelActive: {
    color: '#0284C7',
    fontWeight: '800',
  },

  // ==========================================
  // 3. Product Screen Layout & Filter
  // ==========================================
  container: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  filterSection: {
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: '#F1F5F9',
  },
  searchBox: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F1F5F9',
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
    color: '#0F172A',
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
    color: '#64748B',
  },
  countNumber: {
    fontWeight: '700',
    color: '#006d77',
  },

  // ==========================================
  // 4. Product Card
  // ==========================================
  fundCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 14,
    padding: 16,
    marginBottom: 14,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    shadowColor: '#0F172A',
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
    backgroundColor: '#F1F5F9',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  marketBadgeText: {
    fontSize: 10,
    fontWeight: '700',
    color: '#64748B',
  },
  investedBadge: {
    backgroundColor: '#EFF6FF',
    paddingHorizontal: 6,
    paddingVertical: 2,
    borderRadius: 4,
  },
  investedBadgeText: {
    fontSize: 10,
    fontWeight: '600',
    color: '#2563EB',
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
    color: '#1E293B',
    marginBottom: 12,
    lineHeight: 20,
  },

  // ==========================================
  // 5. Price Metrics Trio (Trần / TC / Sàn)
  // ==========================================
  priceTrioRow: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#F8FAFC',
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
    color: '#64748B',
    marginBottom: 2,
  },
  priceTrioVal: {
    fontSize: 12,
    fontWeight: '600',
  },
  priceTrioDivider: {
    width: 1,
    height: 18,
    backgroundColor: '#E2E8F0',
  },

  // ==========================================
  // 6. Metrics Row (NAV & Volume)
  // ==========================================
  metricsRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'flex-end',
    marginBottom: 14,
  },
  metricLabel: {
    fontSize: 11,
    color: '#64748B',
    marginBottom: 2,
  },
  metricValue: {
    fontSize: 13,
    fontWeight: '600',
    color: '#334155',
  },
  metricValueHighlight: {
    fontSize: 15,
    fontWeight: '700',
    color: '#006d77',
  },

  // ==========================================
  // 7. Card Action Buttons
  // ==========================================
  cardActionsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderTopWidth: 1,
    borderTopColor: '#F1F5F9',
    paddingTop: 12,
  },
  detailButton: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    height: 38,
    borderRadius: 8,
    backgroundColor: '#F1F5F9',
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
    color: '#FFFFFF',
  },

  // ==========================================
  // 8. Empty State
  // ==========================================
  emptyContainer: {
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 60,
    paddingHorizontal: 32,
  },
  emptyTitle: {
    fontSize: 16,
    fontWeight: '700',
    color: '#334155',
    marginTop: 12,
    marginBottom: 6,
  },
  emptySubtitle: {
    fontSize: 13,
    color: '#64748B',
    textAlign: 'center',
    lineHeight: 18,
  },
});

export const productGradients = {
  heroTabSelected: ['#06B6D4', '#0284C7', '#006D77'] as const,
  heroTabUnselected: ['#00B4D8', '#007A85', '#004D55'] as const,
  buyButton: ['#006d77', '#004e55'] as const,
};
