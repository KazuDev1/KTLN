"use client";
import { PermissionMatrix } from "@/features/workspace/permission-matrix";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { roleLabel, roleDescription, permissionLabel } from "../role-labels";
import { ArrowLeft, CheckCircle2, ShieldCheck, UserCog, Users } from "lucide-react";
import { SummaryCard } from "@/components/cards/summary-card";
import { SectionCard } from "@/components/cards/section-card";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { ErrorState } from "@/components/feedback/error-state";
import { TableSkeleton } from "@/components/feedback/skeleton-presets";
import {
  ExportExcelButton,
  FilterCard,
  FilterSearch,
  RefreshToolbarButton,
} from "@/components/toolbar/filter-card";
import { useAuth } from "@/features/auth/auth-context";
import { exportToExcel } from "@/lib/export-excel";
import { cn } from "@/lib/utils";
import { getStaffRoleCatalog } from "../services/oversight-api";
import type { RoleCatalogResponse } from "../types";

const roleExportHeaders = [
  "Mã vai trò",
  "Mô tả",
  "Số nhân viên",
  "Nhân viên đang hoạt động",
  "Quyền hạn",
];

export function RolesPage() {
  const t = useTranslations("oversight.roles");
  const locale = useLocale();
  const { accessToken, user, hasPermission } = useAuth();
  const isAdmin =
    user?.actorType === "STAFF" &&
    user.roles.includes("ADMIN") &&
    hasPermission("USER_MANAGE");
  const [data, setData] = useState<RoleCatalogResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");

  const load = useCallback(async () => {
    if (!accessToken || !isAdmin) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      setData(await getStaffRoleCatalog(accessToken));
    } catch {
      setError(t("error"));
    } finally {
      setLoading(false);
    }
  }, [accessToken, isAdmin, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const roles = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!data) return [];
    if (!keyword) return data.roles;
    return data.roles.filter(
      (role) =>
        role.code.toLowerCase().includes(keyword) ||
        role.description.toLowerCase().includes(keyword) ||
        roleLabel(role.code, locale).toLowerCase().includes(keyword) ||
        roleDescription(role.code, role.description, locale)
          .toLowerCase()
          .includes(keyword) ||
        role.permissions.some(
          (permission) =>
            permission.toLowerCase().includes(keyword) ||
            permissionLabel(permission, locale).toLowerCase().includes(keyword),
        ),
    );
  }, [data, search, locale]);

  if (!isAdmin) {
    return (
      <PageContainer>
        <ErrorState message={t("notAllowed")} />
      </PageContainer>
    );
  }

  if (loading && !data) {
    return (
      <PageContainer>
        <TableSkeleton rows={6} />
      </PageContainer>
    );
  }
  if (!data) {
    return (
      <PageContainer>
        <ErrorState
          message={error || t("error")}
          onAction={() => void load()}
        />
      </PageContainer>
    );
  }

  const totalStaff = data.roles.reduce(
    (total, role) => total + role.staffCount,
    0,
  );

  const summaryCards = [
    {
      key: "staffRoles",
      label: t("kpis.staffRoles"),
      value: String(data.roles.length),
      icon: UserCog,
      cardClass: "",
      iconClass: "text-primary",
      iconBgClass: "rounded-lg border border-border/60 bg-primary/10 p-2",
    },
    {
      key: "totalStaff",
      label: t("kpis.totalStaff"),
      value: String(totalStaff),
      icon: Users,
      cardClass: "",
      iconClass: "text-primary",
      iconBgClass: "rounded-lg border border-border/60 bg-primary/10 p-2",
    },
    {
      key: "permissions",
      label: t("kpis.permissions"),
      value: String(data.permissions.length),
      icon: ShieldCheck,
      cardClass: "",
      iconClass: "text-success",
      iconBgClass: "rounded-lg border border-border/60 bg-emerald-500/10 p-2",
    },
  ];

  const handleExport = () =>
    exportToExcel(
      "danh_sach_vai_tro",
      roleExportHeaders,
      data.roles.map((role) => [
        role.code,
        role.description,
        role.staffCount,
        role.activeStaffCount,
        role.permissions.join(", "),
      ]),
    );

  return (
    <PageContainer className="flex-none [&>*]:shrink-0">
      <PageHeader
        title={t("title")}
        description={
          locale === "vi"
            ? "Quản lý danh mục vai trò nhân sự và ma trận phân quyền hệ thống."
            : "Manage staff roles catalog and system permission matrix."
        }
        actions={
          <Button asChild size="sm" variant="outline">
            <Link href="/settings">
              <ArrowLeft className="h-3.5 w-3.5" />
              Quay lại Cài đặt
            </Link>
          </Button>
        }
      />

      <section
        aria-label={t("title")}
        className="grid shrink-0 grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-3"
      >
        {summaryCards.map(
          ({
            key,
            label,
            value,
            icon: Icon,
            cardClass,
            iconClass,
            iconBgClass,
          }) => (
            <SummaryCard className={cardClass} key={key} label={label}>
              <div className="flex items-center justify-between">
                <strong className="text-2xl font-bold tracking-tight tabular-nums text-foreground">
                  {value}
                </strong>
                <div className={iconBgClass}>
                  <Icon
                    className={cn("h-5 w-5 shrink-0", iconClass)}
                    aria-hidden="true"
                  />
                </div>
              </div>
            </SummaryCard>
          ),
        )}
      </section>

      <FilterCard>
        <FilterSearch
          label={t("title")}
          onChange={setSearch}
          placeholder={t("title")}
          value={search}
        />
        <RefreshToolbarButton loading={loading} onClick={() => void load()} />
        <ExportExcelButton
          disabled={loading || !data.roles.length}
          onClick={handleExport}
        />
      </FilterCard>

      {error && (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      )}
      <PermissionMatrix
        catalog={data}
        onSaved={(updated) =>
          setData((current) =>
            current
              ? {
                  ...current,
                  roles: current.roles.map((role) =>
                    role.code === updated.code ? { ...role, ...updated } : role,
                  ),
                }
              : current,
          )
        }
      />

      <SectionCard
        className="h-auto"
        description={
          locale === "vi"
            ? "Quyền hiện hành được lưu và kiểm soát tại backend."
            : "Current permissions are persisted and enforced by the backend."
        }
        title={t("title")}
      >
        <div className="space-y-3">
          {roles.map((role) => (
            <div
              className="rounded-xl border border-border bg-muted/10 p-4"
              key={role.code}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <p className="text-sm font-bold" title={role.code}>
                    {roleLabel(role.code, locale)}
                  </p>
                  <p className="mt-0.5 text-xs text-muted-foreground">
                    {roleDescription(role.code, role.description, locale)}
                  </p>
                </div>
                <div className="flex items-center gap-2 text-xs">
                  <Badge variant="outline">
                    {t("staffCount", { count: role.staffCount })}
                  </Badge>
                  <Badge variant="outline">
                    {t("activeStaffCount", { count: role.activeStaffCount })}
                  </Badge>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap gap-1.5">
                {[{ key: "permissions", codes: role.permissions }].map(
                  (group) => {
                    const granted = group.codes;
                    if (!granted.length) return null;
                    return (
                      <div className="w-full" key={group.key}>
                        <div className="flex flex-wrap gap-1.5">
                          {granted.map((permission) => (
                            <Badge
                              className="gap-1 text-[10px]"
                              key={permission}
                              title={permission}
                              variant="outline"
                            >
                              <CheckCircle2 className="h-3 w-3 text-success" />
                              {permissionLabel(permission, locale)}
                            </Badge>
                          ))}
                        </div>
                      </div>
                    );
                  },
                )}
              </div>
            </div>
          ))}
          {!roles.length ? (
            <p className="py-8 text-center text-sm text-muted-foreground">
              {t("empty")}
            </p>
          ) : null}
        </div>
      </SectionCard>

      <SectionCard
        className="h-auto"
        description={t("p2pDescription")}
        title={t("p2pTitle")}
      >
        <div className="grid gap-3 md:grid-cols-3">
          {data.p2pRoles.map((role) => (
            <div
              className="rounded-xl border border-border bg-muted/10 p-4"
              key={role.code}
            >
              <p className="text-sm font-bold" title={role.code}>
                {roleLabel(role.code, locale)}
              </p>
              <p className="mt-1 text-xs text-muted-foreground">
                {roleDescription(role.code, role.description, locale)}
              </p>
            </div>
          ))}
        </div>
      </SectionCard>
    </PageContainer>
  );
}
