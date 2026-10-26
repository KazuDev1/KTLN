import type { EkycProfile } from '@modules/ekyc/schemas/ekyc-profile.schema';

type DirectoryEkycSource = Partial<
  Pick<
    EkycProfile,
    | 'id'
    | 'status'
    | 'documentType'
    | 'citizenIdMasked'
    | 'fullName'
    | 'dateOfBirth'
    | 'gender'
    | 'nationality'
    | 'permanentAddress'
    | 'currentAddress'
    | 'livenessResult'
    | 'submittedAt'
    | 'reviewedAt'
    | 'approvedAt'
    | 'expiredAt'
    | 'retryCount'
    | 'createdAt'
    | 'updatedAt'
  >
> & { faceMatchScore?: unknown };

export function toDirectoryNumber(value: unknown): number | null {
  if (value === null || value === undefined || value === '') return null;
  const numberValue = typeof value === 'number' ? value : Number(String(value));
  return Number.isFinite(numberValue) ? numberValue : null;
}

export function mapDirectoryEkyc(
  profile: DirectoryEkycSource | null | undefined,
) {
  if (!profile) return null;
  return {
    id: profile.id ?? null,
    status: profile.status ?? null,
    documentType: profile.documentType ?? null,
    citizenIdMasked: profile.citizenIdMasked ?? null,
    fullName: profile.fullName ?? null,
    dateOfBirth: profile.dateOfBirth ?? null,
    gender: profile.gender ?? null,
    nationality: profile.nationality ?? null,
    permanentAddress: profile.permanentAddress ?? null,
    currentAddress: profile.currentAddress ?? null,
    livenessResult: profile.livenessResult ?? null,
    faceMatchScore: toDirectoryNumber(profile.faceMatchScore),
    submittedAt: profile.submittedAt ?? null,
    reviewedAt: profile.reviewedAt ?? null,
    approvedAt: profile.approvedAt ?? null,
    expiredAt: profile.expiredAt ?? null,
    retryCount: profile.retryCount ?? 0,
    createdAt: profile.createdAt ?? null,
    updatedAt: profile.updatedAt ?? null,
  };
}
