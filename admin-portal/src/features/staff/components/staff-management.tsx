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
import { PageHeader } from "@/components/layout/page-header";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { useAuth } from "@/features/auth/auth-context";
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
  const [showCreate, setShowCreate] = useState(false);

  const load = useCallback(async () => {
    if (!accessToken || !isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      setData(await getStaffUsers(accessToken, { limit: 20, page: 1, search }));
    } catch {
      setError(t("error"));
    } finally {
      setLoading(false);
    }
  }, [accessToken, isAdmin, search, t]);

  useEffect(() => {
    // This request synchronizes staff list state with the protected API.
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

  return (
    <PageContainer className="space-y-5">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <>
            <Button disabled={loading} onClick={() => void load()} variant="outline">
              <RefreshCw className="h-4 w-4" />
              {t("refresh")}
            </Button>
            <Button onClick={() => setShowCreate((open) => !open)}>
              <Plus className="h-4 w-4" />
              {t("create")}
            </Button>
          </>
        }
      />

      {showCreate ? (
        <Card>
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

      <Card>
        <CardContent className="flex gap-2 p-4">
          <Input
            onChange={(event) => setSearch(event.target.value)}
            onKeyDown={(event) => { if (event.key === "Enter") void load(); }}
            placeholder={t("search")}
            value={search}
          />
          <Button onClick={() => void load()} type="button" variant="outline">
            <Search className="h-4 w-4" />
            {t("searchAction")}
          </Button>
        </CardContent>
      </Card>

      {error ? <ErrorState message={error} onAction={() => void load()} /> : null}
      {loading ? <Card><CardContent className="p-6 text-sm text-muted-foreground">{t("loading")}</CardContent></Card> : null}
      {!loading && !error && !data?.items.length ? <EmptyState message={t("empty")} /> : null}
      {!loading && data?.items.length ? (
        <Card className="min-h-[23rem] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[900px] text-left text-sm">
              <thead className="border-b border-border bg-primary-soft/45">
                <tr>{["name", "email", "role", "status", "lastLogin", "created", "actions"].map((key) => <th className="px-4 py-3 font-medium" key={key}>{t(`columns.${key}`)}</th>)}</tr>
              </thead>
              <tbody className="divide-y">
                {data.items.map((staff) => (
                  <tr className="transition-colors hover:bg-primary-soft/25" key={staff.id}>
                    <td className="px-4 py-3 font-medium">{staff.fullName}</td>
                    <td className="px-4 py-3 text-muted-foreground">{staff.email}</td>
                    <td className="px-4 py-3">
                      <Select disabled={saving} onValueChange={(value) => void changeRole(staff.id, value as StaffRole)} value={staff.role}>
                        <SelectTrigger aria-label={t("columns.role")} className="h-9 w-[150px] text-xs">
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ADMIN">{t("roles.ADMIN")}</SelectItem>
                          <SelectItem value="EMPLOYEE">{t("roles.EMPLOYEE")}</SelectItem>
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="px-4 py-3"><Badge className={staff.status === "ACTIVE" ? "border-success/30 bg-success/10 text-success" : "border-destructive/30 bg-destructive/10 text-destructive"} variant="outline">{t(`status.${staff.status}`)}</Badge></td>
                    <td className="px-4 py-3 text-muted-foreground">{formatDate(staff.lastLoginAt)}</td>
                    <td className="px-4 py-3 text-muted-foreground">{formatDate(staff.createdAt)}</td>
                    <td className="px-4 py-3"><Button disabled={saving} onClick={() => void toggleStatus(staff.id, staff.status === "ACTIVE")} size="sm" variant="outline">{staff.status === "ACTIVE" ? t("disable") : t("enable")}</Button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <p className="border-t px-4 py-3 text-sm text-muted-foreground">{t("total", { count: data.total })}</p>
        </Card>
      ) : null}
    </PageContainer>
  );
}
