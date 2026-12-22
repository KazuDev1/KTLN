import { cardLayout, modernBankingColors } from '@/theme/tokens';
import { StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
  screen: {
    flex: 1,
  },
  center: {
    alignItems: 'center',
    flex: 1,
    justifyContent: 'center',
    padding: 24,
  },
  content: {
    alignSelf: 'center',
    gap: 8,
    maxWidth: 520,
    paddingHorizontal: 12,
    paddingTop: 8,
    width: '100%',
  },
  detailContent: {
    alignSelf: 'center',
    gap: 8,
    maxWidth: 520,
    paddingHorizontal: 12,
    paddingTop: 8,
    width: '100%',
  },
  detailSection: {
    borderColor: modernBankingColors.border,
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 8,
    paddingHorizontal: cardLayout.inset,
    paddingVertical: 11,
  },
  detailStatusRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  detailExpiryText: {
    fontSize: 14,
    lineHeight: 19,
  },
  detailProgressBlock: {
    gap: 8,
    marginTop: 4,
    paddingVertical: 4,
  },
  detailVoterRow: {
    alignItems: 'center',
    borderBottomWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 12,
    paddingVertical: 12,
  },
  detailVoteSection: {
    borderTopWidth: 1,
    gap: 8,
    paddingTop: 12,
  },

  // Seamless Card Layout Styles
  seamlessScrollContent: {
    alignSelf: 'center',
    gap: 8,
    maxWidth: 520,
    paddingHorizontal: 12,
    paddingTop: 8,
    width: '100%',
  },
  seamlessEligibilityBanner: {
    borderColor: modernBankingColors.border,
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  seamlessHero: {
    alignItems: 'center',
    borderColor: modernBankingColors.border,
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 6,
    paddingHorizontal: cardLayout.inset,
    paddingVertical: 11,
  },
  heroBigAmount: {
    fontSize: 28,
    fontWeight: '800',
    letterSpacing: -0.5,
  },
  metricsStrip: {
    alignItems: 'center',
    borderColor: modernBankingColors.border,
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: cardLayout.inset,
    paddingVertical: 11,
  },
  metricCol: {
    alignItems: 'center',
    flex: 1,
    gap: 4,
  },
  metricColLabel: {
    fontSize: 11,
    fontWeight: '600',
    letterSpacing: 0.4,
  },
  metricColVal: {
    fontSize: 14.5,
    fontWeight: '700',
  },
  metricColDivider: {
    height: 24,
    width: StyleSheet.hairlineWidth,
  },
  sectionBlock: {
    borderColor: modernBankingColors.border,
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    marginBottom: 8,
    paddingHorizontal: cardLayout.inset,
    paddingVertical: 11,
  },
  sectionHeaderRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 10,
    marginBottom: 4,
  },
  sectionTitle: {
    fontSize: 15.5,
    fontWeight: '600',
    letterSpacing: -0.1,
  },
  sectionSubtitle: {
    fontSize: 14,
    marginTop: 2,
  },
  specList: {
    marginTop: 2,
  },

  // Auth Notice Box (for modal trigger)
  authNoticeBox: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 10,
    padding: 12,
  },
  authNoticeTitle: {
    fontSize: 14,
    fontWeight: '700',
    marginBottom: 2,
  },
  authNoticeText: {
    fontSize: 13,
    lineHeight: 19,
  },

  // Cards & Blocks
  card: {
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 8,
    paddingHorizontal: cardLayout.inset,
    paddingVertical: 12,
  },
  cardHeaderRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
  },
  iconSquare: {
    alignItems: 'center',
    borderRadius: 10,
    height: 34,
    justifyContent: 'center',
    width: 34,
  },
  iconCircle: {
    alignItems: 'center',
    borderRadius: 18,
    height: 34,
    justifyContent: 'center',
    width: 34,
  },
  cardTitle: {
    fontSize: 15,
    fontWeight: '600',
    letterSpacing: -0.2,
  },
  cardSubtitle: {
    fontSize: 13,
    marginTop: 1,
  },

  // Eligibility Banner
  eligibilityBanner: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  eligibilityRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 12,
  },
  badgePillRow: {
    flexDirection: 'row',
    marginBottom: 4,
  },
  badgePill: {
    borderRadius: 6,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 7,
    paddingVertical: 3,
  },
  badgePillText: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  eligibilityTitle: {
    fontSize: 14,
    fontWeight: '800',
    lineHeight: 19,
  },
  eligibilitySubtitle: {
    fontSize: 13,
    lineHeight: 19,
    marginTop: 2,
  },

  // Error Banner
  errorBanner: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 10,
    padding: 12,
  },

  // Term Progress Bar
  progressBox: {
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    padding: 12,
  },
  progressHeaderRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 8,
  },
  trackContainer: {
    borderRadius: 5,
    height: 9,
    overflow: 'hidden',
    position: 'relative',
    width: '100%',
  },
  trackFill: {
    borderRadius: 5,
    bottom: 0,
    left: 0,
    position: 'absolute',
    top: 0,
  },
  cutoffIndicator: {
    bottom: 0,
    left: '50%',
    position: 'absolute',
    top: 0,
    width: 2,
    zIndex: 2,
  },
  scaleRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 6,
  },
  scaleLabel: {
    fontSize: 13,
  },
  cutoffLabelWrap: {
    alignItems: 'center',
  },

  // Timeline Rows
  timelineList: {
    gap: 8,
    marginTop: 4,
  },
  timelineRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
    justifyContent: 'space-between',
    minHeight: 34,
    paddingVertical: 4,
  },
  timelineLabelGroup: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 0,
    gap: 7,
  },
  timelineLabel: {
    fontSize: 14,
  },
  timelineValue: {
    fontSize: 14,
    flexShrink: 1,
    fontWeight: '600',
    textAlign: 'right',
  },
  dashedDivider: {
    borderBottomWidth: 1,
    borderStyle: 'dashed',
    marginVertical: 6,
  },

  // Hero Amount Banner
  heroAmountBox: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 4,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  heroAmountLabel: {
    fontSize: 14,
    fontWeight: '600',
    letterSpacing: 0.5,
  },
  heroAmountVal: {
    fontSize: 24,
    fontWeight: '700',
    letterSpacing: -0.5,
  },
  heroAmountSub: {
    fontSize: 14,
    textAlign: 'center',
    marginTop: 2,
  },

  // Spec Rows
  breakdownList: {
    marginTop: 4,
  },
  specRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    minHeight: 34,
    paddingVertical: 4,
  },
  specLabel: {
    fontSize: 14,
  },
  specValueRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
  },
  specValue: {
    fontSize: 14,
    fontWeight: '600',
  },
  freePill: {
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 2.5,
  },
  freePillText: {
    color: modernBankingColors.success,
    fontSize: 13,
    fontWeight: '700',
  },

  // Fee Sub Card
  feeSubCard: {
    borderRadius: cardLayout.radius,
    borderWidth: StyleSheet.hairlineWidth,
    gap: 8,
    padding: 12,
  },
  feeSubHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 7,
  },
  feeSubTitle: {
    fontSize: 14,
    fontWeight: '800',
  },
  feeSubRows: {
    gap: 6,
  },
  feeSubRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },

  // Rules Badges
  ruleBadgesRow: {
    flexDirection: 'row',
    gap: 8,
  },
  ruleBadgeCol: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    flex: 1,
    gap: 3,
    paddingVertical: 8,
  },
  ruleBadgeLabel: {
    fontSize: 13,
    fontWeight: '800',
    textAlign: 'center',
  },
  ruleBadgeVal: {
    fontSize: 14,
    fontWeight: '800',
  },

  // Policy Bullet List
  policyBulletList: {
    gap: 7,
    marginTop: 4,
  },
  policyBulletItem: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    gap: 8,
  },
  bulletDot: {
    backgroundColor: modernBankingColors.primary,
    borderRadius: 3,
    height: 6,
    marginTop: 6,
    width: 6,
  },
  policyBulletText: {
    flex: 1,
    fontSize: 13,
    lineHeight: 19,
  },

  // Auth Inputs
  inputGroup: {
    gap: 6,
  },
  labelWithActionRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  fieldLabel: {
    fontSize: 13,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  autoOtpBtn: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 4,
    paddingVertical: 2,
  },
  autoOtpText: {
    fontSize: 13,
    fontWeight: '700',
  },
  inputContainer: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 10,
    minHeight: 48,
    paddingHorizontal: 12,
  },
  inputField: {
    flex: 1,
    fontSize: 14,
    fontWeight: '600',
    paddingVertical: 8,
  },

  // Action Buttons
  primaryBtn: {
    alignItems: 'center',
    borderRadius: 8,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 48,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  primaryBtnText: {
    color: modernBankingColors.white,
    fontSize: 14,
    fontWeight: '600',
  },
  voteBtnRow: {
    flexDirection: 'row',
    gap: 10,
  },
  voteActionBtn: {
    alignItems: 'center',
    borderRadius: 8,
    flex: 1,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 46,
    padding: 10,
  },
  secondaryLinkBtn: {
    alignItems: 'center',
    borderRadius: 8,
    borderWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'center',
    minHeight: 46,
    paddingHorizontal: 12,
    paddingVertical: 10,
  },
  secondaryLinkText: {
    fontSize: 14,
    fontWeight: '600',
  },

  // List Items
  listItemHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  listCardTitle: {
    fontSize: 15,
    fontWeight: '800',
    marginTop: 2,
  },
  clockTag: {
    alignItems: 'center',
    flexDirection: 'row',
    flexShrink: 1,
    gap: 4,
  },
  voteProgressHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    justifyContent: 'space-between',
  },
  voteProgressSubRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 4,
  },
  miniTrack: {
    borderRadius: 3,
    height: 6,
    overflow: 'hidden',
    width: '100%',
  },
  miniTrackFill: {
    borderRadius: 3,
    height: '100%',
  },

  // Voters item
  voterItemRow: {
    alignItems: 'center',
    borderRadius: 10,
    borderWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 10,
    paddingVertical: 8,
  },

  // Empty state
  emptyCard: {
    alignItems: 'center',
    borderRadius: 16,
    borderWidth: 1,
    gap: 8,
    padding: 32,
  },
  emptyTitle: {
    fontSize: 15,
    fontWeight: '800',
    marginTop: 8,
  },
  emptySub: {
    fontSize: 14,
    textAlign: 'center',
  },

  // Cardless Flat List Styles
  flatListHeaderStrip: {
    alignItems: 'flex-start',
    borderBottomWidth: 1,
    gap: 5,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  flatListHeaderTitle: {
    fontSize: 15,
    fontWeight: '700',
  },
  flatListHeaderHint: {
    fontSize: 14,
    lineHeight: 19,
    paddingLeft: 25,
  },
  flatListItem: {
    gap: 8,
    paddingHorizontal: 12,
    paddingVertical: 12,
  },
  flatItemTopRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  flatClockText: {
    fontSize: 13,
  },
  flatItemMainRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 12,
  },
  settlementCardTopRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  settlementExpiryRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    justifyContent: 'flex-start',
    minHeight: 18,
    paddingLeft: 2,
  },
  settlementProgressHeader: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    justifyContent: 'space-between',
    gap: 8,
  },
  settlementActionRow: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: 2,
  },
  settlementViewButton: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 2,
    paddingLeft: 8,
    paddingVertical: 4,
  },
  settlementViewButtonText: {
    fontSize: 14,
    fontWeight: '700',
  },
  flatIconSquare: {
    alignItems: 'center',
    borderRadius: 10,
    height: 38,
    justifyContent: 'center',
    width: 38,
  },
  flatItemCenterCol: {
    flex: 1,
  },
  flatLoanLabel: {
    fontSize: 13,
    fontWeight: '700',
    letterSpacing: 0.5,
    marginBottom: 2,
  },
  flatLoanCode: {
    fontSize: 14.5,
    fontWeight: '800',
  },
  flatProgressSection: {
    gap: 6,
    marginTop: 2,
  },
  flatProgressLabel: {
    fontSize: 13,
  },
  flatProgressValue: {
    fontSize: 14,
    fontWeight: '800',
  },
  flatVoterCountRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 5,
    marginTop: 4,
  },
  flatVoterCountText: {
    fontSize: 13,
  },
  flatEmptyBox: {
    alignItems: 'center',
    gap: 8,
    paddingHorizontal: 24,
    paddingVertical: 56,
  },
  flatEmptyIconBox: {
    alignItems: 'center',
    borderRadius: 32,
    height: 64,
    justifyContent: 'center',
    marginBottom: 8,
    width: 64,
  },
  flatEmptyTitle: {
    fontSize: 15,
    fontWeight: '800',
  },
  flatEmptySub: {
    fontSize: 14,
    lineHeight: 19,
    textAlign: 'center',
  },
  heroBadgeRow: {
    alignItems: 'center',
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: 8,
    justifyContent: 'space-between',
    marginBottom: 10,
    width: '100%',
  },
});
