import { StyleSheet } from 'react-native';

export const styles = StyleSheet.create({
  container: {
    backgroundColor: '#FFFFFF',
    flex: 1,
  },
  navigationBar: {
    alignItems: 'center',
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
  navigationTitle: {
    color: '#172033',
    fontSize: 15,
    fontWeight: '700',
    lineHeight: 20,
  },
  content: {
    paddingHorizontal: 18,
  },
  successContent: {
    alignItems: 'center',
    paddingTop: 24,
  },
  successIconOuter: {
    alignItems: 'center',
    borderRadius: 48,
    height: 96,
    justifyContent: 'center',
    marginBottom: 18,
    width: 96,
  },
  successIcon: {
    alignItems: 'center',
    borderRadius: 32,
    height: 64,
    justifyContent: 'center',
    width: 64,
  },
  title: {
    color: '#172033',
    fontSize: 20,
    fontWeight: '800',
    lineHeight: 26,
    textAlign: 'center',
  },
  description: {
    color: '#64748B',
    fontSize: 12,
    lineHeight: 18,
    marginTop: 8,
    maxWidth: 320,
    textAlign: 'center',
  },

  // Mandate Receipt Card
  receiptCard: {
    backgroundColor: '#F8FAFC',
    borderColor: '#E2E8F0',
    borderRadius: 14,
    borderWidth: 1,
    marginTop: 20,
    padding: 16,
    width: '100%',
  },
  receiptHeader: {
    alignItems: 'center',
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: 12,
    paddingBottom: 10,
    borderBottomWidth: 1,
    borderBottomColor: '#EEF2F6',
  },
  receiptHeaderLeft: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    flex: 1,
  },
  receiptIconWrap: {
    alignItems: 'center',
    borderRadius: 8,
    height: 30,
    justifyContent: 'center',
    width: 30,
  },
  receiptTitle: {
    color: '#0F172A',
    fontSize: 13,
    fontWeight: '700',
  },
  stampBadge: {
    backgroundColor: '#ECFDF5',
    borderColor: '#A7F3D0',
    borderRadius: 6,
    borderWidth: 1,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  stampBadgeText: {
    color: '#059669',
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  receiptRow: {
    alignItems: 'flex-start',
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingVertical: 6,
    gap: 12,
  },
  receiptLabel: {
    color: '#64748B',
    fontSize: 11.5,
  },
  receiptValue: {
    color: '#1E293B',
    fontSize: 11.5,
    fontWeight: '600',
    textAlign: 'right',
    flex: 1,
  },
  receiptValueMono: {
    color: '#0F172A',
    fontSize: 11.5,
    fontWeight: '800',
    letterSpacing: 0.3,
  },
  viewSignedBtn: {
    alignItems: 'center',
    borderRadius: 8,
    flexDirection: 'row',
    gap: 6,
    justifyContent: 'center',
    marginTop: 12,
    paddingVertical: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#FFFFFF',
  },
  viewSignedBtnText: {
    fontSize: 12,
    fontWeight: '700',
  },

  // Status Note
  statusCard: {
    alignItems: 'flex-start',
    backgroundColor: '#F8FAFC',
    borderRadius: 12,
    borderWidth: 1,
    flexDirection: 'row',
    marginTop: 16,
    padding: 14,
    width: '100%',
  },
  statusDot: {
    borderRadius: 5,
    height: 10,
    marginRight: 10,
    marginTop: 4,
    width: 10,
  },
  statusCopy: {
    flex: 1,
  },
  statusTitle: {
    color: '#263246',
    fontSize: 12,
    fontWeight: '700',
  },
  statusDescription: {
    color: '#7A8495',
    fontSize: 10.5,
    lineHeight: 16,
    marginTop: 4,
  },

  // Actions
  actionContainer: {
    marginTop: 24,
    gap: 10,
    width: '100%',
  },
  homeButton: {
    alignItems: 'center',
    borderRadius: 24,
    height: 48,
    justifyContent: 'center',
    width: '100%',
  },
  homeButtonText: {
    color: '#FFFFFF',
    fontSize: 14,
    fontWeight: '700',
  },
  pressed: {
    opacity: 0.7,
  },

  // Signed Contract Modal
  modalOverlay: {
    backgroundColor: 'rgba(0,0,0,0.6)',
    flex: 1,
    justifyContent: 'center',
    padding: 16,
  },
  modalCard: {
    backgroundColor: '#FFFFFF',
    borderRadius: 18,
    maxHeight: '85%',
    overflow: 'hidden',
  },
  modalHeader: {
    alignItems: 'center',
    borderBottomColor: '#E2E8F0',
    borderBottomWidth: 1,
    flexDirection: 'row',
    justifyContent: 'space-between',
    paddingHorizontal: 16,
    paddingVertical: 14,
  },
  modalTitleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 8,
    flex: 1,
  },
  modalTitle: {
    color: '#0F172A',
    fontSize: 14.5,
    fontWeight: '800',
  },
  modalClose: {
    alignItems: 'center',
    height: 32,
    justifyContent: 'center',
    width: 32,
  },
  modalScroll: {
    padding: 16,
  },
  digitalStampBox: {
    backgroundColor: '#F0FDF4',
    borderColor: '#86EFAC',
    borderRadius: 10,
    borderWidth: 1.5,
    marginBottom: 16,
    padding: 12,
  },
  digitalStampTitleRow: {
    alignItems: 'center',
    flexDirection: 'row',
    gap: 6,
    marginBottom: 6,
  },
  digitalStampTitle: {
    color: '#15803D',
    fontSize: 12,
    fontWeight: '800',
    letterSpacing: 0.5,
  },
  digitalStampLine: {
    color: '#166534',
    fontSize: 10.5,
    lineHeight: 16,
  },
  modalFooter: {
    borderTopColor: '#E2E8F0',
    borderTopWidth: 1,
    padding: 14,
  },
  modalFooterBtn: {
    alignItems: 'center',
    borderRadius: 12,
    height: 44,
    justifyContent: 'center',
  },
  modalFooterBtnText: {
    color: '#FFFFFF',
    fontSize: 13.5,
    fontWeight: '700',
  },
});
