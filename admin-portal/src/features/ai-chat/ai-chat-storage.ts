export interface ChatHistoryEntry {
  id: string;
  role: "user" | "assistant";
  text: string;
  isError?: boolean;
  retryPrompt?: string;
}

export const AI_CHAT_WELCOME_MESSAGE: ChatHistoryEntry = {
  id: "welcome",
  role: "assistant",
  text: "Xin chào! Mình là **PERA AI**. Bạn cần tra cứu số liệu vận hành, chính sách tín dụng hay giải đáp nghiệp vụ khoản vay hôm nay?",
};

// shortcut: stored in browser localStorage per userId; move to MongoDB if cross-device sync is needed.
const STORAGE_KEY_PREFIX = "pera-admin-ai-chat:v1:";
const MAX_STORED_MESSAGES = 40;

export function getAiChatStorageKey(userId: string): string {
  return `${STORAGE_KEY_PREFIX}${userId}`;
}

export function loadAiChatHistory(
  userId: string,
  storage: Pick<Storage, "getItem"> | undefined =
    typeof window !== "undefined" ? window.localStorage : undefined,
): ChatHistoryEntry[] {
  if (!userId || !storage) return [AI_CHAT_WELCOME_MESSAGE];
  try {
    const raw = storage.getItem(getAiChatStorageKey(userId));
    if (!raw) return [AI_CHAT_WELCOME_MESSAGE];
    const parsed = JSON.parse(raw) as unknown;
    if (!Array.isArray(parsed)) return [AI_CHAT_WELCOME_MESSAGE];

    const valid = parsed.filter(
      (item): item is ChatHistoryEntry =>
        Boolean(item) &&
        typeof item === "object" &&
        typeof (item as ChatHistoryEntry).id === "string" &&
        ((item as ChatHistoryEntry).role === "user" ||
          (item as ChatHistoryEntry).role === "assistant") &&
        typeof (item as ChatHistoryEntry).text === "string" &&
        (item as ChatHistoryEntry).text.trim().length > 0 &&
        !(item as ChatHistoryEntry).isError,
    );

    return valid.length > 0
      ? valid.slice(-MAX_STORED_MESSAGES)
      : [AI_CHAT_WELCOME_MESSAGE];
  } catch {
    return [AI_CHAT_WELCOME_MESSAGE];
  }
}

export function saveAiChatHistory(
  userId: string,
  messages: ChatHistoryEntry[],
  storage: Pick<Storage, "setItem" | "removeItem"> | undefined =
    typeof window !== "undefined" ? window.localStorage : undefined,
): void {
  if (!userId || !storage) return;
  try {
    const persistable = messages
      .filter((item) => !item.isError && item.text.trim().length > 0)
      .slice(-MAX_STORED_MESSAGES);
    if (
      persistable.length === 0 ||
      (persistable.length === 1 &&
        persistable[0].id === AI_CHAT_WELCOME_MESSAGE.id)
    ) {
      storage.removeItem(getAiChatStorageKey(userId));
      return;
    }
    storage.setItem(getAiChatStorageKey(userId), JSON.stringify(persistable));
  } catch {
    // Ignore storage quota or private browsing errors.
  }
}
