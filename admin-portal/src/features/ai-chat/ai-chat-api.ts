import { apiRequest } from "@/services/api-client";

export interface StaffAiChatTurn {
  role: "user" | "assistant";
  text: string;
}

export interface StaffAiChatRequest {
  messages: StaffAiChatTurn[];
  pageContext?: {
    pathname?: string;
    title?: string;
  };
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
