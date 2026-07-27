import { AuthUser } from '@/features/auth/types/auth.types';
import { secureTokenStorage } from '@/services/storage/secure-token-storage';

import { DocumentQualityResult, EkycProfile, EkycStatus, EkycStep } from '@/features/ekyc/types/ekyc.types';

const DELAY_MS = 450;

function wait(ms = DELAY_MS) {
  return new Promise<void>((resolve) => setTimeout(resolve, ms));
}

function createProfile(user: AuthUser): EkycProfile {
  return {
    id: `ekyc-${user.id}`,
    userId: user.id,
    status: 'not_started',
    currentStep: 'introduction',
    fullName: user.fullName,
    dateOfBirth: '',
    gender: '',
    nationality: 'Việt Nam',
    citizenId: '',
    citizenIdIssuedDate: '',
    citizenIdIssuedPlace: '',
    permanentAddress: '',
    currentAddress: '',
    phone: user.phoneNumber,
    documentType: 'citizen_id_chip',
    frontDocumentUri: null,
    backDocumentUri: null,
    selfieUri: null,
    ocrCompleted: false,
    livenessCompleted: false,
    termsAccepted: false,
    dataProcessingAccepted: false,
    truthfulDeclarationAccepted: false,
    submittedAt: null,
    reviewedAt: null,
    rejectionReason: null,
    retryCount: 0,
  };
}

async function persist(profile: EkycProfile) {
  await secureTokenStorage.saveEkycProfile(profile.userId, JSON.stringify(profile));
  return profile;
}

function normalizeSavedProfile(user: AuthUser, saved: Partial<EkycProfile>) {
  const profile = { ...createProfile(user), ...saved, phone: user.phoneNumber };
  const legacyStep = saved.currentStep as string | undefined;

  if (profile.status === 'in_progress') {
    if (!profile.frontDocumentUri) profile.currentStep = 'document-front';
    else if (!profile.backDocumentUri) profile.currentStep = 'document-back';
    else if (!profile.ocrCompleted) profile.currentStep = 'ocr-processing';
    else if (legacyStep === 'selfie-introduction') profile.currentStep = 'selfie-capture';
    else if (!profile.selfieUri || !profile.livenessCompleted) profile.currentStep = 'selfie-capture';
    else if (legacyStep === 'personal-information' || legacyStep === 'document-type') profile.currentStep = 'review';
  }

  return profile;
}

function mockAssetUri(userId: string, side: 'front' | 'back' | 'selfie') {
  return `mock://ekyc/${userId}/${side}-${Date.now()}`;
}

const successfulQualityCheck: DocumentQualityResult = {
  documentDetected: true,
  fourCornersVisible: true,
  notBlurry: true,
  noGlare: true,
  textReadable: true,
};

export const ekycService = {
  async getEkycStatus(user: AuthUser) {
    const raw = await secureTokenStorage.getEkycProfile(user.id);
    if (!raw) return createProfile(user);

    try {
      const parsed = JSON.parse(raw) as Partial<EkycProfile>;
      if (parsed.userId !== user.id || !parsed.status) return createProfile(user);
      return normalizeSavedProfile(user, parsed);
    } catch {
      return createProfile(user);
    }
  },

  async saveEkycDraft(profile: EkycProfile, currentStep?: EkycStep) {
    await wait(180);
    return persist({
      ...profile,
      currentStep: currentStep ?? profile.currentStep,
      status: profile.status === 'not_started' ? 'in_progress' : profile.status,
    });
  },

  async uploadDocumentFront(profile: EkycProfile) {
    await wait();
    return persist({ ...profile, frontDocumentUri: mockAssetUri(profile.userId, 'front'), status: 'in_progress' });
  },

  async uploadDocumentBack(profile: EkycProfile) {
    await wait();
    return persist({ ...profile, backDocumentUri: mockAssetUri(profile.userId, 'back'), status: 'in_progress' });
  },

  async runDocumentQualityCheck() {
    await wait(600);
    return successfulQualityCheck;
  },

  async extractDocumentData(profile: EkycProfile) {
    await wait(1_000);
    // Development-only OCR fixture. A production OCR provider replaces this adapter.
    return persist({
      ...profile,
      fullName: profile.fullName || 'Nguyễn Quang Huy',
      dateOfBirth: '16/07/2000',
      gender: 'Nam',
      nationality: 'Việt Nam',
      citizenId: '079203001234',
      citizenIdIssuedDate: '12/04/2021',
      citizenIdIssuedPlace: 'Cục Cảnh sát QLHC về TTXH',
      permanentAddress: 'Phường Bến Nghé, Quận 1, Thành phố Hồ Chí Minh',
      currentAddress: profile.currentAddress || 'Phường Bến Nghé, Quận 1, Thành phố Hồ Chí Minh',
      ocrCompleted: true,
      status: 'in_progress',
    });
  },

  async submitSelfie(profile: EkycProfile) {
    await wait();
    return persist({ ...profile, selfieUri: mockAssetUri(profile.userId, 'selfie'), status: 'in_progress' });
  },

  async runLivenessCheck() {
    await wait(850);
    return true;
  },

  async submitEkyc(profile: EkycProfile) {
    await wait(900);
    return persist({
      ...profile,
      status: 'pending',
      submittedAt: new Date().toISOString(),
      currentStep: 'consent',
      rejectionReason: null,
    });
  },

  async refreshEkycStatus(profile: EkycProfile) {
    await wait(350);
    return this.getEkycStatus({
      id: profile.userId,
      fullName: profile.fullName,
      phoneNumber: profile.phone,
      verificationStatus: 'verified',
      role: 'borrower',
      ekycStatus: profile.status,
    });
  },

  async setDevelopmentStatus(profile: EkycProfile, status: Extract<EkycStatus, 'approved' | 'rejected' | 'pending'>) {
    if (!__DEV__) return profile;
    await wait(200);
    return persist({
      ...profile,
      status,
      reviewedAt: status === 'approved' || status === 'rejected' ? new Date().toISOString() : null,
      rejectionReason: status === 'rejected' ? 'Ảnh giấy tờ chưa đủ rõ. Vui lòng chụp lại trong điều kiện đủ sáng.' : null,
    });
  },

  async resetEkycFlow(user: AuthUser) {
    await secureTokenStorage.clearEkycProfile(user.id);
    return persist({ ...createProfile(user), retryCount: 1, status: 'in_progress' });
  },
};
