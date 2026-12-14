import type { ChatCitation, ChatReport } from './ai-copilot.types';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import type {
  AiChatBadgeTone,
  AiChatEntityCard,
  AiChatPendingAction,
  AiChatPendingActionKind,
  AiChatRecentEntityRef,
} from './ai-copilot.types';

export const ACTION_TOKEN_TTL_MS = 5 * 60_000;

export const MIN_EKYC_FACE_MATCH_SCORE = 85;

// Expiry values from OCR are calendar dates stored as UTC midnight.
export function vietnamDateStart() {
  return Math.floor((Date.now() + 7 * 3600000) / 86400000) * 86400000;
}

export const DEFAULT_EKYC_APPROVE_REASON =
  'Hồ sơ eKYC hợp lệ, xác thực khuôn mặt và sinh trắc học đạt chuẩn.';

export interface CopilotExecutionContext {
  user: AuthenticatedUser;
  recentEntities: AiChatRecentEntityRef[];
  cards: AiChatEntityCard[];
  pendingActions: AiChatPendingAction[];
  reports: ChatReport[];
  citations: ChatCitation[];
  progress?: (step: string) => void;
  toolSteps: string[];
  ekycSnapshot?: string[];
  loanSnapshot?: string[];
  route?: string;
  filters?: URLSearchParams;
}

export interface EkycReadinessAssessment {
  readyToApprove: boolean;
  reasons: string[];
  faceMatchScore: number | null;
  livenessPassed: boolean;
  notExpired: boolean;
  lockedByOther: boolean;
}

export type StoredActionPayload =
  | {
      kind: 'ekyc_decision';
      action: 'APPROVE' | 'REJECT';
      reason: string;
      items: Array<{ profileId: string; expectedVersion: number }>;
    }
  | {
      kind: 'loan_decision';
      loanId: string;
      action: 'APPROVE' | 'REJECT';
      reason?: string;
    }
  | {
      kind: 'loan_batch_approve';
      loanIds: string[];
      policyVersion: string;
    };

export interface StoredPendingAction {
  actionToken: string;
  actorUserId: string;
  kind: AiChatPendingActionKind;
  expiresAt: number;
  payload: StoredActionPayload;
}

export const TOOL_LABELS: Record<string, string> = {
  staff_report: 'Phân tích số liệu PERA',
  search_handbook: 'Tra cứu tài liệu nội bộ',
  get_high_risk_loans: 'Hồ sơ vay & rủi ro',
  get_loan_detail: 'Chi tiết khoản vay',
  list_contracts_status: 'Trạng thái hợp đồng',
  list_pending_ekyc: 'Hồ sơ eKYC chờ duyệt',
  preview_auto_approval_loans: 'Kiểm tra lô đạt chuẩn tự duyệt',
  propose_ekyc_decision: 'Đề xuất xử lý eKYC',
  propose_loan_decision: 'Đề xuất duyệt/từ chối vay',
  propose_approve_loan_batch: 'Đề xuất duyệt lô khoản vay',
};

export function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

export function toFiniteNumber(value: unknown): number | null {
  if (value === null || value === undefined) return null;
  if (typeof value === 'number') {
    return Number.isFinite(value) ? value : null;
  }
  if (typeof value === 'string') {
    const parsed = Number(value);
    return Number.isFinite(parsed) ? parsed : null;
  }
  if (
    typeof value === 'object' &&
    value.toString !== Object.prototype.toString
  ) {
    const parsed = Number((value as { toString: () => string }).toString());
    return Number.isFinite(parsed) ? parsed : null;
  }
  return null;
}

export function formatVnd(amount: number | null): string {
  if (amount === null) return '—';
  return `${Math.round(amount).toLocaleString('vi-VN')} đ`;
}

export function riskTone(
  riskLevel: string | null | undefined,
): AiChatBadgeTone {
  switch (String(riskLevel ?? '').toUpperCase()) {
    case 'CRITICAL':
    case 'HIGH':
      return 'danger';
    case 'MEDIUM':
      return 'warning';
    case 'LOW':
      return 'success';
    default:
      return 'neutral';
  }
}

export function contractStatusTone(
  status: string | null | undefined,
): AiChatBadgeTone {
  switch (String(status ?? '').toUpperCase()) {
    case 'ACTIVE':
    case 'COMPLETED':
      return 'success';
    case 'PENDING':
      return 'warning';
    case 'REJECTED':
    case 'CANCELLED':
    case 'TERMINATED':
      return 'danger';
    default:
      return 'neutral';
  }
}
