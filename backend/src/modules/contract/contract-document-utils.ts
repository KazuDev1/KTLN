import { createHash } from 'crypto';
import { Contract } from './schemas/contract.schema';

export type ApplicationContractResponse = {
  documentHash: string;
  documentMimeType: string;
  documentUrl: string;
  generatedAt: Date;
  id: string;
  loanId: string;
  previewFingerprint: string;
  signatureMethod: Contract['signatureMethod'];
  signedAt: Date | null;
  signedByUserId: string | null;
  signatureHash: string | null;
  signatureReference: string | null;
  signedContractHash: string | null;
  signedContractVersion: number | null;
  smartCaTransactionId: string | null;
  smartCaProviderTransactionId: string | null;
  smartCaCertificateStatus: Contract['smartCaCertificateStatus'];
  status: 'PENDING' | 'ACTIVE';
  version: number;
};

export const canonicalize = (value: unknown): unknown => {
  if (value instanceof Date) return value.toISOString();
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, item]) => [key, canonicalize(item)]),
    );
  }
  return value;
};

export const stableHash = (value: unknown) =>
  createHash('sha256')
    .update(JSON.stringify(canonicalize(value)))
    .digest('hex');

/**
 * Bumped whenever the contract PDF template changes so stored contracts
 * regenerate as a new version instead of serving the outdated layout.
 */
export const CONTRACT_TEMPLATE_VERSION = 2;

export const SMART_CA_MAX_PDF_BYTES = 10 * 1024 * 1024;

export const SMART_CA_MAX_SIGNED_PDF_BYTES = 15 * 1024 * 1024;
