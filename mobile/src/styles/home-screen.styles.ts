import { spacing, modernBankingColors } from '@/theme/tokens';
import { Dimensions, StyleSheet } from 'react-native';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: 8,
    paddingBottom: 24,
  },

  /* 2. Compact monochrome balance card */
  heroCardShadow: {
    marginHorizontal: spacing.screenHorizontal,
    marginBottom: spacing.componentGap,
    borderRadius: 12,
    overflow: 'hidden',
  },
  heroCard: {
    paddingVertical: 20,
    paddingHorizontal: spacing.cardPadding,
  },
  heroCardTitle: {
    fontSize: 16,
    fontWeight: '500',
    color: modernBankingColors.white,
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    marginBottom: 10,
  },
  balanceAmount: {
    flex: 1,
    fontSize: 28,
    fontWeight: '700',
    color: modernBankingColors.white,
    letterSpacing: -0.25,
  },
  eyeButton: {
    paddingLeft: 8,
  },
  interestNote: {
    fontSize: 13,
    fontWeight: '400',
    color: '#F3F4F6',
  },
  heroSubtitleNote: {
    fontSize: 15,
    fontWeight: '400',
    color: '#F3F4F6',
  },
  creditLimitCard: {
    backgroundColor: '#FFFFFF',
    borderColor: '#DBEAFE',
    borderRadius: 12,
    borderWidth: 1,
    overflow: 'hidden',
    padding: 12,
    position: 'relative',
  },
  creditLimitHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
  },
  creditLimitWalletIcon: {
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    borderRadius: 10,
    height: 40,
    justifyContent: 'center',
    width: 40,
  },
  creditLimitTitle: {
    color: '#111827',
    fontSize: 16,
    fontWeight: '600',
  },
  creditLimitBalanceRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
    marginTop: 8,
  },
  creditLimitAmount: {
    color: '#111827',
    flex: 1,
    fontSize: 28,
    fontWeight: '700',
    letterSpacing: -0.25,
  },
  creditLimitEyeButton: {
    alignItems: 'center',
    backgroundColor: '#EFF6FF',
    borderRadius: 18,
    height: 36,
    justifyContent: 'center',
    marginLeft: 8,
    width: 36,
  },
  creditLimitDivider: {
    backgroundColor: '#E5E7EB',
    height: StyleSheet.hairlineWidth,
    marginBottom: 8,
  },
  creditLimitFooter: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
  },
  creditLimitDebtLabel: {
    color: '#374151',
    fontSize: 15,
  },
  creditLimitDebtAmount: {
    color: '#1D4ED8',
    fontSize: 15,
    fontWeight: '600',
  },
  creditLimitWaves: {
    bottom: 0,
    height: 90,
    position: 'absolute',
    right: 0,
    width: 145,
  },

  /* 3. Grid 8 nút tiện ích (4 icon/hàng, hiển thị tự nhiên trên nền) */
  featuresWrap: {
    paddingHorizontal: spacing.screenHorizontal,
    marginTop: 0,
    marginBottom: spacing.sectionGap,
  },
  featureRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'flex-start',
  },
  featureItem: {
    flex: 1,
    alignItems: 'center',
    paddingHorizontal: 2,
  },
  featureIconBox: {
    width: 40,
    height: 40,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 4,
  },
  featureLabel: {
    fontSize: 12,
    fontWeight: '500',
    textAlign: 'center',
    lineHeight: 16,
  },

  /* 4. Section: Cơ hội đầu tư nổi bật / Khoản cần thanh toán / Gói vay đề xuất (Không bọc card ngoài) */
  sectionWrap: {
    marginBottom: spacing.cardGap,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: spacing.screenHorizontal,
    marginVertical: 4,
  },
  sectionHeading: {
    fontSize: 17,
    fontWeight: '600',
  },
  seeAllButton: {
    paddingVertical: 2,
    paddingHorizontal: 4,
  },
  seeAllText: {
    fontSize: 12,
    fontWeight: '600',
  },
  horizontalScrollList: {
    paddingHorizontal: spacing.screenHorizontal,
    gap: spacing.cardGap,
  },

  /* Horizontal cards preserve the 12px viewport inset. */
  opportunityCard: {
    width: SCREEN_WIDTH - 24,
    borderRadius: 12,
    borderWidth: 1,
    padding: spacing.cardPadding,
  },
  cardItem: {
    width: SCREEN_WIDTH - 24,
    borderRadius: 12,
    borderWidth: 1,
    padding: spacing.cardPadding,
    justifyContent: 'space-between',
  },

  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 8,
    gap: 8,
  },
  loanTitle: {
    fontSize: 15,
    fontWeight: '600',
    flex: 1,
  },
  cardItemTitle: {
    fontSize: 15,
    fontWeight: '600',
    flex: 1,
  },
  badgePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 8,
    paddingVertical: 3.5,
    borderRadius: 6,
    borderWidth: 1,
    borderColor: 'transparent',
  },
  badgeText: {
    fontSize: 11,
    fontWeight: '600',
  },

  /* 3 Cột chỉ số (Stats Box) */
  statsBox: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    borderRadius: 10,
    borderWidth: 1,
    paddingVertical: 9,
    paddingHorizontal: 8,
    marginBottom: 8,
  },
  statCol: {
    flex: 1,
    alignItems: 'center',
  },
  statColLeft: {
    flex: 1.25,
    alignItems: 'flex-start',
  },
  statColCenter: {
    flex: 1.15,
    alignItems: 'center',
  },
  statColRight: {
    flex: 1,
    alignItems: 'flex-end',
  },
  statDivider: {
    width: 1,
    height: 22,
  },
  statMicroLabel: {
    fontSize: 11,
    fontWeight: '500',
    letterSpacing: 0.3,
    marginBottom: 3,
    textTransform: 'uppercase',
  },
  statValue: {
    fontSize: 13,
    fontWeight: '600',
  },

  /* Tiến độ gọi vốn */
  progressSection: {
    marginBottom: 8,
  },
  progressRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 5,
  },
  progressLabel: {
    fontSize: 11,
  },
  progressPercent: {
    fontSize: 11,
    fontWeight: '700',
  },
  progressBarTrack: {
    height: 5,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 2,
  },

  /* Nút hành động trong card */
  investButton: {
    height: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    width: '100%',
    paddingHorizontal: spacing.screenHorizontal,
  },
  investButtonText: {
    color: modernBankingColors.white,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0,
    lineHeight: 18,
    textAlign: 'center',
  },
  cardActionButton: {
    height: 44,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  cardActionButtonText: {
    color: modernBankingColors.white,
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0,
  },
});
