import { apiRequest } from "@/services/api-client";

export interface ChatReport {
  title: string;
  source: string;
  asOf: string;
  columns: string[];
  rows: (string | number | null)[][];
  links?: (string | null)[];
  chart?: number;
}

export function recheckAction(
  token: string,
  action: AiChatPendingAction,
  ids: string[],
) {
  return apiRequest<StaffAiChatResponse>(
    "/api/v1/staff/ai-chat/actions/recheck",
    {
      method: "POST",
      accessToken: token,
      body: JSON.stringify({
        kind: action.kind,
        variant: action.variant,
        ids,
        reason: action.defaultReason,
      }),
    },
  );
}

export interface ChatCitation {
  title: string;
  section: string;
  version: string;
  excerpt: string;
}

export type AiChatCardKind = "loan" | "ekyc" | "contract";
export type AiChatBadgeTone = "neutral" | "success" | "warning" | "danger";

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
  "ekyc_decision" | "loan_decision" | "loan_batch_approve";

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
  variant: "approve" | "reject";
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

export interface StaffAiChatTurn {
  role: "user" | "assistant";
  text: string;
}

export type QuickReport =
  "operations" | "risk" | "disbursement" | "repayment" | "overdue";
export interface StaffAiChatRequest {
  quickReport?: QuickReport;
  messages: StaffAiChatTurn[];
  pageContext?: {
    pathname?: string;
    title?: string;
  };
  recentEntities?: AiChatRecentEntityRef[];
}

export interface StaffAiChatResponse {
  ok: boolean;
  reply: string | null;
  model: string;
  providerCode?: string;
  providerName?: string;
  keyLabel?: string;
  latencyMs: number;
  message?: string;
  usage?: {
    promptTokens: number;
    candidatesTokens: number;
    totalTokens: number;
  };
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

export function sendStaffAiChatMessage(
  token: string,
  payload: StaffAiChatRequest,
) {
  return apiRequest<StaffAiChatResponse>("/api/v1/staff/ai-chat/message", {
    method: "POST",
    accessToken: token,
    body: JSON.stringify(payload),
  });
}

export function executeStaffAiChatAction(
  token: string,
  payload: {
    actionToken: string;
    overrideReason?: string;
    selectedIds: string[];
  },
) {
  return apiRequest<AiCopilotActionExecuteResult>(
    "/api/v1/staff/ai-chat/actions/execute",
    {
      method: "POST",
      accessToken: token,
      body: JSON.stringify(payload),
    },
  );
}

export function cancelChatAction(token: string, actionToken: string) {
  return apiRequest<{ cancelled: boolean }>(
    "/api/v1/staff/ai-chat/actions/cancel",
    {
      method: "POST",
      accessToken: token,
      body: JSON.stringify({ actionToken }),
    },
  );
}

export function rateReply(
  token: string,
  messageId: string,
  rating: "up" | "down",
) {
  return apiRequest("/api/v1/staff/ai-chat/feedback", {
    method: "POST",
    accessToken: token,
    body: JSON.stringify({ messageId, rating }),
  });
}

export function streamReply(
  token: string,
  payload: StaffAiChatRequest,
  signal: AbortSignal,
  progress: (step: string) => void,
  update: (text: string) => void,
) {
  return apiRequest<StaffAiChatResponse>(
    "/api/v1/staff/ai-chat/stream",
    {
      method: "POST",
      accessToken: token,
      body: JSON.stringify(payload),
      signal,
    },
    async (response) => {
      if (!response.body) throw new Error("Không có luồng phản hồi.");
      const reader = response.body
        .pipeThrough(new TextDecoderStream())
        .getReader();
      let buffer = "",
        text = "";
      try {
        while (true) {
          const chunk = await reader.read();
          buffer += chunk.value ?? "";
          const lines = buffer.split("\n");
          buffer = lines.pop() ?? "";
          for (const line of lines) {
            if (!line.trim()) continue;
            const event = JSON.parse(line) as {
              step?: string;
              delta?: string;
              result?: StaffAiChatResponse;
              error?: string;
            };
            if (event.error) throw new Error(event.error);
            if (event.step) {
              progress(event.step);
              text = "";
              update("");
            }
            if (typeof event.delta === "string") {
              text = event.delta ? text + event.delta : "";
              update(text);
            }
            if (event.result) return event.result;
          }
          if (chunk.done) throw new Error("Phản hồi bị gián đoạn.");
        }
      } finally {
        reader.releaseLock();
      }
    },
  );
}
