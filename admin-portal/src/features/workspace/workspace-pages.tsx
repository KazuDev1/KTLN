"use client";
import { useCallback, useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useParams, useRouter } from "next/navigation";
import { PageContainer } from "@/components/layout/page-container";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { useAuth } from "@/features/auth/auth-context";
import { displayText } from "@/lib/display-labels";
import { WorkspacePanel } from "./workspace-panel";
import { workspaceRequest, type Row } from "./workspace-api";
import { useMetadataWrites } from "./use-metadata-writes";
import { TableSkeleton } from "@/components/feedback/skeleton-presets";

const types = [
  "LOAN",
  "SCHEDULE",
  "DISBURSEMENT",
  "PAYMENT",
  "REFUND",
  "PAYOUT",
  "COMPLAINT",
  "DOCUMENT",
  "OTHER",
];
export function WorkspacePage({
  mode,
}: {
  mode: "support" | "documents" | "sync-drift" | "notifications" | "blockchain";
}) {
  const t = useTranslations("workspace");
  const { hasPermission } = useAuth();
  const metadataWrites = useMetadataWrites();
  const router = useRouter();
  const requestKey = useRef<string | null>(null);
  const [editing, setEditing] = useState<Row | null>(null);
  const [revision, setRevision] = useState(0);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const allowed = hasPermission(
    ["documents", "sync-drift"].includes(mode)
      ? "SYSTEM_CONFIG_MANAGE"
      : mode === "support"
        ? "SUPPORT_MANAGE"
        : "FINANCIAL_DATA_READ",
  );
  if (!allowed)
    return (
      <PageContainer>
        <p role="alert">{t("forbidden")}</p>
      </PageContainer>
    );
  async function submit(form: FormData) {
    if (!metadataWrites) return;
    setBusy(true);
    setMessage("");
    try {
      if (mode === "support") {
        requestKey.current ??= crypto.randomUUID();
        await workspaceRequest("support", "POST", {
          customerId: form.get("customerId"),
          ...(form.get("loanId") ? { loanId: form.get("loanId") } : {}),
          type: form.get("type"),
          subject: form.get("subject"),
          description: form.get("description"),
          requestKey: requestKey.current,
        });
        requestKey.current = null;
      } else
        await workspaceRequest(
          editing ? `documents/${editing.id}` : "documents",
          editing ? "PATCH" : "POST",
          {
            code: form.get("code"),
            name: form.get("name"),
            description: form.get("description"),
            productReference: form.get("productReference"),
            requirement: form.get("requirement"),
            displayOrder: Number(form.get("displayOrder")),
            ...(editing ? { version: editing.version } : {}),
          },
        );
      setMessage(t("saved"));
      setEditing(null);
      setRevision((r) => r + 1);
    } catch {
      setMessage(t("saveError"));
    } finally {
      setBusy(false);
    }
  }
  return (
    <PageContainer>
      <h1 className="text-2xl font-semibold">{t(`titles.${mode}`)}</h1>
      {!metadataWrites && (
        <p role="status" className="rounded border p-3">
          {t("readOnlyAcceptance")}
        </p>
      )}
      {mode === "support" && (
        <p className="text-muted-foreground">{t("supportBoundary")}</p>
      )}
      {mode === "documents" && (
        <p className="rounded border p-3">{t("draftBoundary")}</p>
      )}
      {(mode === "documents" ||
        (mode === "support" && hasPermission("SUPPORT_MANAGE"))) && (
        <details className="rounded border bg-card p-4" open={!!editing}>
          <summary className="cursor-pointer font-medium">
            {t(editing ? "editDraft" : "create")}
          </summary>
          <form
            key={String(editing?.id ?? revision)}
            className="mt-4 grid gap-3 sm:grid-cols-2"
            onSubmit={(event) => {
              event.preventDefault();
              void submit(new FormData(event.currentTarget));
            }}
          >
            {mode === "support" ? (
              <>
                <Field
                  name="customerId"
                  label={t("fields.customerId")}
                  required
                />
                <Field name="loanId" label={t("fields.loanId")} />
                <label>
                  {t("fields.type")}
                  <select
                    className="mt-1 w-full rounded border bg-background p-2"
                    name="type"
                  >
                    {types.map((type) => (
                      <option key={type} value={type}>
                        {t(`types.${type}`)}
                      </option>
                    ))}
                  </select>
                </label>
                <Field
                  name="subject"
                  label={t("fields.subject")}
                  maxLength={160}
                  required
                />
              </>
            ) : (
              <>
                <Field
                  name="code"
                  label={t("fields.code")}
                  defaultValue={String(editing?.code ?? "")}
                  required
                />
                <Field
                  name="name"
                  label={t("fields.name")}
                  defaultValue={String(editing?.name ?? "")}
                  required
                />
                <Field
                  name="productReference"
                  label={t("fields.productReference")}
                  defaultValue={String(editing?.productReference ?? "")}
                />
                <label>
                  {t("fields.requirement")}
                  <select
                    className="mt-1 w-full rounded border bg-background p-2"
                    name="requirement"
                    defaultValue={String(editing?.requirement ?? "OPTIONAL")}
                  >
                    <option value="OPTIONAL">Tùy chọn</option>
                    <option value="REQUIRED">Bắt buộc</option>
                  </select>
                </label>
                <Field
                  name="displayOrder"
                  label={t("fields.displayOrder")}
                  type="number"
                  defaultValue={String(editing?.displayOrder ?? 0)}
                  required
                />
              </>
            )}
            <label className="sm:col-span-2">
              {t("fields.description")}
              <Textarea
                name="description"
                maxLength={mode === "support" ? 2000 : 1000}
                defaultValue={String(editing?.description ?? "")}
                required={mode === "support"}
              />
            </label>
            <Button disabled={busy || !metadataWrites} type="submit">
              {t(busy ? "saving" : "save")}
            </Button>
          </form>
        </details>
      )}
      {message && <p role="status">{message}</p>}
      {mode === "documents" && editing && (
        <WorkspacePanel
          path={`documents/${editing.id}/history`}
          title={t("sections.activity")}
          filter="none"
        />
      )}
      <WorkspacePanel
        path={mode}
        title={t(`titles.${mode}`)}
        filter={
          mode === "support"
            ? "search"
            : mode === "notifications"
              ? "read"
              : "none"
        }
        refreshKey={revision}
        actionLabel={
          mode === "notifications"
            ? t("markRead")
            : mode === "documents"
              ? t("editDraft")
              : undefined
        }
        onSelect={
          mode === "support"
            ? (row) =>
                router.push(`/support/${encodeURIComponent(String(row.id))}`)
            : mode === "documents" && metadataWrites
              ? setEditing
              : mode === "notifications" && metadataWrites
                ? async (row) => {
                    try {
                      await workspaceRequest(
                        `notifications/${row.id}/read`,
                        "POST",
                      );
                      setRevision((r) => r + 1);
                      window.dispatchEvent(
                        new Event("admin-notifications-change"),
                      );
                    } catch {
                      setMessage(t("saveError"));
                    }
                  }
                : undefined
        }
      />
      {mode === "support" && <p>{t("supportDetailHint")}</p>}
    </PageContainer>
  );
}
function Field({
  label,
  ...props
}: { label: string } & React.ComponentProps<typeof Input>) {
  return (
    <label>
      {label}
      <Input className="mt-1" {...props} />
    </label>
  );
}

export function SupportDetailPage() {
  const t = useTranslations("workspace");
  const { id } = useParams<{ id: string }>();
  const { hasPermission } = useAuth();
  const metadataWrites = useMetadataWrites();
  const [item, setItem] = useState<Row | null>(null);
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const load = useCallback(
    async (signal?: AbortSignal) => {
      setBusy(true);
      setMessage("");
      setItem(null);
      try {
        const result = await workspaceRequest<Row>(
          `support/${encodeURIComponent(id)}`,
        );
        if (!signal?.aborted) setItem(result);
      } catch {
        if (!signal?.aborted) setMessage(t("error"));
      } finally {
        if (!signal?.aborted) setBusy(false);
      }
    },
    [id, t],
  );
  useEffect(() => {
    if (!hasPermission("SUPPORT_MANAGE")) return;
    const controller = new AbortController();
    queueMicrotask(() => {
      if (!controller.signal.aborted) void load(controller.signal);
    });
    return () => controller.abort();
  }, [load, hasPermission]);
  async function update(form: FormData) {
    if (!item || !metadataWrites) return;
    if (
      ["RESOLVED", "REJECTED", "CLOSED"].includes(String(form.get("status"))) &&
      !window.confirm(t("confirmStatus"))
    )
      return;
    setBusy(true);
    try {
      setItem(
        await workspaceRequest<Row>(
          `support/${encodeURIComponent(id)}`,
          "PATCH",
          {
            version: item.version,
            status: form.get("status"),
            assigneeId: form.get("assigneeId"),
            ...(form.get("note") ? { note: form.get("note") } : {}),
          },
        ),
      );
      setMessage(t("saved"));
    } catch {
      setMessage(t("conflict"));
    } finally {
      setBusy(false);
    }
  }
  if (!hasPermission("SUPPORT_MANAGE"))
    return (
      <PageContainer>
        <p>{t("forbidden")}</p>
      </PageContainer>
    );
  return (
    <PageContainer>
      <h1 className="text-2xl font-semibold">{t("titles.support")}</h1>
      <p>{t("supportBoundary")}</p>
      {!metadataWrites && <p role="status">{t("readOnlyAcceptance")}</p>}
      {busy && !item && <TableSkeleton rows={3} />}
      <Button disabled={busy} onClick={() => void load()}>
        {t("loadTicket")}
      </Button>
      {message && <p role="status">{message}</p>}
      {item && (
        <>
          <Card>
            <CardHeader>
              <CardTitle>{String(item.subject)}</CardTitle>
            </CardHeader>
            <CardContent>
              <p>{String(item.description)}</p>
              <p>
                {displayText(item.status)} · v{String(item.version)}
              </p>
              <div className="my-3 flex gap-4">
                <Link
                  className="underline"
                  href={`/${item.customerKind === "investor" ? "investors" : "borrowers"}/${encodeURIComponent(String(item.customerId))}`}
                >
                  {t("customer360")}
                </Link>
                {item.loanId != null && (
                  <Link
                    className="underline"
                    href={`/loan-applications/${encodeURIComponent(String(item.loanId))}`}
                  >
                    {t("sections.loans")}
                  </Link>
                )}
              </div>
              <form
                key={String(item.version)}
                className="space-y-3"
                onSubmit={(event) => {
                  event.preventDefault();
                  void update(new FormData(event.currentTarget));
                }}
              >
                <label>
                  {t("status")}
                  <select
                    className="ml-3 rounded border bg-background p-2"
                    name="status"
                    defaultValue={String(item.status)}
                  >
                    {(item.allowedStatuses as string[]).map((status) => (
                      <option key={status} value={status}>
                        {t.has(`statuses.${status}`)
                          ? t(`statuses.${status}`)
                          : status}
                      </option>
                    ))}
                  </select>
                </label>
                <Field
                  name="assigneeId"
                  label={t("fields.assigneeId")}
                  defaultValue={String(item.assigneeId ?? "")}
                />
                <label>
                  {t("note")}
                  <Textarea name="note" maxLength={2000} />
                </label>
                <Button
                  disabled={
                    busy ||
                    !metadataWrites ||
                    item.status === "CLOSED" ||
                    !hasPermission("SUPPORT_MANAGE")
                  }
                  type="submit"
                >
                  {t("save")}
                </Button>
              </form>
            </CardContent>
          </Card>
          <h2 className="font-semibold">{t("sections.activity")}</h2>
          <WorkspacePanel
            key={String(item.version)}
            path={`support/${encodeURIComponent(id)}/history`}
            title={t("sections.activity")}
            filter="none"
          />
        </>
      )}
    </PageContainer>
  );
}
