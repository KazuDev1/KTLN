"use client";

import {
  Fragment,
  useCallback,
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { usePathname } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  History,
  Plus,
  Square,
  Trash2,
  Copy,
  ThumbsUp,
  ThumbsDown,
  RotateCcw,
  Send,
  X,
} from "lucide-react";
import { toast } from "sonner";
import { ReportCard, Sources } from "./ai-chat-report";
import { pageWithFilters, prompts, quickReports } from "./ai-chat-context";
import type { AuthUser } from "@/types/auth";
import ghostSmartAnimation from "@/assets/Ghostsmart.json";
import { LottieIcon } from "@/components/ui/lottie-icon";
import { useAuth } from "@/features/auth/auth-context";
import { cn } from "@/lib/utils";
import type { ApiError } from "@/services/api-client";
import {
  executeStaffAiChatAction,
  streamReply,
  cancelChatAction,
  rateReply,
  recheckAction,
  type AiChatPendingAction,
  type AiChatRecentEntityRef,
  type StaffAiChatTurn,
} from "./ai-chat-api";
import {
  AiChatEntityCardsList,
  AiChatPendingActionCard,
  AiChatToolStepsPill,
} from "./ai-chat-cards";
import {
  AI_CHAT_WELCOME_MESSAGE as WELCOME_MESSAGE,
  type ChatHistoryEntry as ChatMessageItem,
  type ResolvedCopilotActionState,
  loadAiChatHistory,
  saveAiChatHistory,
  loadThreads,
  storeThreads,
  clearChatStorage,
  type SavedThread,
} from "./ai-chat-storage";

const MAX_INPUT_LENGTH = 500;

const ROUTE_TITLE_MAP: Array<[RegExp, string]> = [
  [/^\/dashboard(?:\/|$)/, "Tổng quan"],
  [/^\/loans\/apply/, "Khởi tạo hồ sơ vay"],
  [/^\/loan-applications(?:\/|$)/, "Phê duyệt khoản vay"],
  [/^\/loans(?:\/|$)/, "Quản lý khoản vay"],
  [/^\/contracts(?:\/|$)/, "Hợp đồng"],
  [/^\/investments(?:\/|$)/, "Khoản đầu tư"],
  [/^\/borrowers(?:\/|$)/, "Khách hàng vay"],
  [/^\/investors(?:\/|$)/, "Nhà đầu tư"],
  [/^\/ekyc-reviews(?:\/|$)/, "Duyệt eKYC"],
  [/^\/settings(?:\/|$)/, "Cài đặt hệ thống"],
];

function resolvePageTitle(pathname: string): string | undefined {
  for (const [pattern, label] of ROUTE_TITLE_MAP) {
    if (pattern.test(pathname)) return label;
  }
  return undefined;
}

function createMessageId(prefix: string): string {
  if (
    typeof crypto !== "undefined" &&
    typeof crypto.randomUUID === "function"
  ) {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function GhostMascot({ className }: { className?: string }) {
  return (
    <LottieIcon animationData={ghostSmartAnimation} className={className} />
  );
}

function renderInlineSegments(text: string) {
  const tokens = text.split(/(\*\*[^*]+\*\*|`[^`]+`)/g);
  return tokens.map((part, idx) => {
    if (part.startsWith("**") && part.endsWith("**") && part.length > 4) {
      return (
        <strong key={idx} className="font-semibold text-foreground">
          {part.slice(2, -2)}
        </strong>
      );
    }
    if (part.startsWith("`") && part.endsWith("`") && part.length > 2) {
      return (
        <code
          key={idx}
          className="rounded bg-muted px-1 py-0.5 font-mono text-[12px] text-foreground"
        >
          {part.slice(1, -1)}
        </code>
      );
    }
    return <Fragment key={idx}>{part}</Fragment>;
  });
}

function renderMessageBody(text: string) {
  const lines = text.split("\n");
  const cells = (line: string) =>
    line
      .trim()
      .replace(/^\||\|$/g, "")
      .split("|")
      .map((v) => v.trim());
  let skip = -1;
  return (
    <div className="space-y-1.5">
      {lines.map((rawLine, idx) => {
        if (idx <= skip) return null;
        const line = rawLine.trimEnd();
        if (
          line.includes("|") &&
          lines[idx + 1]?.includes("|") &&
          cells(lines[idx + 1]).every((c) => /^:?-{3,}:?$/.test(c))
        ) {
          skip = idx + 1;
          while (lines[skip + 1]?.includes("|")) skip++;
          return (
            <div key={idx} className="overflow-auto rounded border">
              <table className="w-full text-left text-xs">
                <thead className="bg-muted">
                  <tr>
                    {cells(line).map((c, i) => (
                      <th key={i} className="p-2">
                        {renderInlineSegments(c)}
                      </th>
                    ))}
                  </tr>
                </thead>
                <tbody>
                  {lines.slice(idx + 2, skip + 1).map((row, i) => (
                    <tr key={i} className="border-t">
                      {cells(row).map((c, j) => (
                        <td key={j} className="p-2">
                          {renderInlineSegments(c)}
                        </td>
                      ))}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          );
        }
        if (!line.trim()) {
          return <div key={idx} className="h-1" />;
        }
        const bulletMatch = /^\s*[-•*]\s+(.+)$/.exec(line);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-0.5">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary/70" />
              <span className="min-w-0 flex-1">
                {renderInlineSegments(bulletMatch[1])}
              </span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineSegments(line)}</p>;
      })}
    </div>
  );
}

function DailyAlerts({ token, view }: { token: string; view: () => void }) {
  const [summary, setSummary] = useState("");
  useEffect(() => {
    const controller = new AbortController();
    const timer = setTimeout(() => {
      void streamReply(
        token,
        {
          messages: [{ role: "user", text: "Báo cáo vận hành hôm nay" }],
          quickReport: "operations",
        },
        controller.signal,
        () => {},
        () => {},
      )
        .then((result) => {
          const flags =
            result.reports?.[0]?.rows.filter((row) => Number(row[1]) > 0) ?? [];
          if (!controller.signal.aborted && flags.length)
            setSummary(
              flags.length +
                " nhóm cần xem · " +
                flags[0][0] +
                " (" +
                flags[0][1] +
                ")",
            );
        })
        .catch(() => {
          /* Opening chat does not depend on dashboard availability. */
        });
    }, 350);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [token]);
  return summary ? (
    <button
      type="button"
      onClick={view}
      className="w-full rounded-lg border border-amber-500/30 bg-amber-500/10 px-3 py-2 text-left text-xs font-medium text-amber-800 dark:text-amber-300"
    >
      {summary} · Xem báo cáo ↗
    </button>
  ) : null;
}

function AiChatSession({
  user,
  accessToken,
}: {
  user: AuthUser;
  accessToken: string;
}) {
  const pathname = usePathname();
  const userId = user.id;
  const suggestions = prompts(pathname, user);
  const abort = useRef<AbortController | null>(null);
  const [partial, setPartial] = useState("");
  const [step, setStep] = useState("");
  const [historyOpen, setHistoryOpen] = useState(false);
  const [search, setSearch] = useState("");
  const [threads, setThreads] = useState<SavedThread[]>(() =>
    loadThreads(userId),
  );
  const titleId = useId();
  const mountedRef = useRef(true);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const suggestionsRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const launcherGesture = useRef<{
    pointerId: number;
    startX: number;
    startY: number;
    left: number;
    top: number;
  } | null>(null);
  const launcherWasDragged = useRef(false);
  const autoScrollRef = useRef(true);

  const [open, setOpen] = useState(false);
  const [launcherPosition, setLauncherPosition] = useState<{
    left: number;
    top: number;
  } | null>(null);
  const [draggingLauncher, setDraggingLauncher] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [busyActionToken, setBusyActionToken] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessageItem[]>(() =>
    loadAiChatHistory(userId),
  );

  function startLauncherGesture(event: ReactPointerEvent<HTMLButtonElement>) {
    if (!event.isPrimary || event.button !== 0) return;

    const button = event.currentTarget;
    launcherGesture.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      left: button.offsetLeft,
      top: button.offsetTop,
    };
    launcherWasDragged.current = false;
    button.setPointerCapture(event.pointerId);
  }

  function moveLauncher(event: ReactPointerEvent<HTMLButtonElement>) {
    const gesture = launcherGesture.current;
    if (gesture?.pointerId !== event.pointerId) return;

    const deltaX = event.clientX - gesture.startX;
    const deltaY = event.clientY - gesture.startY;
    if (!launcherWasDragged.current) {
      if (Math.hypot(deltaX, deltaY) < 6) return;
      launcherWasDragged.current = true;
      setDraggingLauncher(true);
    }

    const button = event.currentTarget;
    const viewport = document.documentElement;
    const margin = 8;
    setLauncherPosition({
      left: Math.max(
        margin,
        Math.min(
          gesture.left + deltaX,
          viewport.clientWidth - button.offsetWidth - margin,
        ),
      ),
      top: Math.max(
        margin,
        Math.min(
          gesture.top + deltaY,
          viewport.clientHeight - button.offsetHeight - margin,
        ),
      ),
    });
  }

  function finishLauncherGesture(event: ReactPointerEvent<HTMLButtonElement>) {
    if (launcherGesture.current?.pointerId !== event.pointerId) return;
    launcherGesture.current = null;
    setDraggingLauncher(false);
  }

  useEffect(() => {
    saveAiChatHistory(userId, messages);
  }, [userId, messages]);

  useEffect(() => {
    clearChatStorage(true);
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      abort.current?.abort();
    };
  }, []);

  useEffect(() => {
    if (!open || !autoScrollRef.current) return;
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [open, messages, sending, partial, step]);

  useEffect(() => {
    if (!open) return;
    const timer = setTimeout(() => {
      inputRef.current?.focus();
    }, 60);
    return () => clearTimeout(timer);
  }, [open]);

  const pageContext = useMemo(
    () => ({
      pathname,
      title: resolvePageTitle(pathname),
    }),
    [pathname],
  );

  const resetTextareaHeight = () => {
    if (inputRef.current) {
      inputRef.current.style.height = "auto";
    }
  };

  const dispatchMessage = useCallback(
    async (rawText: string, retry = false) => {
      const trimmed = rawText.trim();
      if (!trimmed || !accessToken || sending || busyActionToken) return;
      const controller = new AbortController();
      abort.current = controller;
      setPartial("");
      setStep("Đang phân tích");

      autoScrollRef.current = true;
      const userMsg: ChatMessageItem = {
        id: createMessageId("u"),
        role: "user",
        text: trimmed,
      };
      const history = messages.filter((item) => !item.isError);
      if (
        retry &&
        history.at(-1)?.role === "user" &&
        history.at(-1)?.text === trimmed
      )
        history.pop();
      const nextHistory = [...history, userMsg];

      setMessages(nextHistory);
      setDraft("");
      resetTextareaHeight();
      setSending(true);

      const apiHistory: StaffAiChatTurn[] = nextHistory
        .filter((item) => item.id !== WELCOME_MESSAGE.id)
        .slice(-14)
        .map((item) => ({
          role: item.role,
          text: item.text.slice(0, 2000),
        }));

      const recentEntities: AiChatRecentEntityRef[] = [];
      const seenRecent = new Set<string>();
      for (
        let idx = nextHistory.length - 1;
        idx >= 0 && !recentEntities.length;
        idx -= 1
      ) {
        const entry = nextHistory[idx];
        const refs: AiChatRecentEntityRef[] = [...(entry.cards ?? [])];
        for (const action of entry.pendingActions ?? []) {
          for (const target of action.targets)
            refs.push({
              kind: action.kind === "ekyc_decision" ? "ekyc" : "loan",
              id: target.id,
            });
        }
        for (const card of refs) {
          const key = `${card.kind}:${card.id}`;
          if (seenRecent.has(key)) continue;
          seenRecent.add(key);
          recentEntities.push({
            kind: card.kind,
            id: card.id,
            ...(card.referenceCode
              ? { referenceCode: card.referenceCode }
              : {}),
          });
          if (recentEntities.length >= 50) break;
        }
      }

      try {
        const response = await streamReply(
          accessToken,
          {
            quickReport: Object.hasOwn(quickReports, trimmed)
              ? quickReports[trimmed]
              : undefined,
            messages: apiHistory,
            pageContext: {
              ...pageContext,
              pathname: pageWithFilters(pathname, window.location.search),
            },
            ...(recentEntities.length > 0 ? { recentEntities } : {}),
          },
          controller.signal,
          setStep,
          setPartial,
        );
        if (!mountedRef.current || controller.signal.aborted) return;

        if (
          response.ok &&
          (response.reply ||
            response.cards?.length ||
            response.pendingActions?.length)
        ) {
          setMessages((prev) => [
            ...prev,
            {
              id: createMessageId("a"),
              role: "assistant",
              text:
                response.reply ||
                "Đã tổng hợp dữ liệu và chuẩn bị thẻ thao tác bên dưới.",
              reports: response.reports,
              citations: response.citations,
              ...(response.toolSteps?.length
                ? { toolSteps: response.toolSteps }
                : {}),
              ...(response.cards?.length ? { cards: response.cards } : {}),
              ...(response.pendingActions?.length
                ? { pendingActions: response.pendingActions }
                : {}),
            },
          ]);
        } else {
          setMessages((prev) => [
            ...prev,
            {
              id: createMessageId("err"),
              role: "assistant",
              text:
                response.message ||
                "Trợ lý AI tạm thời chưa phản hồi được. Vui lòng thử lại sau.",
              isError: true,
              retryPrompt: trimmed,
            },
          ]);
        }
      } catch (caught) {
        if (!mountedRef.current) return;
        if (controller.signal.aborted) {
          setMessages((prev) => prev.filter((i) => i.id !== userMsg.id));
          setDraft(trimmed);
          return;
        }
        setMessages((prev) => [
          ...prev,
          {
            id: createMessageId("err"),
            role: "assistant",
            text:
              (caught as ApiError).message ||
              "Không thể kết nối tới dịch vụ AI PERA lúc này.",
            isError: true,
            retryPrompt: trimmed,
          },
        ]);
      } finally {
        if (mountedRef.current) {
          setSending(false);
        }
      }
    },
    [accessToken, messages, pageContext, sending, busyActionToken, pathname],
  );

  const closePanel = () => {
    autoScrollRef.current = true;
    setOpen(false);
    setTimeout(() => launcherRef.current?.focus(), 0);
  };

  const updateResolvedAction = useCallback(
    (
      messageId: string,
      actionToken: string,
      nextState: ResolvedCopilotActionState,
    ) => {
      setMessages((prev) =>
        prev.map((item) =>
          item.id === messageId
            ? {
                ...item,
                resolvedActions: {
                  ...(item.resolvedActions ?? {}),
                  [actionToken]: nextState,
                },
              }
            : item,
        ),
      );
    },
    [],
  );

  const handleConfirmAction = useCallback(
    async (
      messageId: string,
      action: AiChatPendingAction,
      selectedIds: string[],
      overrideReason?: string,
    ) => {
      if (!accessToken || busyActionToken) return;
      setBusyActionToken(action.actionToken);
      try {
        const result = await executeStaffAiChatAction(accessToken, {
          actionToken: action.actionToken,
          selectedIds,
          ...(overrideReason ? { overrideReason } : {}),
        });
        if (result.succeededIds.length)
          window.dispatchEvent(new Event("pera:copilot-change"));
        if (!mountedRef.current) return;
        updateResolvedAction(messageId, action.actionToken, {
          status: result.ok
            ? "executed"
            : result.succeededIds.length
              ? "partial"
              : "failed",
          selectedIds,
          succeededIds: result.succeededIds,
          failedItems: result.failedItems,
          summary: result.summary,
          resolvedAt: result.executedAt,
        });
      } catch (caught) {
        if (!mountedRef.current) return;
        updateResolvedAction(messageId, action.actionToken, {
          status:
            !(caught as ApiError).status || (caught as ApiError).status >= 500
              ? "unknown"
              : "failed",
          selectedIds,
          summary:
            !(caught as ApiError).status || (caught as ApiError).status >= 500
              ? "Chưa xác định kết quả. Kiểm tra trạng thái hồ sơ trước khi thử lại."
              : (caught as ApiError).message ||
                "Không thể thực thi thao tác lúc này.",
          resolvedAt: new Date().toISOString(),
        });
      } finally {
        if (mountedRef.current) {
          setBusyActionToken(null);
        }
      }
    },
    [accessToken, busyActionToken, updateResolvedAction],
  );

  const handleCancelAction = useCallback(
    async (messageId: string, action: AiChatPendingAction) => {
      if (busyActionToken) return;
      setBusyActionToken(action.actionToken);
      try {
        const result = await cancelChatAction(accessToken, action.actionToken);
        if (!result.cancelled) {
          toast.error("Không thể hủy thao tác đang xử lý hoặc đã hoàn tất.");
          return;
        }
        updateResolvedAction(messageId, action.actionToken, {
          status: "cancelled",
          summary: "Đã hủy đề xuất thực thi.",
          resolvedAt: new Date().toISOString(),
        });
      } catch {
        toast.error("Chưa hủy được đề xuất.");
      } finally {
        setBusyActionToken(null);
      }
    },
    [accessToken, busyActionToken, updateResolvedAction],
  );

  const handleReset = (target?: SavedThread) => {
    if (sending || busyActionToken) return;
    autoScrollRef.current = true;
    const archived = threads.filter((t) => t.id !== target?.id);
    if (messages.some((m) => m.role === "user"))
      archived.unshift({ id: createMessageId("thread"), items: messages });
    setThreads(archived.slice(0, 15));
    storeThreads(userId, archived);
    setHistoryOpen(false);
    setSearch("");
    setMessages(target?.items ?? [WELCOME_MESSAGE]);
    setDraft("");
    resetTextareaHeight();
    setTimeout(() => inputRef.current?.focus(), 20);
  };

  const retryAction = async (action: AiChatPendingAction, ids: string[]) => {
    if (sending || busyActionToken) return;
    setBusyActionToken(action.actionToken);
    try {
      const result = await recheckAction(accessToken, action, ids);
      autoScrollRef.current = true;
      setMessages((prev) => [
        ...prev,
        {
          id: createMessageId("review"),
          role: "assistant",
          text: result.reply ?? "Kiểm tra lại hồ sơ",
          cards: result.cards,
          pendingActions: result.pendingActions,
        },
      ]);
    } catch {
      toast.error("Không thể kiểm tra lại hồ sơ.");
    } finally {
      setBusyActionToken(null);
    }
  };
  const rate = async (id: string, rating: "up" | "down") => {
    try {
      await rateReply(accessToken, id, rating);
      setMessages((prev) =>
        prev.map((i) => (i.id === id ? { ...i, rating } : i)),
      );
      toast.success("Đã ghi nhận đánh giá.");
    } catch {
      toast.error("Chưa gửi được đánh giá.");
    }
  };
  const scrollSuggestions = (direction: -1 | 1) => {
    suggestionsRef.current?.scrollBy({
      left: direction * 200,
      behavior: "smooth",
    });
  };

  return (
    <>
      {open ? (
        <section
          role="dialog"
          aria-labelledby={titleId}
          onKeyDown={(event) => {
            if (event.key === "Escape") {
              closePanel();
            }
          }}
          className="fixed inset-2 z-40 flex max-h-[calc(100dvh-1rem)] flex-col sm:inset-auto sm:bottom-4 sm:right-5 sm:h-[min(786.5px,calc(100dvh-2rem))] sm:w-[min(544.5px,calc(100vw-2.5rem))] overflow-hidden rounded-xl border border-border/80 bg-card shadow-[0_22px_55px_-12px_rgba(15,23,42,0.3)] animate-in fade-in slide-in-from-bottom-3 duration-200"
        >
          <header className="flex items-center justify-between gap-1 bg-[#15181c] px-2 py-3 text-white sm:gap-3 sm:px-4 sm:py-3.5">
            <div className="flex min-w-0 items-center gap-3">
              <div className="relative hidden sm:flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15">
                <GhostMascot className="size-10" />
                <span
                  aria-hidden="true"
                  className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-[#15181c] bg-emerald-400"
                />
              </div>
              <div className="min-w-0">
                <h2
                  id={titleId}
                  className="truncate text-sm font-bold tracking-wide"
                >
                  PERA AI
                </h2>
                <p className="flex items-center gap-1.5 truncate text-xs text-white/75">
                  <span className="size-1.5 shrink-0 rounded-full bg-emerald-400" />
                  <span className="truncate">
                    {sending
                      ? "Đang suy nghĩ câu trả lời..."
                      : "Trợ lý thẩm định & vận hành"}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                aria-label="Lịch sử trò chuyện"
                title="Lịch sử trò chuyện"
                onClick={() => setHistoryOpen(!historyOpen)}
                className="grid size-9 place-items-center rounded-lg bg-white/10 hover:bg-white/20"
              >
                <History size={16} />
              </button>
              {messages.length > 1 ? (
                <button
                  type="button"
                  title="Cuộc trò chuyện mới"
                  aria-label="Cuộc trò chuyện mới"
                  disabled={sending || !!busyActionToken}
                  onClick={() => handleReset()}
                  className="flex size-9 items-center justify-center rounded-lg bg-white/10 text-white/85 transition-colors hover:bg-white/20 hover:text-white disabled:opacity-45"
                >
                  <Plus className="size-4" />
                </button>
              ) : null}
              <button
                type="button"
                title="Đóng (Esc)"
                aria-label="Đóng khung chat"
                onClick={closePanel}
                className="flex size-9 items-center justify-center rounded-lg bg-white/10 text-white/85 transition-colors hover:bg-white/20 hover:text-white"
              >
                <X className="size-4" />
              </button>
            </div>
          </header>
          {historyOpen && (
            <div className="max-h-[40%] space-y-2 overflow-auto border-b p-3 text-xs">
              <input
                type="search"
                aria-label="Tìm cuộc trò chuyện"
                placeholder="Tìm trong lịch sử phiên này…"
                className="w-full rounded-lg border bg-background p-2"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
              <p className="text-[11px] text-muted-foreground">
                Lưu tối đa 15 cuộc trước trong tab này. Tải lại trang chỉ giữ
                văn bản.
              </p>
              {threads
                .filter((t) =>
                  t.items.some((i) =>
                    i.text
                      .toLocaleLowerCase("vi")
                      .includes(search.toLocaleLowerCase("vi")),
                  ),
                )
                .map((t) => (
                  <div className="flex gap-2" key={t.id}>
                    <button
                      type="button"
                      className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-2 text-left hover:text-primary"
                      onClick={() => handleReset(t)}
                      disabled={sending || !!busyActionToken}
                    >
                      {t.items.find((i) => i.role === "user")?.text}
                    </button>
                    <button
                      type="button"
                      className="p-2 text-muted-foreground hover:text-destructive"
                      aria-label="Xóa cuộc trò chuyện"
                      onClick={() => {
                        const next = threads.filter((i) => i.id !== t.id);
                        setThreads(next);
                        storeThreads(userId, next);
                      }}
                    >
                      <Trash2 size={15} />
                    </button>
                  </div>
                ))}
              {!threads.length && <p>Chưa có cuộc trò chuyện trước.</p>}
              <button
                type="button"
                disabled={sending || !!busyActionToken}
                onClick={() => {
                  setMessages([WELCOME_MESSAGE]);
                  setHistoryOpen(false);
                  setDraft("");
                }}
                className="text-destructive"
              >
                Xóa cuộc trò chuyện hiện tại
              </button>
            </div>
          )}

          <div
            ref={scrollContainerRef}
            onScroll={() => {
              const el = scrollContainerRef.current;
              if (!el) return;
              const distanceFromBottom =
                el.scrollHeight - el.scrollTop - el.clientHeight;
              autoScrollRef.current = distanceFromBottom < 48;
            }}
            className="scrollbar-thin flex-1 space-y-3.5 overflow-y-auto overscroll-contain bg-muted/35 px-4 py-4"
          >
            {messages.map((item) => {
              const isUser = item.role === "user";
              return (
                <div
                  key={item.id}
                  className={cn(
                    "flex",
                    isUser ? "justify-end" : "justify-start",
                  )}
                >
                  <div
                    className={cn(
                      !isUser &&
                        (item.reports?.length || item.pendingActions?.length)
                        ? "w-full max-w-full"
                        : "max-w-[90%]",
                      "min-w-0 rounded-xl px-4 py-3 text-[13.5px] leading-relaxed break-words",
                      isUser
                        ? "rounded-br-xs bg-primary text-primary-foreground shadow-xs whitespace-pre-wrap"
                        : item.isError
                          ? "rounded-bl-xs border border-destructive/30 bg-destructive/10 text-destructive"
                          : "rounded-bl-xs border border-border/70 bg-card text-foreground shadow-2xs",
                    )}
                  >
                    {isUser ? (
                      item.text
                    ) : (
                      <>
                        <AiChatToolStepsPill steps={item.toolSteps} />
                        {renderMessageBody(item.text)}
                        {item.reports?.map((report, i) => (
                          <ReportCard key={i} report={report} />
                        ))}
                        {!!item.citations?.length && (
                          <Sources sources={item.citations} />
                        )}
                        <AiChatEntityCardsList
                          cards={item.cards?.filter(
                            (card) =>
                              !item.pendingActions?.some((action) =>
                                action.targets.some((t) => t.id === card.id),
                              ),
                          )}
                        />
                        {item.pendingActions?.map((action) => (
                          <AiChatPendingActionCard
                            key={action.actionToken}
                            action={action}
                            draft={item.drafts?.[action.actionToken]}
                            onDraft={(draft) =>
                              setMessages((prev) =>
                                prev.map((msg) =>
                                  msg.id === item.id
                                    ? {
                                        ...msg,
                                        drafts: {
                                          ...msg.drafts,
                                          [action.actionToken]: draft,
                                        },
                                      }
                                    : msg,
                                ),
                              )
                            }
                            resolved={
                              item.resolvedActions?.[action.actionToken]
                            }
                            busyToken={busyActionToken}
                            onRetry={(ids) => void retryAction(action, ids)}
                            onConfirm={(act, ids, reason) =>
                              void handleConfirmAction(
                                item.id,
                                act,
                                ids,
                                reason,
                              )
                            }
                            onCancel={(act) => handleCancelAction(item.id, act)}
                          />
                        ))}
                      </>
                    )}
                    {!isUser &&
                      !item.isError &&
                      item.id !== WELCOME_MESSAGE.id && (
                        <div className="mt-2 flex gap-2 text-muted-foreground">
                          <button
                            type="button"
                            className="p-1 hover:text-primary"
                            title="Sao chép"
                            aria-label="Sao chép"
                            onClick={() =>
                              void navigator.clipboard
                                .writeText(
                                  [
                                    item.text,
                                    ...(item.reports ?? []).map((r) =>
                                      [r.columns, ...r.rows]
                                        .map((row) => row.join("\t"))
                                        .join("\n"),
                                    ),
                                  ].join("\n"),
                                )
                                .then(() => toast.success("Đã sao chép."))
                                .catch(() => toast.error("Không thể sao chép."))
                            }
                          >
                            <Copy size={14} />
                          </button>
                          {(["up", "down"] as const).map((value) => (
                            <button
                              key={value}
                              type="button"
                              className={cn(
                                "p-1 hover:text-primary",
                                item.rating === value && "text-primary",
                              )}
                              aria-label={
                                value === "up" ? "Hữu ích" : "Chưa hữu ích"
                              }
                              disabled={!!item.rating}
                              onClick={() => void rate(item.id, value)}
                            >
                              {value === "up" ? (
                                <ThumbsUp size={14} />
                              ) : (
                                <ThumbsDown size={14} />
                              )}
                            </button>
                          ))}
                        </div>
                      )}
                    {item.isError && item.retryPrompt ? (
                      <button
                        type="button"
                        onClick={() =>
                          void dispatchMessage(item.retryPrompt!, true)
                        }
                        className="mt-2 inline-flex items-center gap-1 rounded-lg border border-destructive/30 bg-background/80 px-2.5 py-1 text-xs font-medium text-destructive hover:bg-background"
                      >
                        <RotateCcw className="size-3" />
                        Thử lại
                      </button>
                    ) : null}
                  </div>
                </div>
              );
            })}

            {messages.length === 1 &&
              suggestions.includes("Báo cáo vận hành hôm nay") && (
                <DailyAlerts
                  token={accessToken}
                  view={() => void dispatchMessage("Báo cáo vận hành hôm nay")}
                />
              )}
            {sending && partial ? (
              <div
                role="status"
                className="whitespace-pre-wrap break-words rounded-xl border bg-card p-3 text-sm"
              >
                {partial}
              </div>
            ) : sending ? (
              <div className="flex justify-start">
                <div
                  role="status"
                  aria-label="PERA AI đang phản hồi"
                  className="inline-flex items-center gap-2.5 rounded-xl rounded-bl-xs border border-border/70 bg-card px-3.5 py-2 shadow-2xs"
                >
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-[#15181c]">
                    <GhostMascot className="size-6" />
                  </span>
                  <span className="ai-thinking-text text-xs font-medium">
                    {step}
                  </span>
                  <span
                    aria-hidden="true"
                    className="inline-flex items-center gap-1 pt-0.5"
                  >
                    <span className="ai-dot-wave size-1.5 rounded-full bg-primary [animation-delay:0ms]" />
                    <span className="ai-dot-wave size-1.5 rounded-full bg-primary [animation-delay:160ms]" />
                    <span className="ai-dot-wave size-1.5 rounded-full bg-primary [animation-delay:320ms]" />
                  </span>
                </div>
              </div>
            ) : null}

            <div ref={messagesEndRef} />
          </div>

          <div className="border-t border-border/80 bg-card px-3.5 pb-3 pt-2.5">
            <div className="mb-2.5 flex items-center gap-1.5">
              <button
                type="button"
                aria-label="Cuộn gợi ý sang trái"
                onClick={() => scrollSuggestions(-1)}
                className="flex size-7 shrink-0 items-center justify-center rounded-full border border-border/80 bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <ChevronLeft className="size-3.5" />
              </button>
              <div
                ref={suggestionsRef}
                className="scrollbar-hidden flex flex-1 items-center gap-1.5 overflow-x-auto"
              >
                {suggestions.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={sending || !!busyActionToken}
                    onClick={() => void dispatchMessage(prompt)}
                    className="shrink-0 whitespace-nowrap rounded-lg border border-border/80 bg-background px-3 py-1.5 text-xs font-medium text-foreground transition-colors hover:border-primary/40 hover:bg-muted/70 disabled:opacity-50"
                  >
                    {prompt}
                  </button>
                ))}
              </div>
              <button
                type="button"
                aria-label="Cuộn gợi ý sang phải"
                onClick={() => scrollSuggestions(1)}
                className="flex size-7 shrink-0 items-center justify-center rounded-full border border-border/80 bg-background text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              >
                <ChevronRight className="size-3.5" />
              </button>
            </div>

            <form
              onSubmit={(event) => {
                event.preventDefault();
                void dispatchMessage(draft);
              }}
              className="flex items-end gap-2"
            >
              <div className="flex flex-1 items-end gap-2 rounded-md border border-border bg-background px-3.5 py-2 transition-colors focus-within:border-primary/60 focus-within:ring-2 focus-within:ring-primary/15">
                <textarea
                  ref={inputRef}
                  data-ai-chat-input="true"
                  rows={1}
                  maxLength={MAX_INPUT_LENGTH}
                  value={draft}
                  disabled={sending || !!busyActionToken}
                  placeholder="Nhập câu hỏi..."
                  aria-label="Nội dung trò chuyện với PERA AI"
                  style={{ outline: "none", boxShadow: "none" }}
                  onChange={(event) => {
                    setDraft(event.target.value);
                    const el = event.currentTarget;
                    el.style.height = "auto";
                    el.style.height = `${Math.min(el.scrollHeight, 96)}px`;
                  }}
                  onKeyDown={(event) => {
                    if (
                      event.key === "Enter" &&
                      !event.shiftKey &&
                      !event.nativeEvent.isComposing
                    ) {
                      event.preventDefault();
                      void dispatchMessage(draft);
                    }
                  }}
                  className="scrollbar-thin max-h-24 min-h-6 flex-1 resize-none border-none bg-transparent text-[13.5px] leading-6 text-foreground shadow-none outline-none ring-0 placeholder:text-muted-foreground focus:outline-none focus:ring-0 focus-visible:outline-none focus-visible:ring-0 disabled:opacity-50"
                />
                <span className="shrink-0 self-center rounded-sm bg-muted px-2 py-0.5 text-[10px] font-medium text-muted-foreground tabular-nums">
                  {draft.length}/{MAX_INPUT_LENGTH}
                </span>
              </div>

              <button
                type={sending ? "button" : "submit"}
                disabled={!sending && (!draft.trim() || !!busyActionToken)}
                onClick={() => {
                  if (sending) abort.current?.abort();
                }}
                aria-label={sending ? "Dừng phản hồi" : "Gửi tin nhắn"}
                className="flex size-10 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-xs transition-colors hover:bg-primary-hover disabled:pointer-events-none disabled:opacity-45"
              >
                {sending ? (
                  <Square className="size-4 fill-current" />
                ) : (
                  <Send className="size-4" />
                )}
              </button>
            </form>

            <p className="mt-2 text-center text-[10.5px] text-muted-foreground/85">
              AI có thể nhầm lẫn; vui lòng đối chiếu với số liệu chính thức của
              PERA.
            </p>
          </div>
        </section>
      ) : (
        <button
          ref={launcherRef}
          type="button"
          onPointerDown={startLauncherGesture}
          onPointerMove={moveLauncher}
          onPointerUp={finishLauncherGesture}
          onPointerCancel={finishLauncherGesture}
          onLostPointerCapture={finishLauncherGesture}
          onClick={(event) => {
            if (event.detail === 0 || !launcherWasDragged.current) setOpen(true);
          }}
          aria-label="Mở trò chuyện với PERA AI"
          aria-expanded={false}
          title="Trò chuyện với PERA AI"
          style={
            launcherPosition
              ? {
                  left: `clamp(8px, ${launcherPosition.left}px, calc(100% - var(--launcher-size) - 8px))`,
                  top: `clamp(8px, ${launcherPosition.top}px, calc(100dvh - var(--launcher-size) - 8px))`,
                }
              : undefined
          }
          className={cn(
            "fixed z-40 flex size-[var(--launcher-size)] touch-none select-none items-center justify-center rounded-full bg-[#15181c] text-white ring-2 ring-white/15 shadow-[0_10px_28px_-4px_rgba(15,23,42,0.45)] transition-transform duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 [--launcher-size:3rem] sm:[--launcher-size:3.5rem]",
            !launcherPosition && "bottom-3.5 right-3.5 sm:right-5",
            draggingLauncher
              ? "cursor-grabbing"
              : "cursor-grab hover:scale-105 active:scale-95",
          )}
        >
          <GhostMascot className="size-12" />
          <span
            aria-hidden="true"
            className="absolute right-0.5 top-0.5 flex size-3"
          >
            <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-emerald-400 opacity-60" />
            <span className="relative inline-flex size-3 rounded-full border-2 border-[#15181c] bg-emerald-400" />
          </span>
        </button>
      )}
    </>
  );
}

export function AiChatWidget() {
  const { accessToken, user } = useAuth();

  if (!user?.id || !accessToken) {
    return null;
  }

  return (
    <AiChatSession
      key={user.id + user.permissions.join(",") + user.roles.join(",")}
      user={user}
      accessToken={accessToken}
    />
  );
}
