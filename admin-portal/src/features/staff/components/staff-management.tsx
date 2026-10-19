"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { TableSkeleton } from "@/components/feedback/skeleton-presets";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  ExportExcelButton,
  FilterCard,
  FilterSearch,
  ImportExcelButton,
  RefreshToolbarButton,
} from "@/components/toolbar/filter-card";
import { useAuth } from "@/features/auth/auth-context";
import { formatDate } from "@/lib/business-format";
import { exportToExcel } from "@/lib/export-excel";
import { getPaginationPages } from "@/lib/pagination";
import { cn } from "@/lib/utils";
import {
  createStaffUser,
  getStaffUsers,
  updateStaffRole,
  updateStaffStatus,
} from "../services/staff-api";
import type { StaffListResponse, StaffRole, StaffUser } from "../types";

const PAGE_SIZE = 10;

export function StaffManagement() {
  const t = useTranslations("staff");
  const { accessToken, user, hasPermission } = useAuth();
  const isAdmin = user?.roles.includes("ADMIN") ?? false;
  const [data, setData] = useState<StaffListResponse | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [search, setSearch] = useState("");
  const [page, setPage] = useState(1);
  const [roleChange, setRoleChange] = useState<{
    staff: StaffUser;
    role: StaffRole;
  } | null>(null);
  const [roleChangeError, setRoleChangeError] = useState("");
  const [statusChange, setStatusChange] = useState<{
    staff: StaffUser;
    status: "ACTIVE" | "DISABLED";
  } | null>(null);
  const [statusChangeError, setStatusChangeError] = useState("");

  const load = useCallback(async () => {
    if (!accessToken || !isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      setData(
        await getStaffUsers(accessToken, { limit: PAGE_SIZE, page, search }),
      );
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

  function requestRoleChange(staff: StaffUser, role: StaffRole) {
    if (saving || role === staff.role) return;
    setRoleChangeError("");
    setRoleChange({ staff, role });
  }

  function requestStatusChange(staff: StaffUser) {
    if (saving) return;
    setStatusChangeError("");
    setStatusChange({
      staff,
      status: staff.status === "ACTIVE" ? "DISABLED" : "ACTIVE",
    });
  }

  function staffActionError(caught: unknown) {
    const code =
      typeof caught === "object" && caught !== null && "code" in caught
        ? caught.code
        : undefined;
    if (code === "STAFF_ADMIN_SELF_DEMOTION_FORBIDDEN") {
      return t("roleChangeErrors.selfDemotion");
    }
    if (code === "STAFF_SELF_DISABLE_FORBIDDEN") {
      return t("selfDisableNotAllowed");
    }
    if (code === "STAFF_LAST_ADMIN_REQUIRED") {
      return t("roleChangeErrors.lastAdmin");
    }
    if (code === "STAFF_ACCOUNT_CHANGED") {
      return t("roleChangeErrors.accountChanged");
    }
    return t("updateError");
  }

  async function confirmRoleChange() {
    if (!accessToken || !roleChange || saving) return;
    setSaving(true);
    setRoleChangeError("");
    try {
      const updated = await updateStaffRole(
        accessToken,
        roleChange.staff.id,
        roleChange.role,
      );
      setData((current) =>
        current
          ? {
              ...current,
              items: current.items.map((staff) =>
                staff.id === updated.id
                  ? { ...staff, role: updated.role }
                  : staff,
              ),
            }
          : current,
      );
      setRoleChange(null);
    } catch (caught: unknown) {
      await load();
      setRoleChangeError(staffActionError(caught));
    } finally {
      setSaving(false);
    }
  }

  async function confirmStatusChange() {
    if (!accessToken || !statusChange || saving) return;
    setSaving(true);
    setStatusChangeError("");
    try {
      await updateStaffStatus(
        accessToken,
        statusChange.staff.id,
        statusChange.status,
      );
      setStatusChange(null);
      await load();
    } catch (caught: unknown) {
      await load();
      setStatusChangeError(staffActionError(caught));
    } finally {
      setSaving(false);
    }
  }

  if (!isAdmin) {
    return (
      <PageContainer>
        <ErrorState message={t("notAllowed")} />
      </PageContainer>
    );
  }

  const totalPages = Math.max(1, Math.ceil((data?.total ?? 0) / PAGE_SIZE));

  const handleExport = () =>
    exportToExcel(
      "danh_sach_nhan_vien",
      [
        t("columns.name"),
        t("columns.email"),
        t("columns.role"),
        t("columns.status"),
        t("columns.lastLogin"),
      ],
      (data?.items ?? []).map((staff) => [
        staff.fullName,
        staff.email,
        t(`roles.${staff.role}`),
        t(`status.${staff.status}`),
        staff.lastLoginAt ?? "",
      ]),
    );

  const importHeaders = [
    t("form.fullName"),
    t("form.email"),
    t("form.initialPassword"),
  ];

  const handleImport = async (rows: string[][]) => {
    if (!accessToken) return { created: 0, failed: rows.length };
    let created = 0;
    let failed = 0;
    for (const row of rows) {
      const [fullName, email, initialPassword] = row;
      if (!fullName || !email || !initialPassword) {
        failed += 1;
        continue;
      }
      try {
        await createStaffUser(accessToken, {
          email,
          fullName,
          initialPassword,
          role: "EMPLOYEE",
        });
        created += 1;
      } catch {
        failed += 1;
      }
    }
    if (created) await load();
    return { created, failed };
  };

  return (
    <PageContainer className="flex min-h-0 flex-1 flex-col gap-3.5">
      <PageHeader
        actions={
          hasPermission("USER_CREATE") ? (
            <Button asChild className="gap-1.5" size="sm">
              <Link href="/users/new">
                <Plus className="h-3.5 w-3.5" />
                <span>{t("create")}</span>
              </Link>
            </Button>
          ) : undefined
        }
        description={t("description")}
        eyebrow="Quản trị nhân viên"
        title={t("title")}
      />

      <FilterCard
        onSubmit={(event) => {
          event.preventDefault();
          setPage(1);
          void load();
        }}
      >
        <FilterSearch
          label={t("search")}
          onChange={setSearch}
          placeholder={t("search")}
          value={search}
        />
        <Button size="sm" type="submit" variant="outline">
          {t("searchAction")}
        </Button>
        {hasPermission("USER_CREATE") && (
          <Button asChild className="gap-1.5" size="sm">
            <Link href="/users/new">
              <Plus className="h-3.5 w-3.5" />
              <span>{t("create")}</span>
            </Link>
          </Button>
        )}
        <RefreshToolbarButton loading={loading} onClick={() => void load()} />
        <ExportExcelButton
          disabled={loading || !data?.items.length}
          onClick={handleExport}
        />
        {hasPermission("USER_CREATE") && (
          <ImportExcelButton
            entityLabel={t("title")}
            onImport={handleImport}
            sampleRow={[
              "Nguyễn Văn A",
              "nguyenvana@fusiondream.tech",
              "MatKhau@123456",
            ]}
            templateFilename="mau_import_nhan_vien"
            templateHeaders={importHeaders}
            templateSheet="Nhân viên"
          />
        )}
      </FilterCard>

      {error ? (
        <ErrorState message={error} onAction={() => void load()} />
      ) : null}
      {loading ? <TableSkeleton rows={5} /> : null}
      {!loading && !error && !data?.items.length ? (
        <EmptyState message={t("empty")} />
      ) : null}
      {!loading && data?.items.length ? (
        <Card className="flex min-h-[23rem] flex-1 flex-col overflow-hidden border shadow-xs">
          <div className="flex-1 min-h-0 overflow-auto scrollbar-thin">
            <table className="w-full min-w-[900px] text-left text-sm border-collapse">
              <thead className="sticky top-0 z-10 border-b border-border bg-primary-soft/45 text-[13px] font-semibold uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3 text-center w-12">STT</th>
                  {[
                    "name",
                    "email",
                    "role",
                    "status",
                    "lastLogin",
                    "created",
                    "actions",
                  ].map((key) => (
                    <th className="px-4 py-3 font-medium" key={key}>
                      {t(`columns.${key}`)}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.items.map((staff, index) => (
                  <tr
                    className="transition-colors hover:bg-primary-soft/25"
                    key={staff.id}
                  >
                    <td className="px-4 py-3 text-center font-mono text-xs text-muted-foreground font-medium">
                      {(page - 1) * PAGE_SIZE + index + 1}
                    </td>
                    <td className="px-4 py-3 font-medium text-foreground">
                      {staff.fullName}
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {staff.email}
                    </td>
                    <td className="px-4 py-3">
                      <Select
                        disabled={
                          saving ||
                          !hasPermission("USER_UPDATE") ||
                          (staff.id === user?.id && staff.role === "ADMIN")
                        }
                        onValueChange={(value) =>
                          requestRoleChange(staff, value as StaffRole)
                        }
                        value={staff.role}
                      >
                        <SelectTrigger
                          aria-label={
                            staff.id === user?.id && staff.role === "ADMIN"
                              ? t("roleChangeErrors.selfDemotion")
                              : t("columns.role")
                          }
                          className="h-8 w-[140px] text-xs"
                          title={
                            staff.id === user?.id && staff.role === "ADMIN"
                              ? t("roleChangeErrors.selfDemotion")
                              : undefined
                          }
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent>
                          <SelectItem value="ADMIN">
                            {t("roles.ADMIN")}
                          </SelectItem>
                          <SelectItem value="EMPLOYEE">
                            {t("roles.EMPLOYEE")}
                          </SelectItem>
                        </SelectContent>
                      </Select>
                    </td>
                    <td className="px-4 py-3">
                      <Badge
                        className={
                          staff.status === "ACTIVE"
                            ? "border-success/30 bg-success/10 text-success font-semibold"
                            : "border-destructive/30 bg-destructive/10 text-destructive font-semibold"
                        }
                        variant="outline"
                      >
                        {t(`status.${staff.status}`)}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {formatDate(staff.lastLoginAt)}
                    </td>
                    <td className="px-4 py-3 text-xs text-muted-foreground">
                      {formatDate(staff.createdAt)}
                    </td>
                    <td className="px-4 py-3">
                      <Button
                        disabled={
                          saving ||
                          !hasPermission("USER_UPDATE") ||
                          (staff.id === user?.id && staff.status === "ACTIVE")
                        }
                        onClick={() => requestStatusChange(staff)}
                        size="sm"
                        title={
                          staff.id === user?.id && staff.status === "ACTIVE"
                            ? t("selfDisableNotAllowed")
                            : undefined
                        }
                        variant="outline"
                      >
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
              {getPaginationPages(page, totalPages).map((pageItem, idx) =>
                typeof pageItem === "number" ? (
                  <Button
                    key={pageItem}
                    size="sm"
                    variant={pageItem === page ? "default" : "outline"}
                    onClick={() => setPage(pageItem)}
                    className={cn(
                      "h-8 min-w-8 px-2 text-xs font-medium",
                      pageItem === page
                        ? "bg-primary text-primary-foreground font-semibold"
                        : "hover:bg-muted",
                    )}
                  >
                    {pageItem}
                  </Button>
                ) : (
                  <span
                    key={`ellipsis-${idx}`}
                    className="select-none px-1 text-xs text-muted-foreground"
                  >
                    ...
                  </span>
                ),
              )}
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

      <Dialog
        onOpenChange={(open) => {
          if (!open && !saving) {
            setRoleChange(null);
            setRoleChangeError("");
          }
        }}
        open={Boolean(roleChange)}
      >
        <DialogContent>
          <DialogTitle>{t("roleChangeTitle")}</DialogTitle>
          <DialogDescription>
            {roleChange ? (
              <>
                <span>
                  {t("roleChangeDescription", {
                    name: roleChange.staff.fullName,
                    currentRole: t(`roles.${roleChange.staff.role}`),
                    newRole: t(`roles.${roleChange.role}`),
                  })}
                </span>
                <span className="mt-2 block">
                  {roleChange.role === "ADMIN"
                    ? t("roleChangeAdminWarning")
                    : t("roleChangeEmployeeWarning")}
                </span>
              </>
            ) : null}
          </DialogDescription>
          {roleChangeError ? (
            <p className="text-sm text-destructive" role="alert">
              {roleChangeError}
            </p>
          ) : null}
          <div className="mt-5 flex justify-end gap-2">
            <Button
              disabled={saving}
              onClick={() => setRoleChange(null)}
              variant="outline"
            >
              {t("cancelRoleChange")}
            </Button>
            <Button disabled={saving} onClick={() => void confirmRoleChange()}>
              {saving ? t("savingRoleChange") : t("confirmRoleChange")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog
        onOpenChange={(open) => {
          if (!open && !saving) {
            setStatusChange(null);
            setStatusChangeError("");
          }
        }}
        open={Boolean(statusChange)}
      >
        <DialogContent>
          <DialogTitle>{t("statusChangeTitle")}</DialogTitle>
          <DialogDescription>
            {statusChange
              ? t("statusChangeDescription", {
                  name: statusChange.staff.fullName,
                  currentStatus: t(`status.${statusChange.staff.status}`),
                  newStatus: t(`status.${statusChange.status}`),
                })
              : null}
          </DialogDescription>
          {statusChangeError ? (
            <p className="text-sm text-destructive" role="alert">
              {statusChangeError}
            </p>
          ) : null}
          <div className="mt-5 flex justify-end gap-2">
            <Button
              disabled={saving}
              onClick={() => setStatusChange(null)}
              variant="outline"
            >
              {t("cancelStatusChange")}
            </Button>
            <Button
              disabled={saving}
              onClick={() => void confirmStatusChange()}
              variant={
                statusChange?.status === "DISABLED" ? "destructive" : "default"
              }
            >
              {saving ? t("savingStatusChange") : t("confirmStatusChange")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
