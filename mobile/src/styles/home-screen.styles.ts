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
    opacity: 0.12,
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
  heroSubtitleNote: {
    fontSize: 13,
    fontWeight: '500',
    color: '#f9f1d4ff',
  },

  /* 3. Grid 8 nút tiện ích (4 icon/hàng, hiển thị tự nhiên trên nền) */
  featuresWrap: {
    paddingHorizontal: 8,
    marginTop: 4,
    marginBottom: 20,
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
    width: 44,
    height: 44,
    borderRadius: 13,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 5,
  },
  featureLabel: {
    fontSize: 10.5,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 14,
  },

  /* 4. Section: Cơ hội đầu tư nổi bật / Khoản cần thanh toán / Gói vay đề xuất (Không bọc card ngoài) */
  sectionWrap: {
    marginBottom: 20,
  },
  sectionHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingHorizontal: 16,
    marginBottom: 12,
  },
  sectionHeading: {
    fontSize: 12,
    fontWeight: '600',
  },
  seeAllButton: {
    paddingVertical: 2,
    paddingHorizontal: 4,
  },
  seeAllText: {
    fontSize: 10,
    fontWeight: '600',
  },
  horizontalScrollList: {
    paddingHorizontal: 16,
    gap: 12,
  },

  /* Card con bên trong scroll ngang - Full chiều ngang (SCREEN_WIDTH - 32) */
  opportunityCard: {
    width: SCREEN_WIDTH - 32,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 1,
  },
  cardItem: {
    width: SCREEN_WIDTH - 32,
    borderRadius: 16,
    borderWidth: 1,
    padding: 14,
    justifyContent: 'space-between',
    shadowColor: '#000',
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.05,
    shadowRadius: 6,
    elevation: 1,
  },

  cardHeaderRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: 10,
    gap: 8,
  },
  loanTitle: {
    fontSize: 13.5,
    fontWeight: '700',
    flex: 1,
  },
  cardItemTitle: {
    fontSize: 13.5,
    fontWeight: '700',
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
    fontSize: 10,
    fontWeight: '700',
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
    marginBottom: 12,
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
    fontSize: 9,
    fontWeight: '600',
    letterSpacing: 0.3,
    marginBottom: 3,
    textTransform: 'uppercase',
  },
  statValue: {
    fontSize: 12,
    fontWeight: '700',
  },

  /* Tiến độ gọi vốn */
  progressSection: {
    marginBottom: 12,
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
    height: 4,
    borderRadius: 2,
    overflow: 'hidden',
  },
  progressBarFill: {
    height: '100%',
    borderRadius: 2,
  },

  /* Nút hành động trong card */
  investButton: {
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    flexDirection: 'row',
    width: '100%',
    paddingHorizontal: 12,
  },
  investButtonText: {
    color: '#FFFFFF',
    fontSize: 12.5,
    fontWeight: '800',
    letterSpacing: 0.4,
    lineHeight: 18,
    textAlign: 'center',
  },
  cardActionButton: {
    height: 42,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    marginTop: 4,
  },
  cardActionButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
});
