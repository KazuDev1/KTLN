/**
 * Centralized semantic status badge styling aligned with Phase 1 shadcn tokens.
 * Preserves backend enum values while normalizing light/dark readable pill tones.
 */
export type StatusTone = "success" | "warning" | "danger" | "info" | "neutral";

const TONE_CLASSES: Record<StatusTone, string> = {
  success:
    "border-emerald-500/25 bg-emerald-500/10 text-emerald-700 dark:text-emerald-400",
  warning:
    "border-amber-500/25 bg-amber-500/10 text-amber-700 dark:text-amber-400",
  danger:
    "border-destructive/25 bg-destructive/10 text-destructive",
  info:
    "border-primary/25 bg-primary/10 text-primary",
  neutral:
    "border-border bg-muted text-muted-foreground",
};

const SUCCESS_STATUSES = new Set([
  "ACTIVE",
  "APPROVED",
  "COMPLETED",
  "SIGNED",
  "DISBURSED",
  "PAID",
  "REPAID",
  "SETTLED",
  "VERIFIED",
  "SYNCED",
  "SUCCESS",
  "GOOD",
  "VERY_GOOD",
  "EXCELLENT",
  "LOW",
]);

const WARNING_STATUSES = new Set([
  "PENDING",
  "PENDING_REGISTRATION",
  "PENDING_SIGNATURE",
  "SUBMITTED",
  "UNDER_REVIEW",
  "MANUAL_REVIEW",
  "IN_PROGRESS",
  "PROCESSING",
  "NEEDS_UPDATE",
  "FUNDING",
  "FUNDED",
  "PARTIALLY_PAID",
  "RESCHEDULED",
  "WAITING_INVESTOR",
  "FAIR",
  "AVERAGE",
  "MEDIUM",
]);

const DANGER_STATUSES = new Set([
  "REJECTED",
  "FAILED",
  "EXPIRED",
  "CANCELLED",
  "DISABLED",
  "SUSPENDED",
  "LOCKED",
  "OVERDUE",
  "DEFAULTED",
  "VOIDED",
  "REVOKED",
  "POOR",
  "HIGH",
  "CRITICAL",
]);

const INFO_STATUSES = new Set([
  "OPEN",
  "DRAFT",
  "INFO",
  "CREATED",
  "READY",
  "AVAILABLE",
]);

export function resolveStatusTone(value: string | null | undefined): StatusTone {
  if (!value) return "neutral";
  const normalized = value.trim().toUpperCase();
  if (SUCCESS_STATUSES.has(normalized)) return "success";
  if (WARNING_STATUSES.has(normalized)) return "warning";
  if (DANGER_STATUSES.has(normalized)) return "danger";
  if (INFO_STATUSES.has(normalized)) return "info";
  return "neutral";
}

export function semanticBadgeClass(
  value: string | null | undefined,
  explicitTone?: StatusTone,
): string {
  const tone = explicitTone ?? resolveStatusTone(value);
  return TONE_CLASSES[tone];
}
