import type {
  ChatReport,
  ChatCitation,
  AiChatEntityCard,
  AiChatPendingAction,
} from "./ai-chat-api";

export interface ResolvedCopilotActionState {
  status: "executed" | "cancelled" | "partial" | "unknown" | "failed";
  succeededIds?: string[];
  failedItems?: { id: string; message: string }[];
  selectedIds?: string[];
  summary: string;
  resolvedAt: string;
}

export interface ChatHistoryEntry {
  id: string;
  role: "user" | "assistant";
  text: string;
  isError?: boolean;
  retryPrompt?: string;
  reports?: ChatReport[];
  citations?: ChatCitation[];
  rating?: "up" | "down";
  toolSteps?: string[];
  cards?: AiChatEntityCard[];
  pendingActions?: AiChatPendingAction[];
  drafts?: Record<string, { selected: string[]; reason: string }>;
  resolvedActions?: Record<string, ResolvedCopilotActionState>;
}

export const AI_CHAT_WELCOME_MESSAGE: ChatHistoryEntry = {
  id: "welcome",
  role: "assistant",
  text: "Chào bạn! **PERA AI** hỗ trợ tra cứu hồ sơ, kiểm tra rủi ro và đề xuất phê duyệt.",
};

const STORAGE_KEY_PREFIX = "pera-admin-ai-chat:v1:";
const MAX_STORED_MESSAGES = 40;

export function getAiChatStorageKey(userId: string): string {
  return `${STORAGE_KEY_PREFIX}${userId}`;
}

export function loadAiChatHistory(
  userId: string,
  storage: Pick<Storage, "getItem"> | undefined = typeof window !== "undefined"
    ? window.sessionStorage
    : undefined,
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
      ? valid.slice(-MAX_STORED_MESSAGES).map(textOnly)
      : [AI_CHAT_WELCOME_MESSAGE];
  } catch {
    return [AI_CHAT_WELCOME_MESSAGE];
  }
}

export function saveAiChatHistory(
  userId: string,
  messages: ChatHistoryEntry[],
  storage:
    Pick<Storage, "setItem" | "removeItem"> | undefined = typeof window !==
  "undefined"
    ? window.sessionStorage
    : undefined,
): void {
  if (!userId || !storage) return;
  try {
    const persistable = messages
      .filter((item) => !item.isError && item.text.trim().length > 0)
      .slice(-MAX_STORED_MESSAGES)
      .map(textOnly);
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

function textOnly({ id, role, text }: ChatHistoryEntry): ChatHistoryEntry {
  if (id === AI_CHAT_WELCOME_MESSAGE.id) return AI_CHAT_WELCOME_MESSAGE;
  return {
    id,
    role,
    text: text.replace(
      /act_[a-zA-Z0-9_-]{8,}|\b\d{4}\*+\d{4}\b|\b\d{9,12}\b/g,
      "[đã ẩn]",
    ),
  };
}

export interface SavedThread {
  id: string;
  items: ChatHistoryEntry[];
}
export function loadThreads(userId: string): SavedThread[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed: unknown = JSON.parse(
      sessionStorage.getItem(getAiChatStorageKey(userId) + ":threads") ?? "[]",
    );
    if (!Array.isArray(parsed)) return [];
    return parsed.slice(0, 15).flatMap((item) => {
      if (!item || typeof item.id !== "string" || !Array.isArray(item.items))
        return [];
      const items = loadAiChatHistory(userId, {
        getItem: () => JSON.stringify(item.items),
      });
      return items.length > 1 ? [{ id: item.id, items }] : [];
    });
  } catch {
    return [];
  }
}

export function storeThreads(userId: string, threads: SavedThread[]) {
  try {
    const key = getAiChatStorageKey(userId) + ":threads";
    if (!threads.length) {
      sessionStorage.removeItem(key);
      return;
    }
    sessionStorage.setItem(
      key,
      JSON.stringify(
        threads.slice(0, 15).map((t) => ({
          id: t.id,
          items: t.items
            .filter((i) => !i.isError)
            .slice(-40)
            .map(textOnly),
        })),
      ),
    );
  } catch {
    /* A private session may block storage. */
  }
}

export function clearChatStorage(legacyOnly = false) {
  if (typeof window === "undefined") return;
  for (const name of legacyOnly
    ? (["localStorage"] as const)
    : (["localStorage", "sessionStorage"] as const)) {
    try {
      const storage = window[name];
      for (let i = storage.length - 1; i >= 0; i--) {
        const key = storage.key(i);
        if (key?.startsWith(STORAGE_KEY_PREFIX)) storage.removeItem(key);
      }
    } catch {
      /* storage unavailable */
    }
  }
}
