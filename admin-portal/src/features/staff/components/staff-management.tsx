"use client";

import { FormEvent, useCallback, useEffect, useState } from "react";
import { Plus, RefreshCw, Search } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { PageContainer } from "@/components/layout/page-container";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/features/auth/auth-context";
import { cn } from "@/lib/utils";
import {
  createStaffUser,
  getStaffUsers,
  updateStaffRole,
  updateStaffStatus,
} from "../services/staff-api";
import type { StaffListResponse, StaffRole } from "../types";

const initialForm = {
  email: "",
  fullName: "",
  initialPassword: "",
  role: "EMPLOYEE" as StaffRole,
};

const PAGE_SIZE = 10;

function formatDate(value: string | null) {
  return value
    ? new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(
        new Date(value),
      )
    : "—";
}

export function StaffManagement() {
  const t = useTranslations("staff");
  const { accessToken, user } = useAuth();
  const isAdmin = user?.roles.includes("ADMIN") ?? false;
  const [data, setData] = useState<StaffListResponse | null>(null);
  const [error, setError] = useState("");
  const [form, setForm] = useState(initialForm);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [showCreate, setShowCreate] = useState(false);

  const load = useCallback(async () => {
    if (!accessToken || !isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      setData(await getStaffUsers(accessToken, { limit: PAGE_SIZE, page, search }));
    } catch {
      setError(t("error"));
    } finally {
      setLoading(false);
    }
  }, [accessToken, isAdmin, page, search, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken) return;
    setSaving(true);
    setError("");
    try {
      await createStaffUser(accessToken, form);
      setForm(initialForm);
      setShowCreate(false);
      await load();
    } catch {
      setError(t("createError"));
    } finally {
      setSaving(false);
    }
  }

  async function changeRole(staffUserId: string, role: StaffRole) {
    if (!accessToken) return;
    setSaving(true);
    try {
      await updateStaffRole(accessToken, staffUserId, role);
      await load();
    } catch {
      setError(t("updateError"));
    } finally {
      setSaving(false);
    }
  }

  async function toggleStatus(staffUserId: string, enabled: boolean) {
    if (!accessToken) return;
    setSaving(true);
    try {
      await updateStaffStatus(accessToken, staffUserId, enabled ? "DISABLED" : "ACTIVE");
      await load();
    } catch {
      setError(t("updateError"));
    } finally {
      setSaving(false);
    }
  }

  if (!isAdmin) {
    return <PageContainer><ErrorState message={t("notAllowed")} /></PageContainer>;
  }

  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));

  return (
    <PageContainer className="flex min-h-0 flex-1 flex-col gap-3.5">
      <Card className="shrink-0 border shadow-2xs">
        <CardContent className="p-3.5">
          <div className="flex flex-wrap items-center gap-3">
            <div className="relative grow shrink basis-[260px] xl:max-w-[360px]">
              <Search className="pointer-events-none absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
              <Input
                className="pl-9 h-9 text-sm"
                onChange={(event) => setSearch(event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter") { setPage(1); void load(); } }}
                placeholder={t("search")}
                value={search}
              />
            </div>
            
            <Button onClick={() => { setPage(1); void load(); }} type="button" variant="outline" className="h-9 text-sm">
              {t("searchAction")}
            </Button>
            <div className="flex gap-2">
              <Button onClick={() => setShowCreate((open) => !open)} className="h-9 text-sm gap-1.5">
                <Plus className="h-4 w-4" />
                {t("create")}
              </Button>
              <Button disabled={loading} onClick={() => void load()} variant="outline" className="h-9 text-sm gap-1.5">
                <RefreshCw className={cn("h-4 w-4", loading && "animate-spin")} />
                {t("refresh")}
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      {showCreate ? (
        <Card className="shrink-0 border shadow-xs">
          <CardContent className="p-4">
            <form className="grid gap-3 md:grid-cols-2 xl:grid-cols-4" onSubmit={submit}>
              <Input
                autoComplete="name"
                onChange={(event) => setForm((current) => ({ ...current, fullName: event.target.value }))}
                placeholder={t("form.fullName")}
                required
                value={form.fullName}
              />
              <Input
                autoComplete="email"
                onChange={(event) => setForm((current) => ({ ...current, email: event.target.value }))}
                placeholder={t("form.email")}
                required
                type="email"
                value={form.email}
              />
              <Input
                autoComplete="new-password"
                minLength={12}
                onChange={(event) => setForm((current) => ({ ...current, initialPassword: event.target.value }))}
                placeholder={t("form.initialPassword")}
                required
                type="password"
                value={form.initialPassword}
              />
              <div className="flex gap-2">
                <Button className="flex-1" disabled={saving} type="submit">{t("form.submit")}</Button>
                <Button onClick={() => setShowCreate(false)} type="button" variant="outline">{t("form.cancel")}</Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      {error ? <ErrorState message={error} onAction={() => void load()} /> : null}
      {loading ? <Card><CardContent className="p-6 text-sm text-muted-foreground">{t("loading")}</CardContent></Card> : null}
      {!loading && !error && !data?.items.length ? <EmptyState message={t("empty")} /> : null}
      {!loading && data?.items.length ? (
        <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden border shadow-xs">
          <div className="flex-1 min-h-0 overflow-auto scrollbar-thin">
            <table className="w-full min-w-[900px] text-left text-sm border-collapse">
              <thead className="sticky top-0 z-10 border-b border-border bg-primary-soft/45 text-[13px] font-semibold uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-center w-12">STT</th>
                  {["name", "email", "role", "status", "lastLogin", "created", "actions"].map((key) => (
                    <th className="px-4 py-3 font-medium" key={key}>{t(`columns.${key}`)}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.items.map((staff, index) => (
                  <tr className="transition-colors hover:bg-primary-soft/25" key={staff.id}>
                    <td className="px-4 py-3 text-center font-mono text-xs text-muted-foreground font-medium">
                      {(page - 1) * PAGE_SIZE + index + 1}
                    </td>
                    <td className="px-4 py-3 font-medium text-foreground">{staff.fullName}</td>
                    <td className="px-4 py-3 text-muted-foreground">{staff.email}</td>
                    <td className="px-4 py-3">
                      <Select disabled={saving} onValueChange={(value) => void changeRole(staff.id, value as StaffRole)} value={staff.role}>
                        <SelectTrigger aria-label={t("columns.role")} className="h-8 w-[140px] text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ADMIN">{t("roles.ADMIN")}</SelectItem>
                          <SelectItem value="EMPLOYEE">{t("roles.EMPLOYEE")}</SelectItem>
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="px-4 py-3">
                      <Badge className={staff.status === "ACTIVE" ? "border-success/30 bg-success/10 text-success font-semibold" : "border-destructive/30 bg-destructive/10 text-destructive font-semibold"} variant="outline">
                        {t(`status.${staff.status}`)}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{formatDate(staff.lastLoginAt)}</td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">{formatDate(staff.createdAt)}</td>
                    <td className="px-4 py-3">
                      <Button disabled={saving} onClick={() => void toggleStatus(staff.id, staff.status === "ACTIVE")} size="sm" variant="outline">
                        {staff.status === "ACTIVE" ? t("disable") : t("enable")}
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          <div className="shrink-0 border-t border-border px-4 py-2.5 text-sm text-muted-foreground bg-card flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
            <span>{t("total", { count: data.total })}</span>
            <div className="flex items-center gap-1.5">
              <Button
                size="sm"
                variant="outline"
                disabled={page <= 1}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
                className="h-8 px-2.5 text-xs font-medium"
              >
                Trước
              </Button>
              {Array.from({ length: totalPages }, (_, i) => i + 1).map((p) => (
                <Button
                  key={p}
                  size="sm"
                  variant={p === page ? "default" : "outline"}
                  onClick={() => setPage(p)}
                  className={cn(
                    "h-8 min-w-8 px-2 text-xs font-medium",
                    p === page ? "bg-primary text-primary-foreground font-semibold" : "hover:bg-muted"
                  )}
                >
                  {p}
                </Button>
              ))}
              <Button
                size="sm"
                variant="outline"
                disabled={page >= totalPages}
                onClick={() => setPage((p) => p + 1)}
                className="h-8 px-2.5 text-xs font-medium"
              >
                Tiếp
              </Button>
            </div>
          </div>
        </Card>
      ) : null}
    </PageContainer>
  );
}
