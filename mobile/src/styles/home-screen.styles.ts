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

  /* 3. Grid 6 nút tiện ích (Không dạng card, hiển thị tự nhiên trên nền) */
  featuresWrap: {
    paddingHorizontal: 16,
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
  },
  featureIconBox: {
    width: 48,
    height: 48,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 6,
  },
  featureLabel: {
    fontSize: 11.5,
    fontWeight: '600',
    textAlign: 'center',
    lineHeight: 15,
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
    fontSize: 16,
    fontWeight: '800',
  },
  seeAllButton: {
    paddingVertical: 4,
    paddingHorizontal: 4,
  },
  seeAllText: {
    fontSize: 12.5,
    fontWeight: '700',
  },
  horizontalScrollList: {
    paddingHorizontal: 16,
    gap: 12,
  },

  /* Card con bên trong scroll ngang - Chiều ngang rộng rãi (84% SCREEN_WIDTH) */
  opportunityCard: {
    width: SCREEN_WIDTH * 0.84,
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
    width: SCREEN_WIDTH * 0.84,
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
    paddingHorizontal: 8,
    paddingVertical: 3,
    borderRadius: 6,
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
    flex: 1,
    alignItems: 'center',
  },
  statColRight: {
    flex: 0.95,
    alignItems: 'flex-end',
  },
  statDivider: {
    width: 1,
    height: 22,
  },
  statMicroLabel: {
    fontSize: 8.5,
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
    height: 38,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
  },
  investButtonText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.4,
  },
  cardActionButton: {
    height: 38,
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
