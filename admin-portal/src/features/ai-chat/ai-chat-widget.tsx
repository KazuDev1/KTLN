"use client";

import { Fragment, useCallback, useEffect, useId, useMemo, useRef, useState } from "react";
import { usePathname } from "next/navigation";
import {
  ChevronLeft,
  ChevronRight,
  Loader2,
  RotateCcw,
  Send,
  X,
} from "lucide-react";
import ghostSmartAnimation from "@/assets/Ghostsmart.json";
import { LottieIcon } from "@/components/ui/lottie-icon";
import { useAuth } from "@/features/auth/auth-context";
import { cn } from "@/lib/utils";
import type { ApiError } from "@/services/api-client";
import { sendStaffAiChatMessage, type StaffAiChatTurn } from "./ai-chat-api";
import {
  AI_CHAT_WELCOME_MESSAGE as WELCOME_MESSAGE,
  type ChatHistoryEntry as ChatMessageItem,
  loadAiChatHistory,
  saveAiChatHistory,
} from "./ai-chat-storage";

const MAX_INPUT_LENGTH = 500;

const QUICK_PROMPTS = [
  "Tình hình hệ thống & hồ sơ hôm nay?",
  "Giải thích điểm tín dụng, PD & DTI",
  "Quy trình duyệt & giải ngân khoản vay",
  "Trạng thái API key & token AI",
] as const;

const ROUTE_TITLE_MAP: Array<[RegExp, string]> = [
  [/^\/dashboard(?:\/|$)/, "Tổng quan"],
  [/^\/loans\/apply/, "Khởi tạo hồ sơ vay"],
  [/^\/loan-applications(?:\/|$)/, "Phê duyệt khoản vay"],
  [/^\/loans(?:\/|$)/, "Quản lý khoản vay"],
  [/^\/contracts(?:\/|$)/, "Hợp đồng"],
  [/^\/investments(?:\/|$)/, "Khoản đầu tư"],
  [/^\/borrowers(?:\/|$)/, "Khách hàng vay"],
  [/^\/investors(?:\/|$)/, "Nhà đầu tư"],
  [/^\/ekyc(?:\/|$)/, "Duyệt eKYC"],
  [/^\/settings(?:\/|$)/, "Cài đặt hệ thống"],
];

function resolvePageTitle(pathname: string): string | undefined {
  for (const [pattern, label] of ROUTE_TITLE_MAP) {
    if (pattern.test(pathname)) return label;
  }
  return undefined;
}

function createMessageId(prefix: string): string {
  if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
    return `${prefix}-${crypto.randomUUID()}`;
  }
  return `${prefix}-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
}

function GhostMascot({ className }: { className?: string }) {
  return <LottieIcon animationData={ghostSmartAnimation} className={className} />;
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
  return (
    <div className="space-y-1.5">
      {lines.map((rawLine, idx) => {
        const line = rawLine.trimEnd();
        if (!line.trim()) {
          return <div key={idx} className="h-1" />;
        }
        const bulletMatch = /^\s*[-•*]\s+(.+)$/.exec(line);
        if (bulletMatch) {
          return (
            <div key={idx} className="flex items-start gap-2 pl-0.5">
              <span className="mt-2 size-1.5 shrink-0 rounded-full bg-primary/70" />
              <span className="min-w-0 flex-1">{renderInlineSegments(bulletMatch[1])}</span>
            </div>
          );
        }
        return <p key={idx}>{renderInlineSegments(line)}</p>;
      })}
    </div>
  );
}

function AiChatSession({
  userId,
  accessToken,
}: {
  userId: string;
  accessToken: string;
}) {
  const pathname = usePathname();
  const titleId = useId();
  const mountedRef = useRef(true);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const suggestionsRef = useRef<HTMLDivElement>(null);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const launcherRef = useRef<HTMLButtonElement>(null);
  const autoScrollRef = useRef(true);

  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [messages, setMessages] = useState<ChatMessageItem[]>(() =>
    loadAiChatHistory(userId),
  );

  useEffect(() => {
    saveAiChatHistory(userId, messages);
  }, [userId, messages]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!open || !autoScrollRef.current) return;
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [open, messages, sending]);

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
    async (rawText: string) => {
      const trimmed = rawText.trim();
      if (!trimmed || !accessToken || sending) return;

      autoScrollRef.current = true;
      const userMsg: ChatMessageItem = {
        id: createMessageId("u"),
        role: "user",
        text: trimmed,
      };
      const nextHistory = [...messages.filter((item) => !item.isError), userMsg];

      setMessages(nextHistory);
      setDraft("");
      resetTextareaHeight();
      setSending(true);

      const apiHistory: StaffAiChatTurn[] = nextHistory
        .filter((item) => item.id !== WELCOME_MESSAGE.id)
        .slice(-14)
        .map((item) => ({
          role: item.role,
          text: item.text,
        }));

      try {
        const response = await sendStaffAiChatMessage(accessToken, {
          messages: apiHistory,
          pageContext,
        });
        if (!mountedRef.current) return;

        if (response.ok && response.reply) {
          setMessages((prev) => [
            ...prev,
            {
              id: createMessageId("a"),
              role: "assistant",
              text: response.reply!,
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
    [accessToken, messages, pageContext, sending],
  );

  const closePanel = () => {
    setOpen(false);
    setTimeout(() => launcherRef.current?.focus(), 0);
  };

  const handleReset = () => {
    if (sending) return;
    autoScrollRef.current = true;
    setMessages([WELCOME_MESSAGE]);
    setDraft("");
    resetTextareaHeight();
    setTimeout(() => inputRef.current?.focus(), 20);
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
          className="fixed inset-2 z-40 flex max-h-[calc(100dvh-1rem)] flex-col sm:inset-auto sm:bottom-4 sm:right-5 sm:h-[min(715px,calc(100dvh-2rem))] sm:w-[min(495px,calc(100vw-2.5rem))] overflow-hidden rounded-xl border border-border/80 bg-card shadow-[0_22px_55px_-12px_rgba(15,23,42,0.3)] animate-in fade-in slide-in-from-bottom-3 duration-200"
        >
          <header className="flex items-center justify-between gap-3 bg-[#15181c] px-4 py-3.5 text-white">
            <div className="flex min-w-0 items-center gap-3">
              <div className="relative flex size-11 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15">
                <GhostMascot className="size-10" />
                <span
                  aria-hidden="true"
                  className="absolute -bottom-0.5 -right-0.5 size-2.5 rounded-full border-2 border-[#15181c] bg-emerald-400"
                />
              </div>
              <div className="min-w-0">
                <h2 id={titleId} className="truncate text-sm font-bold tracking-wide">
                  PERA AI
                </h2>
                <p className="flex items-center gap-1.5 truncate text-xs text-white/75">
                  <span className="size-1.5 shrink-0 rounded-full bg-emerald-400" />
                  <span className="truncate">
                    {sending
                      ? "Đang suy nghĩ câu trả lời..."
                      : "Tư vấn thẩm định & vận hành P2P"}
                  </span>
                </p>
              </div>
            </div>

            <div className="flex shrink-0 items-center gap-1.5">
              {messages.length > 1 ? (
                <button
                  type="button"
                  title="Cuộc trò chuyện mới"
                  aria-label="Cuộc trò chuyện mới"
                  disabled={sending}
                  onClick={handleReset}
                  className="flex size-9 items-center justify-center rounded-lg bg-white/10 text-white/85 transition-colors hover:bg-white/20 hover:text-white disabled:opacity-45"
                >
                  <RotateCcw className="size-4" />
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
                  className={cn("flex", isUser ? "justify-end" : "justify-start")}
                >
                  <div
                    className={cn(
                      "max-w-[90%] rounded-xl px-4 py-3 text-[13.5px] leading-relaxed break-words",
                      isUser
                        ? "rounded-br-xs bg-primary text-primary-foreground shadow-xs whitespace-pre-wrap"
                        : item.isError
                          ? "rounded-bl-xs border border-destructive/30 bg-destructive/10 text-destructive"
                          : "rounded-bl-xs border border-border/70 bg-card text-foreground shadow-2xs",
                    )}
                  >
                    {isUser ? item.text : renderMessageBody(item.text)}
                    {item.isError && item.retryPrompt ? (
                      <button
                        type="button"
                        onClick={() => void dispatchMessage(item.retryPrompt!)}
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

            {sending ? (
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
                    Đang phân tích
                  </span>
                  <span aria-hidden="true" className="inline-flex items-center gap-1 pt-0.5">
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
                {QUICK_PROMPTS.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={sending}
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
                  disabled={sending}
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
                type="submit"
                disabled={sending || !draft.trim()}
                aria-label="Gửi tin nhắn"
                className="flex size-10 shrink-0 items-center justify-center rounded-md bg-primary text-primary-foreground shadow-xs transition-colors hover:bg-primary-hover disabled:pointer-events-none disabled:opacity-45"
              >
                {sending ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Send className="size-4" />
                )}
              </button>
            </form>

            <p className="mt-2 text-center text-[10.5px] text-muted-foreground/85">
              AI có thể nhầm lẫn; vui lòng đối chiếu với số liệu chính thức của PERA.
            </p>
          </div>
        </section>
      ) : (
        <button
          ref={launcherRef}
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Mở trò chuyện với PERA AI"
          aria-expanded={false}
          title="Trò chuyện với PERA AI"
          className="fixed bottom-3.5 right-3.5 z-40 flex size-12 sm:size-14 items-center justify-center rounded-full bg-[#15181c] text-white ring-2 ring-white/15 shadow-[0_10px_28px_-4px_rgba(15,23,42,0.45)] transition-all duration-200 hover:scale-105 active:scale-95 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 sm:right-5"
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
      key={user.id}
      userId={user.id}
      accessToken={accessToken}
    />
  );
}
