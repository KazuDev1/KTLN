import { AuthUser } from '@/features/auth/types/auth.types';
import { authenticatedRequest } from '@/services/api/authenticated-request';
import { EkycProfile, EkycStep } from '@/features/ekyc/types/ekyc.types';
import * as ImagePicker from 'expo-image-picker';

type ApiEnvelope<T> = { data?: T; error?: { code?: string } | string; success?: boolean };
type ApiProfile = {
  citizenId?: string | null;
  currentAddress?: string | null;
  dateOfBirth?: string | null;
  fullName?: string | null;
  gender?: string | null;
  issueDate?: string | null;
  issuePlace?: string | null;
  nationality?: string | null;
  permanentAddress?: string | null;
  rejectionReason?: string | null;
  status: string;
};

function emptyProfile(user: AuthUser): EkycProfile {
  return {
    backDocumentUri: null,
    citizenId: '',
    citizenIdIssuedDate: '',
    citizenIdIssuedPlace: '',
    currentAddress: '',
    currentStep: 'introduction',
    dataProcessingAccepted: false,
    dateOfBirth: '',
    documentType: 'citizen_id_chip',
    frontDocumentUri: null,
    fullName: user.fullName,
    gender: '',
    id: user.id,
    livenessCompleted: false,
    nationality: '',
    ocrCompleted: false,
    permanentAddress: '',
    phone: user.phoneNumber,
    rejectionReason: null,
    retryCount: 0,
    reviewedAt: null,
    selfieUri: null,
    status: 'not_started',
    submittedAt: null,
    termsAccepted: false,
    truthfulDeclarationAccepted: false,
    userId: user.id,
  };
}

function mapStatus(status: string): EkycProfile['status'] {
  const normalized = status.toLowerCase();
  if (['manual_review', 'under_review'].includes(normalized)) return 'pending';
  if (normalized === 'needs_update') return 'needs_update';
  if (['not_started', 'in_progress', 'submitted', 'pending', 'approved', 'rejected', 'expired'].includes(normalized)) return normalized as EkycProfile['status'];
  return 'not_started';
}

function toIso(value: string | null | undefined): string { return value ? new Date(value).toISOString().slice(0, 10) : ''; }

function mergeApiProfile(user: AuthUser, source: ApiProfile, current?: EkycProfile): EkycProfile {
  const base = current ?? emptyProfile(user);
  const status = mapStatus(source.status);
  return {
    ...base,
    citizenId: source.citizenId ?? '',
    citizenIdIssuedDate: toIso(source.issueDate),
    citizenIdIssuedPlace: source.issuePlace ?? '',
    currentAddress: source.currentAddress ?? '',
    fullName: source.fullName ?? base.fullName,
    gender: source.gender ?? '',
    nationality: source.nationality ?? '',
    permanentAddress: source.permanentAddress ?? '',
    rejectionReason: source.rejectionReason ?? null,
    status,
    dateOfBirth: toIso(source.dateOfBirth),
    ocrCompleted: Boolean(source.fullName && source.citizenId),
  };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await authenticatedRequest(path, init);
  const payload = (await response.json().catch(() => ({}))) as ApiEnvelope<T>;
  if (!response.ok || payload.success === false) throw new Error(typeof payload.error === 'string' ? payload.error : payload.error?.code ?? 'EKYC_REQUEST_FAILED');
  return (payload.data ?? payload) as T;
}

async function captureAndUpload(path: string): Promise<string> {
  const permission = await ImagePicker.requestCameraPermissionsAsync();
  if (!permission.granted) throw new Error('CAMERA_PERMISSION_DENIED');
  const result = await ImagePicker.launchCameraAsync({
    allowsEditing: false,
    cameraType: ImagePicker.CameraType.back,
    mediaTypes: ['images'],
    quality: 0.85,
  });
  if (result.canceled || !result.assets[0]) throw new Error('EKYC_CAPTURE_CANCELLED');
  const asset = result.assets[0];
  const form = new FormData();
  form.append('file', {
    name: asset.fileName ?? 'ekyc.jpg',
    type: asset.mimeType ?? 'image/jpeg',
    uri: asset.uri,
  } as never);
  await request(path, { body: form, method: 'POST' });
  return asset.uri;
}

async function profileFor(user: AuthUser, current?: EkycProfile): Promise<EkycProfile> {
  try {
    return mergeApiProfile(user, await request<ApiProfile>('/api/v1/ekyc/profile'), current);
  } catch (error) {
    if (error instanceof Error && error.message === 'EKYC_SESSION_NOT_FOUND') {
      await request('/api/v1/ekyc/sessions', { method: 'POST' });
      return mergeApiProfile(user, await request<ApiProfile>('/api/v1/ekyc/profile'), current);
    }
    throw error;
  }
}

export const ekycService = {
  getEkycStatus: (user: AuthUser) => profileFor(user),
  async saveEkycDraft(profile: EkycProfile, currentStep?: EkycStep) {
    if (profile.ocrCompleted && currentStep === 'selfie-capture') {
      await request('/api/v1/ekyc/profile', {
        body: JSON.stringify({
          correctionReason: 'User confirmed or corrected OCR information',
          currentAddress: profile.currentAddress,
          dateOfBirth: profile.dateOfBirth,
          fullName: profile.fullName,
          permanentAddress: profile.permanentAddress,
        }),
        method: 'PUT',
      });
    }
    return { ...profile, currentStep: currentStep ?? profile.currentStep };
  },
  async uploadDocumentFront(profile: EkycProfile): Promise<EkycProfile> { return { ...profile, frontDocumentUri: await captureAndUpload('/api/v1/ekyc/documents/front') }; },
  async uploadDocumentBack(profile: EkycProfile): Promise<EkycProfile> { return { ...profile, backDocumentUri: await captureAndUpload('/api/v1/ekyc/documents/back') }; },
  async extractDocumentData(profile: EkycProfile) { return mergeApiProfile({ id: profile.userId, fullName: profile.fullName, phoneNumber: profile.phone, verificationStatus: 'verified', role: 'borrower', ekycStatus: profile.status }, await request<ApiProfile>('/api/v1/ekyc/ocr', { method: 'POST' }), profile); },
  async submitSelfie(profile: EkycProfile): Promise<EkycProfile> { return { ...profile, selfieUri: await captureAndUpload('/api/v1/ekyc/selfie') }; },
  async submitEkyc(profile: EkycProfile) {
    await request('/api/v1/ekyc/consent', { body: JSON.stringify({ accepted: true }), method: 'POST' });
    const result = await request<{ status: string }>('/api/v1/ekyc/submit', { method: 'POST' });
    return { ...profile, currentStep: 'consent' as const, status: mapStatus(result.status), submittedAt: new Date().toISOString() };
  },
  async refreshEkycStatus(profile: EkycProfile) {
    const status = await request<{ status: string }>('/api/v1/ekyc/refresh-status', { method: 'POST' });
    return { ...profile, status: mapStatus(status.status) };
  },
  async resetEkycFlow(user: AuthUser) {
    await request('/api/v1/ekyc/retry', { method: 'POST' });
    return profileFor(user);
  },
};
