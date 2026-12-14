import type { GeminiTokenUsage } from '@modules/system-settings/ai-assistant-settings.service';

export interface ChatReport {
  title: string;
  source: string;
  asOf: string;
  columns: string[];
  rows: (string | number | null)[][];
  links?: (string | null)[];
  chart?: number;
}

export interface ChatCitation {
  title: string;
  section: string;
  version: string;
  excerpt: string;
}

export type AiChatCardKind = 'loan' | 'ekyc' | 'contract';
export type AiChatBadgeTone = 'neutral' | 'success' | 'warning' | 'danger';

export interface AiChatEntityBadge {
  label: string;
  tone?: AiChatBadgeTone;
}

export interface AiChatEntityCard {
  kind: AiChatCardKind;
  id: string;
  referenceCode?: string;
  title: string;
  subtitle?: string;
  href: string;
  badges: AiChatEntityBadge[];
}

export type AiChatPendingActionKind =
  'ekyc_decision' | 'loan_decision' | 'loan_batch_approve';

export interface AiChatPendingActionTarget {
  id: string;
  label: string;
  subtitle?: string;
  href?: string;
  badges?: AiChatEntityBadge[];
}

export interface AiChatPendingAction {
  actionToken: string;
  kind: AiChatPendingActionKind;
  title: string;
  summary: string;
  variant: 'approve' | 'reject';
  targetCount: number;
  targets: AiChatPendingActionTarget[];
  requiresReason: boolean;
  defaultReason?: string;
  expiresAt: string;
}

export interface AiChatRecentEntityRef {
  kind: AiChatCardKind;
  id: string;
  referenceCode?: string;
  label?: string;
}

export interface AiChatTurnInput {
  role: 'user' | 'assistant';
  text: string;
}

export interface AiChatPageContext {
  pathname?: string;
  title?: string;
}

export interface AiChatRequestInput {
  quickReport?: string;
  messages: AiChatTurnInput[];
  pageContext?: AiChatPageContext;
  recentEntities?: AiChatRecentEntityRef[];
}

export interface AiChatResult {
  ok: boolean;
  reply: string | null;
  model: string;
  providerCode?: string;
  providerName?: string;
  keyLabel?: string;
  latencyMs: number;
  message?: string;
  usage?: GeminiTokenUsage;
  reports?: ChatReport[];
  citations?: ChatCitation[];
  toolSteps?: string[];
  cards?: AiChatEntityCard[];
  pendingActions?: AiChatPendingAction[];
}

export interface AiCopilotActionExecuteResult {
  ok: boolean;
  kind: AiChatPendingActionKind;
  executedAt: string;
  summary: string;
  succeededIds: string[];
  failedItems: Array<{ id: string; message: string }>;
}
