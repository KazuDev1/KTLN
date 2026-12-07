import { trackTemporaryCapture } from '@/features/ekyc/utils/temporary-capture-files';
import { secureTokenStorage } from '@/services/storage/secure-token-storage';
import { AuthUser } from '@/features/auth/types/auth.types';
import { authenticatedRequest } from '@/services/api/authenticated-request';
import { EkycProfile, EkycStep } from '@/features/ekyc/types/ekyc.types';
import { useEkycStore } from '@/features/ekyc/stores/ekyc.store';
import * as ImagePicker from 'expo-image-picker';

type ApiEnvelope<T> = { data?: T; error?: { code?: string } | string; success?: boolean };
export type LivenessResult = {
  faceMatchScore: number;
  faceMatched?: boolean;
  failureReasons?: string[];
  failedImageIndices?: number[];
  livenessPassed?: boolean;
  passed?: boolean;
  verificationStatus?: 'failed' | 'success';
};
export type SelfieSubmission = { profile: EkycProfile; result: LivenessResult };

type ApiProfile = {
  approvedAt?: string | null;
  citizenId?: string | null;
  currentAddress?: string | null;
  dateOfBirth?: string | null;
  fullName?: string | null;
  gender?: string | null;
  hasFrontDocument?: boolean;
  hasBackDocument?: boolean;
  hasSelfieDocument?: boolean;
  issueDate?: string | null;
  issuePlace?: string | null;
  nationality?: string | null;
  permanentAddress?: string | null;
  rejectionReason?: string | null;
  livenessPassed?: boolean;
  status: string;
};

/** The server response is the only authority for completing face verification. */
export function isLivenessVerified(result: LivenessResult): boolean {
  return (
    result.verificationStatus === 'success' &&
    result.passed === true &&
    result.livenessPassed === true &&
    result.faceMatched === true
  );
}

function emptyProfile(user: AuthUser): EkycProfile {
  return {
    approvedAt: null,
    backDocumentUri: null,
    backRemoteAvailable: false,
    citizenId: '',
    citizenIdIssuedDate: '',
    citizenIdIssuedPlace: '',
    currentAddress: '',
    currentStep: 'introduction',
    dataProcessingAccepted: false,
    dateOfBirth: '',
    documentType: 'citizen_id_chip',
    frontDocumentUri: null,
    frontRemoteAvailable: false,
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
    selfieRemoteAvailable: false,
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
  if (['approved', 'verified'].includes(normalized)) return 'approved';
  if (['rejected', 'failed', 'needs_update'].includes(normalized)) return 'rejected';
  if (['submitted', 'under_review', 'pending_review'].includes(normalized)) return 'pending_review';
  if (normalized === 'expired') return 'expired';
  if (normalized === 'in_progress') return 'in_progress';
  return 'not_started';
}

function toIso(value: string | null | undefined): string {
  return value ? new Date(value).toISOString().slice(0, 10) : '';
}

function mergeApiProfile(user: AuthUser, source: ApiProfile, current?: EkycProfile): EkycProfile {
  // A profile in the in-memory store belongs to one account only. Never carry
  // local document URIs or completion flags into a newly authenticated user.
  const base = current?.userId === user.id ? current : emptyProfile(user);
  const status = mapStatus(source.status);

  const cleanCitizenId = (val?: string | null) => {
    if (!val) return '';
    return String(val).replace(/\s+/g, '');
  };

  const rawCitizenId =
    source.citizenId !== undefined && source.citizenId !== null && String(source.citizenId).trim() !== ''
      ? String(source.citizenId).trim()
      : base.citizenId;

  const citizenId = cleanCitizenId(rawCitizenId);

  const fullName =
    source.fullName !== undefined && source.fullName !== null && String(source.fullName).trim() !== ''
      ? String(source.fullName).trim()
      : base.fullName;

  const permanentAddress =
    source.permanentAddress !== undefined && source.permanentAddress !== null && String(source.permanentAddress).trim() !== ''
      ? String(source.permanentAddress).trim()
      : base.permanentAddress;

  const currentAddress =
    source.currentAddress !== undefined && source.currentAddress !== null && String(source.currentAddress).trim() !== ''
      ? String(source.currentAddress).trim()
      : base.currentAddress;

  const gender =
    source.gender !== undefined && source.gender !== null && String(source.gender).trim() !== ''
      ? String(source.gender).trim()
      : base.gender;

  const nationality =
    source.nationality !== undefined && source.nationality !== null && String(source.nationality).trim() !== ''
      ? String(source.nationality).trim()
      : base.nationality;

  const dateOfBirth = toIso(source.dateOfBirth) || base.dateOfBirth;
  const issueDate = toIso(source.issueDate) || base.citizenIdIssuedDate;
  const issuePlace = source.issuePlace ?? base.citizenIdIssuedPlace;

  // Preserve local URIs (file://) — these are authoritative for display right after capture.
  // Remote availability flags come from server and are NOT overridden by local state.
  return {
    ...base,
    // Local URIs stay as-is; they will be cleared only when user explicitly retakes or logs out.
    backDocumentUri: base.backDocumentUri,
    frontDocumentUri: base.frontDocumentUri,
    selfieUri: base.selfieUri,
    // Remote availability — retain previous truth if not explicitly provided in response
    backRemoteAvailable: source.hasBackDocument !== undefined ? source.hasBackDocument === true : base.backRemoteAvailable,
    frontRemoteAvailable: source.hasFrontDocument !== undefined ? source.hasFrontDocument === true : base.frontRemoteAvailable,
    selfieRemoteAvailable: source.hasSelfieDocument !== undefined ? source.hasSelfieDocument === true : base.selfieRemoteAvailable,
    // Uploaded selfie files are not evidence of a completed face verification.
    livenessCompleted: source.livenessPassed !== undefined ? source.livenessPassed === true : base.livenessCompleted,
    // Text data from server - preserve base values if not in source
    approvedAt: source.approvedAt ?? base.approvedAt,
    citizenId,
    citizenIdIssuedDate: issueDate,
    citizenIdIssuedPlace: issuePlace,
    currentAddress,
    fullName,
    gender,
    nationality,
    ocrCompleted: Boolean(fullName && citizenId),
    permanentAddress,
    rejectionReason: source.rejectionReason ?? base.rejectionReason,
    status: status || base.status,
    dateOfBirth,
  };
}

async function request<T>(path: string, init?: RequestInit): Promise<T> {
  const response = await authenticatedRequest(path, init);
  const payload = (await response.json().catch(() => ({}))) as ApiEnvelope<T>;
  if (!response.ok || payload.success === false)
    throw new Error(
      typeof payload.error === 'string' ? payload.error : payload.error?.code ?? 'EKYC_REQUEST_FAILED',
    );
  return (payload.data ?? payload) as T;
}

function requestForSession(revision: number): typeof request {
  return async <T>(path: string, init?: RequestInit) => {
    if (secureTokenStorage.getSessionRevision() !== revision) throw new Error('AUTH_SESSION_CHANGED');
    const result = await request<T>(path, init);
    if (secureTokenStorage.getSessionRevision() !== revision) throw new Error('AUTH_SESSION_CHANGED');
    return result;
  };
}

function normalizeMimeType(mime?: string | null): 'image/jpeg' | 'image/png' | 'image/webp' {
  if (mime === 'image/png') return 'image/png';
  if (mime === 'image/webp') return 'image/webp';
  return 'image/jpeg';
}

async function captureAndUpload(path: string, source: 'camera' | 'gallery', revision: number): Promise<string> {
  const request = requestForSession(revision);
  let result;
  if (source === 'camera') {
    const permission = await ImagePicker.requestCameraPermissionsAsync();
    if (!permission.granted) throw new Error('CAMERA_PERMISSION_DENIED');
    result = await ImagePicker.launchCameraAsync({
      allowsEditing: false,
      base64: true,
      quality: 0.85,
    });
  } else {
    const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
    if (!permission.granted) throw new Error('GALLERY_PERMISSION_DENIED');
    result = await ImagePicker.launchImageLibraryAsync({
      allowsEditing: false,
      base64: true,
      mediaTypes: ['images'],
      quality: 0.85,
    });
  }
  if (result.canceled || !result.assets[0]) throw new Error('EKYC_CAPTURE_CANCELLED');
  const asset = result.assets[0];
  if (!trackTemporaryCapture(asset.uri, revision)) throw new Error('AUTH_SESSION_CHANGED');
  const side = path.endsWith('/front') ? 'front' : 'back';

  const uploadBase64 = async (b64Data: string) => {
    const mimeType = normalizeMimeType(asset.mimeType);
    const upload = () => request(`/api/v1/ekyc/documents/${side}/base64`, {
      body: JSON.stringify({ image: b64Data, mimeType }),
      method: 'POST',
    });

    try {
      await upload();
    } catch (error) {
      if (!(error instanceof Error) || error.message !== 'EKYC_SESSION_NOT_FOUND') {
        throw error;
      }
      await request('/api/v1/ekyc/sessions', { method: 'POST' });
      await upload();
    }
  };

  // 1. Ưu tiên upload JSON Base64 trực tiếp khi có base64 (tránh hoàn toàn lỗi Unsupported FormDataPart trên Android)
  if (asset.base64) {
    try {
      await uploadBase64(asset.base64);
      return asset.uri;
    } catch {
      // The multipart fallback below handles this failed Base64 attempt.
    }
  }

  // 2. Fallback sang multipart nếu không có base64 hoặc base64 gặp lỗi
  const form = new FormData();
  try {
    const fileResponse = await fetch(asset.uri);
    const sourceBlob = await fileResponse.blob();
    const blob = sourceBlob.type === 'image/jpeg'
      ? sourceBlob
      : new Blob([sourceBlob], { type: 'image/jpeg' });
    form.append('file', blob, asset.fileName ?? `${side}.jpg`);
  } catch {
    form.append('file', {
      name: asset.fileName ?? 'ekyc.jpg',
      type: asset.mimeType ?? 'image/jpeg',
      uri: asset.uri,
    } as never);
  }

  try {
    await request(path, { body: form, method: 'POST' });
  } catch (error) {
    if (error instanceof Error && error.message === 'EKYC_SESSION_NOT_FOUND') {
      await request('/api/v1/ekyc/sessions', { method: 'POST' });
      await request(path, { body: form, method: 'POST' });
    } else if (asset.base64) {
      await uploadBase64(asset.base64);
    } else {
      throw error;
    }
  }
  return asset.uri;
}

async function profileFor(user: AuthUser, current?: EkycProfile): Promise<EkycProfile> {
  const request = requestForSession(secureTokenStorage.getSessionRevision());
  const stored = current ?? useEkycStore.getState().profile ?? undefined;
  const existing = stored?.userId === user.id ? stored : undefined;
  try {
    return mergeApiProfile(user, await request<ApiProfile>('/api/v1/ekyc/profile'), existing);
  } catch (error) {
    if (error instanceof Error && error.message === 'EKYC_SESSION_NOT_FOUND') {
      await request('/api/v1/ekyc/sessions', { method: 'POST' });
      return mergeApiProfile(user, await request<ApiProfile>('/api/v1/ekyc/profile'), existing);
    }
    throw error;
  }
}

/**
 * Returns the API path to stream a document image through the backend.
 * The caller should use authenticatedRequest() to fetch binary data.
 */
export function getDocumentStreamPath(side: 'front' | 'back' | 'selfie'): string {
  return `/api/v1/ekyc/documents/${side}/content`;
}

async function uploadImageUris(path: string, uris: string[], send: typeof request): Promise<LivenessResult> {
  const form = new FormData();
  try {
    for (const [index, uri] of uris.entries()) {
      // Expo Camera returns file:// URIs. Converting them to Blobs avoids an
      // Android native-fetch failure that can occur with URI object parts.
      const fileResponse = await fetch(uri);
      if (!fileResponse.ok) throw new Error(`SELFIE_FILE_UNREADABLE_${index + 1}`);
      const source = await fileResponse.blob();
      const blob = source.type === 'image/jpeg'
        ? source
        : new Blob([source], { type: 'image/jpeg' });
      form.append('file', blob, `selfie_${index + 1}.jpg`);
    }
  } catch (error) {
    throw error;
  }
  try {
    const result = await send<LivenessResult>(path, { body: form, method: 'POST' });
    return result;
  } catch (error) {
    if (error instanceof Error && error.message === 'EKYC_SESSION_NOT_FOUND') {
      await send('/api/v1/ekyc/sessions', { method: 'POST' });
      const result = await send<LivenessResult>(path, { body: form, method: 'POST' });
      return result;
    }
    throw error;
  }
}

async function uploadSelfieBase64(images: string[], send: typeof request): Promise<LivenessResult> {
  const submit = () => send<LivenessResult>('/api/v1/ekyc/selfie/base64', {
    body: JSON.stringify({ images }),
    method: 'POST',
  });

  try {
    return await submit();
  } catch (error) {
    if (!(error instanceof Error) || error.message !== 'EKYC_SESSION_NOT_FOUND') {
      throw error;
    }

    // Sessions expire after a short period. Create a fresh session, then the
    // backend safely reuses the account's stored front CCCD for face matching.
    await send('/api/v1/ekyc/sessions', { method: 'POST' });
    return submit();
  }
}

export const ekycService = {
  getEkycStatus: (user: AuthUser) => profileFor(user),

  async saveEkycDraft(profile: EkycProfile, currentStep?: EkycStep) {
    const request = requestForSession(secureTokenStorage.getSessionRevision());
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
    const updated = { ...profile, currentStep: currentStep ?? profile.currentStep };
    useEkycStore.getState().setProfile(updated);
    return updated;
  },

  async uploadDocumentFront(profile: EkycProfile, source: 'camera' | 'gallery' = 'camera'): Promise<EkycProfile> {
    const revision = secureTokenStorage.getSessionRevision();
    const uri = await captureAndUpload('/api/v1/ekyc/documents/front', source, revision);
    if (revision !== secureTokenStorage.getSessionRevision()) throw new Error('AUTH_SESSION_CHANGED');
    // Store local URI for immediate display; mark remote as available after successful upload
    const updated: EkycProfile = { ...profile, frontDocumentUri: uri, frontRemoteAvailable: true };
    useEkycStore.getState().setProfile(updated);
    return updated;
  },

  async uploadDocumentBack(profile: EkycProfile, source: 'camera' | 'gallery' = 'camera'): Promise<EkycProfile> {
    const revision = secureTokenStorage.getSessionRevision();
    const uri = await captureAndUpload('/api/v1/ekyc/documents/back', source, revision);
    if (revision !== secureTokenStorage.getSessionRevision()) throw new Error('AUTH_SESSION_CHANGED');
    const updated: EkycProfile = { ...profile, backDocumentUri: uri, backRemoteAvailable: true };
    useEkycStore.getState().setProfile(updated);
    return updated;
  },

  async extractFrontOcr(profile: EkycProfile) {
    return mergeApiProfile(
      { id: profile.userId, fullName: profile.fullName, phoneNumber: profile.phone, verificationStatus: 'verified', role: 'borrower', ekycStatus: profile.status },
      await request<ApiProfile>('/api/v1/ekyc/ocr/front', { method: 'POST' }),
      profile,
    );
  },

  async extractBackOcr(profile: EkycProfile) {
    return mergeApiProfile(
      { id: profile.userId, fullName: profile.fullName, phoneNumber: profile.phone, verificationStatus: 'verified', role: 'borrower', ekycStatus: profile.status },
      await request<ApiProfile>('/api/v1/ekyc/ocr/back', { method: 'POST' }),
      profile,
    );
  },

  async extractDocumentData(profile: EkycProfile, { requireFreshIdentity = false } = {}) {
    const result = await request<ApiProfile>('/api/v1/ekyc/ocr', { method: 'POST' });
    if (requireFreshIdentity && (!result.fullName?.trim() || !/^\d{12}$/.test(result.citizenId?.trim() ?? ''))) {
      throw new Error('Chưa đọc được họ tên hoặc số CCCD từ ảnh. Vui lòng kiểm tra hai ảnh và thử lại.');
    }
    return mergeApiProfile(
      { id: profile.userId, fullName: profile.fullName, phoneNumber: profile.phone, verificationStatus: 'verified', role: 'borrower', ekycStatus: profile.status },
      result,
      profile,
    );
  },

  async submitSelfie(profile: EkycProfile, selfieBase64?: string[]): Promise<SelfieSubmission> {
    const uris = profile.selfieUris?.length
      ? profile.selfieUris
      : profile.selfieUri
        ? [profile.selfieUri]
        : [];
    if (!uris.length) throw new Error('EKYC_SELFIE_REQUIRED');
    const revision = secureTokenStorage.getSessionRevision();
    const request = requestForSession(revision);
    const result = selfieBase64?.length === uris.length
      ? await uploadSelfieBase64(selfieBase64, request)
      : await uploadImageUris('/api/v1/ekyc/selfie', uris, request);
    if (revision !== secureTokenStorage.getSessionRevision()) throw new Error('AUTH_SESSION_CHANGED');
    const updated: EkycProfile = {
      ...profile,
      livenessCompleted: isLivenessVerified(result),
      selfieUri: uris[0],
      selfieRemoteAvailable: true,
    };
    useEkycStore.getState().setProfile(updated);
    return { profile: updated, result };
  },

  async submitEkyc(profile: EkycProfile) {
    const doSubmit = async () => {
      await request('/api/v1/ekyc/consent', { body: JSON.stringify({ accepted: true }), method: 'POST' });
      return await request<{ status: string }>('/api/v1/ekyc/submit', { method: 'POST' });
    };

    let result: { status: string };
    try {
      result = await doSubmit();
    } catch (error: unknown) {
      const msg = error instanceof Error ? error.message : String(error);
      if (msg.includes('EKYC_SESSION_NOT_FOUND') || msg.includes('phiên eKYC') || msg.includes('404')) {
        await request('/api/v1/ekyc/sessions', { method: 'POST' });
        result = await doSubmit();
      } else {
        throw error;
      }
    }

    const finalStatus = mapStatus(result.status);
    const nowIso = new Date().toISOString();

    return {
      ...profile,
      approvedAt: finalStatus === 'approved' ? nowIso : profile.approvedAt,
      currentStep: 'consent' as const,
      status: finalStatus,
      submittedAt: nowIso,
    };
  },

  async refreshEkycStatus(profile: EkycProfile) {
    const status = await request<{ approvedAt?: string | null; status: string }>(
      '/api/v1/ekyc/refresh-status',
      { method: 'POST' },
    );
    return {
      ...profile,
      approvedAt: status.approvedAt ?? profile.approvedAt,
      status: mapStatus(status.status),
    };
  },

  async resetEkycFlow(user: AuthUser) {
    await request('/api/v1/ekyc/retry', { method: 'POST' });
    return profileFor(user);
  },
};
