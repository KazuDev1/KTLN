import { Dimensions, StyleSheet } from 'react-native';

const { width: SCREEN_WIDTH } = Dimensions.get('window');

export const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  scrollContent: {
    paddingTop: 12,
    paddingBottom: 32,
  },

  /* 2. Hero Card Gradient */
  heroCardShadow: {
    marginHorizontal: 16,
    marginBottom: 16,
    borderRadius: 16,
    overflow: 'hidden',
  },
  heroCard: {
    paddingVertical: 20,
    paddingHorizontal: 18,
  },
  cardPattern: {
    ...StyleSheet.absoluteFill,
    width: '100%',
    height: '100%',
    opacity: 0.12, // Điều chỉnh độ mờ của vân từ 0.08 đến 0.15 tùy độ tương phản mong muốn
  },
  heroCardTitle: {
    fontSize: 14.5,
    fontWeight: '700',
    color: '#f9f1d4ff',
  },
  balanceRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
    marginBottom: 14,
  },
  balanceAmount: {
    flex: 1,
    fontSize: 25,
    fontWeight: '900',
    color: '#f9f1d4ff',
    letterSpacing: -0.5,
  },
  eyeButton: {
    paddingLeft: 8,
  },
  interestNote: {
    fontSize: 13,
    fontWeight: '500',
    color: '#f9f1d4ff',
  },

  /* 3. Features Card */
  featuresCard: {
    marginHorizontal: 16,
    marginBottom: 16,
    paddingVertical: 18,
    paddingHorizontal: 12,
    borderRadius: 16,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 1,
  },
  featureRow: {
    flexDirection: 'row',
    justifyContent: 'space-around',
    alignItems: 'flex-start',
  },
  featureItem: {
    flex: 1,
    alignItems: 'center',
  },
  featureIconBox: {
    width: 50,
    height: 50,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 8,
  },
  featureLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 15,
  },

  /* 4. Section: Cơ hội đầu tư nổi bật / Khoản cần thanh toán / Gói vay đề xuất */
  opportunitiesSection: {
    marginHorizontal: 16,
    paddingVertical: 18,
    paddingHorizontal: 14,
    borderRadius: 16,
    borderWidth: 1,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 1,
  },
  sectionHeading: {
    fontSize: 16,
    fontWeight: '800',
    marginBottom: 14,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 14,
  },
  horizontalScrollList: {
    paddingRight: 8,
    gap: 12,
  },
  opportunityCard: {
    width: SCREEN_WIDTH * 0.54,
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
  },
  loanTitle: {
    fontSize: 14,
    fontWeight: '800',
    marginBottom: 8,
  },
  loanMetaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 4,
  },
  loanMetaLabel: {
    fontSize: 11.5,
  },
  loanMetaVal: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  progressRow: {
    marginTop: 6,
    marginBottom: 4,
  },
  progressText: {
    fontSize: 11.5,
    fontWeight: '700',
  },
  progressBarTrack: {
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
    marginBottom: 12,
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 2,
  },
  investButton: {
    height: 36,
    borderRadius: 9,
    alignItems: 'center',
    justifyContent: 'center',
  },
  investButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
  },

  /* 5. Shared Borrower & General Card Styles */
  cardItem: {
    width: SCREEN_WIDTH * 0.70,
    borderRadius: 14,
    borderWidth: 1,
    padding: 14,
    justifyContent: 'space-between',
  },
  cardItemTitle: {
    fontSize: 14.5,
    fontWeight: '800',
    marginBottom: 10,
  },
  metaRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 6,
  },
  metaLabel: {
    fontSize: 12,
  },
  metaVal: {
    fontSize: 12,
    fontWeight: '700',
  },
  dueDaysContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'flex-end',
    marginTop: 2,
  },
  dueDaysText: {
    fontSize: 11.5,
    fontWeight: '600',
  },
  cardActionButton: {
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 12,
  },
  cardActionButtonText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  heroSubtitleNote: {
    fontSize: 13,
    fontWeight: '500',
    color: '#f9f1d4ff',
  },
});
