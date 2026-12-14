"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Database,
  FileSignature,
  Landmark,
  Loader2,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { cn } from "@/lib/utils";
import type {
  AiChatBadgeTone,
  AiChatCardKind,
  AiChatEntityCard,
  AiChatPendingAction,
} from "./ai-chat-api";
import type { ResolvedCopilotActionState } from "./ai-chat-storage";

const BADGE_TONE_CLASSES: Record<AiChatBadgeTone, string> = {
  neutral: "bg-muted text-muted-foreground border-border/70",
  success:
    "bg-emerald-500/12 text-emerald-700 border-emerald-500/25 dark:text-emerald-300",
  warning:
    "bg-amber-500/12 text-amber-700 border-amber-500/25 dark:text-amber-300",
  danger: "bg-destructive/12 text-destructive border-destructive/25",
};

function CardKindIcon({ kind }: { kind: AiChatCardKind }) {
  switch (kind) {
    case "ekyc":
      return <ShieldCheck className="size-3.5 shrink-0 text-primary" />;
    case "contract":
      return <FileSignature className="size-3.5 shrink-0 text-primary" />;
    default:
      return <Landmark className="size-3.5 shrink-0 text-primary" />;
  }
}

export function AiChatToolStepsPill({ steps }: { steps?: string[] }) {
  if (!steps || steps.length === 0) return null;
  return (
    <div className="mb-2 flex flex-wrap items-center gap-1 text-[10.5px] text-muted-foreground">
      <Database className="size-3 shrink-0 text-primary/75" />
      <span>Đã tra cứu:</span>
      {steps.map((step) => (
        <span
          key={step}
          className="rounded-md border border-border/70 bg-muted/60 px-1.5 py-0.5 font-medium text-foreground/85"
        >
          {step}
        </span>
      ))}
    </div>
  );
}

export function AiChatEntityCardsList({
  cards,
}: {
  cards?: AiChatEntityCard[];
}) {
  const [more, setMore] = useState(false);
  if (!cards || cards.length === 0) return null;

  return (
    <div className="mt-2.5 space-y-1.5">
      {(more ? cards : cards.slice(0, 4)).map((card, index) => (
        <div
          key={`${card.kind}-${card.id}`}
          className="rounded-lg border border-border/80 bg-background/90 px-2.5 py-2 text-xs shadow-2xs transition-colors hover:border-primary/40"
        >
          <div className="flex items-start justify-between gap-2">
            <div className="flex min-w-0 items-center gap-1.5">
              <CardKindIcon kind={card.kind} />
              <span className="truncate font-semibold text-foreground">
                {index + 1}. {card.title}
              </span>
            </div>
            <Link
              href={card.href}
              className="inline-flex shrink-0 items-center gap-0.5 rounded-md border border-border bg-card px-1.5 py-0.5 text-[10.5px] font-medium text-primary hover:bg-muted"
            >
              Mở
              <ArrowUpRight className="size-3" />
            </Link>
          </div>
          {card.subtitle ? (
            <p className="mt-0.5 truncate text-[11px] text-muted-foreground">
              {card.subtitle}
            </p>
          ) : null}
          {card.badges.length > 0 ? (
            <div className="mt-1.5 flex flex-wrap gap-1">
              {card.badges.map((badge, idx) => (
                <span
                  key={`${card.id}-b-${idx}`}
                  className={cn(
                    "inline-flex items-center rounded border px-1.5 py-0.5 text-[10px] font-medium leading-none",
                    BADGE_TONE_CLASSES[badge.tone ?? "neutral"],
                  )}
                >
                  {badge.label}
                </span>
              ))}
            </div>
          ) : null}
        </div>
      ))}
      {cards.length > 4 && (
        <button
          type="button"
          className="text-xs text-primary font-medium"
          onClick={() => setMore(!more)}
        >
          {more ? "Thu gọn" : `Xem thêm ${cards.length - 4} hồ sơ`}
        </button>
      )}
    </div>
  );
}

export function AiChatPendingActionCard({
  action,
  resolved,
  busyToken,
  onConfirm,
  onCancel,
  onRetry,
  draft,
  onDraft,
}: {
  action: AiChatPendingAction;
  draft?: { selected: string[]; reason: string };
  onDraft: (draft: { selected: string[]; reason: string }) => void;
  resolved?: ResolvedCopilotActionState;
  busyToken: string | null;
  onConfirm: (
    action: AiChatPendingAction,
    selectedIds: string[],
    overrideReason?: string,
  ) => void;
  onRetry: (ids: string[]) => void;
  onCancel: (action: AiChatPendingAction) => void;
}) {
  const reasonDraft = draft?.reason ?? action.defaultReason ?? "";
  const selected = draft?.selected ?? action.targets.map((t) => t.id);
  const setSelected = (ids: string[]) =>
    onDraft({ selected: ids, reason: reasonDraft });
  const setReasonDraft = (reason: string) => onDraft({ selected, reason });
  const [more, setMore] = useState(false);
  const [now, setNow] = useState(() => Date.now());
  const seconds = Math.ceil((Date.parse(action.expiresAt) - now) / 1000);
  const expired = !Number.isFinite(seconds) || seconds <= 0;
  useEffect(() => {
    if (resolved || expired) return;
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [resolved, expired]);
  const isBusy = busyToken === action.actionToken;
  const reasonInvalid = action.requiresReason && reasonDraft.trim().length < 5;

  const isApprove = action.variant === "approve";
  const failed = new Set(resolved?.failedItems?.map((item) => item.id));
  const ordered = failed.size
    ? [...action.targets].sort(
        (a, b) => Number(failed.has(b.id)) - Number(failed.has(a.id)),
      )
    : action.targets;
  const visibleTargets = more ? ordered : ordered.slice(0, 5);
  const chosen = resolved?.selectedIds ?? selected;
  const editable = !resolved && !expired && action.targets.length > 1;
  const hiddenCount = Math.max(
    0,
    action.targets.length - visibleTargets.length,
  );

  return (
    <div
      className={cn(
        "mt-2.5 rounded-xl border p-3 text-xs",
        resolved?.status === "failed"
          ? "border-destructive/40 bg-destructive/5"
          : resolved?.status === "partial" || resolved?.status === "unknown"
            ? "border-amber-500/40 bg-amber-500/5"
            : resolved?.status === "executed"
              ? "border-emerald-500/35 bg-emerald-500/5"
              : resolved?.status === "cancelled"
                ? "border-border bg-muted/40 opacity-85"
                : isApprove
                  ? "border-emerald-500/40 bg-emerald-500/[0.06]"
                  : "border-destructive/35 bg-destructive/[0.06]",
      )}
    >
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-1.5 font-semibold text-foreground">
          {resolved &&
          ["partial", "failed", "unknown"].includes(resolved.status) ? (
            <AlertTriangle className="size-4 text-amber-600" />
          ) : isApprove ? (
            <CheckCircle2 className="size-4 shrink-0 text-emerald-600 dark:text-emerald-400" />
          ) : (
            <AlertTriangle className="size-4 shrink-0 text-destructive" />
          )}
          <span className="leading-snug">{action.title}</span>
        </div>
      </div>

      <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
        {action.summary}
      </p>

      {editable && (
        <label className="flex items-center gap-2 pt-2 font-medium">
          <input
            type="checkbox"
            className="accent-emerald-600"
            disabled={isBusy}
            checked={selected.length === action.targets.length}
            onChange={(e) =>
              setSelected(
                e.target.checked ? action.targets.map((t) => t.id) : [],
              )
            }
          />
          Chọn tất cả{" "}
          <span className="ml-auto tabular-nums">
            Đã chọn {selected.length}/{action.targets.length}
          </span>
        </label>
      )}
      {visibleTargets.length > 0 ? (
        <ul className="mt-2 max-h-64 overflow-y-auto overscroll-contain space-y-1 rounded-lg border border-border/70 bg-background/80 p-2">
          {visibleTargets.map((target) => (
            <li
              key={target.id}
              className="flex items-center justify-between gap-2 text-[11px]"
            >
              {editable && (
                <input
                  type="checkbox"
                  aria-label={target.label}
                  className="accent-emerald-600"
                  disabled={isBusy}
                  checked={chosen.includes(target.id)}
                  onChange={(e) =>
                    setSelected(
                      e.target.checked
                        ? [...selected, target.id]
                        : selected.filter((id) => id !== target.id),
                    )
                  }
                />
              )}
              <div className="min-w-0 flex-1">
                <span className="block truncate font-medium text-foreground">
                  {target.label}
                </span>
                {target.subtitle ? (
                  <span className="block truncate text-[10.5px] text-muted-foreground">
                    {target.subtitle}
                  </span>
                ) : null}
                {resolved?.succeededIds?.includes(target.id) && (
                  <span className="text-emerald-600">Đã xử lý</span>
                )}
                {resolved?.failedItems
                  ?.filter((i) => i.id === target.id)
                  .map((i) => (
                    <span className="block text-destructive" key={i.id}>
                      {i.message}
                    </span>
                  ))}
                {resolved?.selectedIds && !chosen.includes(target.id) && (
                  <span className="text-muted-foreground">Đã bỏ chọn</span>
                )}
              </div>
              {target.href ? (
                <Link
                  href={target.href}
                  className="shrink-0 text-[10.5px] font-medium text-primary hover:underline"
                >
                  Chi tiết
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      ) : null}
      {action.targets.length > 5 && (
        <button
          type="button"
          onClick={() => setMore(!more)}
          className="my-1.5 text-primary font-medium"
        >
          {more ? "Thu gọn" : `Xem thêm ${hiddenCount} hồ sơ`}
        </button>
      )}
      {!resolved && !expired && (
        <p className="mt-1 text-[11px] text-muted-foreground tabular-nums">
          Hết hạn sau {String(Math.floor(seconds / 60)).padStart(2, "0")}:
          {String(seconds % 60).padStart(2, "0")}
        </p>
      )}

      {!resolved && !expired && action.requiresReason ? (
        <div className="mt-2 space-y-1">
          <label className="block text-[10.5px] font-medium text-foreground">
            Lý do từ chối (bắt buộc tối thiểu 5 ký tự)
          </label>
          <input
            type="text"
            maxLength={1000}
            value={reasonDraft}
            disabled={isBusy}
            onChange={(e) => setReasonDraft(e.target.value)}
            placeholder="Nhập lý do từ chối..."
            className="h-8 w-full rounded-md border border-input bg-background px-2.5 text-xs text-foreground placeholder:text-muted-foreground focus-visible:border-ring focus-visible:outline-none"
          />
        </div>
      ) : null}

      {resolved ? (
        <div
          className={cn(
            "mt-2.5 flex items-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-medium",
            resolved.status === "executed"
              ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300"
              : resolved.status === "failed"
                ? "bg-destructive/15 text-destructive"
                : resolved.status === "cancelled"
                  ? "bg-muted text-muted-foreground"
                  : "bg-amber-500/15 text-amber-700 dark:text-amber-300",
          )}
        >
          {resolved.status === "executed" ? (
            <CheckCircle2 className="size-3.5 shrink-0" />
          ) : (
            <XCircle className="size-3.5 shrink-0" />
          )}
          <span>{resolved.summary}</span>
        </div>
      ) : expired ? (
        <div className="mt-2.5 rounded-md bg-muted px-2 py-1.5 text-[11px] text-muted-foreground">
          Đề xuất đã hết hạn (5 phút).
        </div>
      ) : (
        <div className="mt-2.5 flex flex-wrap items-center gap-2">
          <button
            type="button"
            disabled={
              !selected.length || isBusy || busyToken !== null || reasonInvalid
            }
            onClick={() =>
              onConfirm(
                action,
                selected,
                action.requiresReason ? reasonDraft.trim() : undefined,
              )
            }
            className={cn(
              "inline-flex h-8 items-center gap-1.5 rounded-md px-3 text-xs font-semibold text-white transition-colors disabled:opacity-50",
              isApprove
                ? "bg-emerald-600 hover:bg-emerald-700"
                : "bg-destructive hover:bg-destructive/90",
            )}
          >
            {isBusy ? (
              <Loader2 className="size-3.5 animate-spin" />
            ) : isApprove ? (
              <CheckCircle2 className="size-3.5" />
            ) : (
              <XCircle className="size-3.5" />
            )}
            {isBusy
              ? "Đang xử lý…"
              : `${isApprove ? "Duyệt" : "Từ chối"} ${selected.length} ${action.kind === "ekyc_decision" ? "hồ sơ" : "khoản vay"}`}
          </button>
          <button
            type="button"
            disabled={isBusy}
            onClick={() => onCancel(action)}
            className="inline-flex h-8 items-center rounded-md border border-border bg-background px-2.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground disabled:opacity-50"
          >
            Hủy bỏ
          </button>
        </div>
      )}
      {resolved?.failedItems?.length ||
      (!resolved && expired && selected.length) ? (
        <button
          type="button"
          className="mt-2 font-semibold text-primary"
          disabled={busyToken !== null}
          onClick={() =>
            onRetry(resolved?.failedItems?.map((i) => i.id) ?? selected)
          }
        >
          {resolved ? "Kiểm tra lại các mục lỗi" : "Kiểm tra lại đề xuất"}
        </button>
      ) : null}
    </div>
  );
}
