export type EkycStatus =
  | 'not_started'
  | 'in_progress'
  | 'submitted'
  | 'under_review'
  | 'needs_update'
  | 'pending'
  | 'approved'
  | 'rejected'
  | 'expired';

export type EkycDocumentType = 'citizen_id_chip' | 'citizen_id' | 'passport';

export type EkycStep =
  | 'introduction'
  | 'document-front'
  | 'document-back'
  | 'ocr-processing'
  | 'review'
  | 'selfie-capture'
  | 'consent';

export type EkycProfile = {
  id: string;
  userId: string;
  status: EkycStatus;
  currentStep: EkycStep;
  fullName: string;
  dateOfBirth: string;
  gender: string;
  nationality: string;
  citizenId: string;
  citizenIdIssuedDate: string;
  citizenIdIssuedPlace: string;
  permanentAddress: string;
  currentAddress: string;
  phone: string;
  documentType: EkycDocumentType;
  /** URI ảnh mặt trước vừa chụp trên thiết bị (file://) — chỉ tồn tại ngay sau capture */
  frontDocumentUri: string | null;
  /** URI ảnh mặt sau vừa chụp trên thiết bị (file://) — chỉ tồn tại ngay sau capture */
  backDocumentUri: string | null;
  /** URI ảnh selfie vừa chụp (file://) */
  selfieUri: string | null;
  /** Danh sách 3 URI ảnh selfie chụp đủ 3 bước (file://) */
  selfieUris?: string[] | null;
  /** Backend đã nhận và lưu tài liệu mặt trước */
  frontRemoteAvailable: boolean;
  /** Backend đã nhận và lưu tài liệu mặt sau */
  backRemoteAvailable: boolean;
  /** Backend đã nhận và lưu selfie */
  selfieRemoteAvailable: boolean;
  ocrCompleted: boolean;
  livenessCompleted: boolean;
  termsAccepted: boolean;
  dataProcessingAccepted: boolean;
  truthfulDeclarationAccepted: boolean;
  submittedAt: string | null;
  reviewedAt: string | null;
  rejectionReason: string | null;
  retryCount: number;
};

export type DocumentQualityResult = {
  documentDetected: boolean;
  fourCornersVisible: boolean;
  notBlurry: boolean;
  noGlare: boolean;
  textReadable: boolean;
};

export const EKYC_STEPS: EkycStep[] = [
  'introduction',
  'document-front',
  'document-back',
  'ocr-processing',
  'review',
  'selfie-capture',
  'consent',
];

export function isEkycComplete(profile: EkycProfile) {
  return Boolean(
    profile.fullName &&
      profile.dateOfBirth &&
      profile.gender &&
      profile.nationality &&
      profile.citizenId &&
      profile.citizenIdIssuedDate &&
      profile.citizenIdIssuedPlace &&
      profile.permanentAddress &&
      profile.currentAddress &&
      (profile.frontDocumentUri || profile.frontRemoteAvailable) &&
      (profile.backDocumentUri || profile.backRemoteAvailable) &&
      profile.ocrCompleted &&
      (profile.selfieUri || profile.selfieRemoteAvailable) &&
      profile.livenessCompleted,
  );
}

export function maskCitizenId(value: string) {
  return value;
}
