"use client";
import { PermissionMatrix } from "@/features/workspace/permission-matrix";

import { useCallback, useEffect, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { roleLabel, roleDescription, permissionLabel } from "../role-labels";
import { CheckCircle2, ShieldCheck, UserCog, Users } from "lucide-react";
import { SummaryCard } from "@/components/cards/summary-card";
import { SectionCard } from "@/components/cards/section-card";
import { PageContainer } from "@/components/layout/page-container";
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
import { matchesFixedStaffRbacBaseline } from "../staff-rbac-baseline";

const roleExportHeaders = [
  "Mã vai trò",
  "Mô tả",
  "Số nhân viên",
  "Nhân viên đang hoạt động",
  "Quyền hạn",
];
const permissionGroups = [
  {
    key: "staffManagement",
    codes: ["USER_CREATE", "USER_READ", "USER_UPDATE", "USER_MANAGE"],
  },
  { key: "support", codes: ["SUPPORT_MANAGE"] },
  { key: "financialRead", codes: ["FINANCIAL_DATA_READ"] },
  {
    key: "financialOperations",
    codes: [
      "DISBURSEMENT_APPROVE",
      "DISBURSEMENT_RETRY",
      "FINANCIAL_ORCHESTRATION",
      "FUNDING_RETRY",
      "FUNDING_REFUND_RETRY",
      "INVESTMENT_REFUND",
      "INVESTOR_RETURN_RECONCILE",
    ],
  },
  { key: "systemConfiguration", codes: ["SYSTEM_CONFIG_MANAGE"] },
];

export function RolesPage() {
  const t = useTranslations("oversight.roles");
  const locale = useLocale();
  const { accessToken, user } = useAuth();
  const isAdmin = user?.actorType === "STAFF" && user.roles.includes("ADMIN");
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

  if (loading) {
    return (
      <PageContainer>
        <TableSkeleton rows={6} />
      </PageContainer>
    );
  }
  if (error || !data) {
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
  const catalogMatchesBaseline = matchesFixedStaffRbacBaseline(data);

  const summaryCards = [
    {
      key: "staffRoles",
      label: t("kpis.staffRoles"),
      value: String(data.roles.length),
      icon: UserCog,
      cardClass: "border-l-4 border-l-primary bg-primary/5",
      iconClass: "text-primary",
      iconBgClass: "rounded-[var(--radius-sm)] bg-primary/10 p-2",
    },
    {
      key: "totalStaff",
      label: t("kpis.totalStaff"),
      value: String(totalStaff),
      icon: Users,
      cardClass: "border-l-4 border-l-info bg-info/5",
      iconClass: "text-info",
      iconBgClass: "rounded-[var(--radius-sm)] bg-info/10 p-2",
    },
    {
      key: "permissions",
      label: t("kpis.permissions"),
      value: String(data.permissions.length),
      icon: ShieldCheck,
      cardClass: "border-l-4 border-l-success bg-success/5",
      iconClass: "text-success",
      iconBgClass: "rounded-[var(--radius-sm)] bg-success/10 p-2",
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
      <section
        aria-label={t("title")}
        className="grid shrink-0 grid-cols-1 gap-3.5 sm:grid-cols-2 xl:grid-cols-3"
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

      {!catalogMatchesBaseline ? (
        <div
          className="rounded-lg border border-warning/50 bg-warning/5 p-3 text-sm text-warning"
          role="alert"
        >
          {t("baselineMismatch")}
        </div>
      ) : null}

      <SectionCard
        className="h-auto"
        description={t("description")}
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
                {permissionGroups.map((group) => {
                  const granted = role.permissions.filter((permission) =>
                    group.codes.includes(permission),
                  );
                  if (!granted.length) return null;
                  return (
                    <div className="w-full" key={group.key}>
                      <p className="mb-1 text-[11px] font-semibold text-muted-foreground">
                        {t(`permissionGroups.${group.key}`)}
                      </p>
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
                })}
              </div>
              <div className="mt-3 border-t border-border/60 pt-3 text-xs text-muted-foreground">
                <p className="font-semibold text-foreground">
                  {t("roleOnlyTitle")}
                </p>
                <p className="mt-1">{t(`roleOnly.${role.code}`)}</p>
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

      <SectionCard
        className="h-auto"
        description={t("manageHint")}
        title={t("manageTitle")}
      >
        <div className="flex flex-wrap items-center justify-between gap-3">
          <p className="text-sm text-muted-foreground">
            {t("manageDescription")}
          </p>
          <Button
            onClick={() =>
              window.history.length > 1 ? window.history.back() : undefined
            }
            variant="outline"
          >
            {t("back")}
          </Button>
        </div>
      </SectionCard>
      <PermissionMatrix catalog={data} />
    </PageContainer>
  );
}
