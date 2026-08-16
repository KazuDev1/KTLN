"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { AdminDatePicker } from "@/components/ui/date-picker";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { X } from "lucide-react";

interface AuditLogFiltersProps {
  userFilter: string;
  setUserFilter: (val: string) => void;
  moduleFilter: string;
  setModuleFilter: (val: string) => void;
  actionFilter: string;
  setActionFilter: (val: string) => void;
  severityFilter: string;
  setSeverityFilter: (val: string) => void;
  statusFilter: string;
  setStatusFilter: (val: string) => void;
  ipFilter: string;
  setIpFilter: (val: string) => void;
  startDate: string;
  setStartDate: (val: string) => void;
  endDate: string;
  setEndDate: (val: string) => void;
  onClear: () => void;
  hasActiveFilters: boolean;
}

export function AuditLogFilters({
  userFilter,
  setUserFilter,
  moduleFilter,
  setModuleFilter,
  actionFilter,
  setActionFilter,
  severityFilter,
  setSeverityFilter,
  statusFilter,
  setStatusFilter,
  ipFilter,
  setIpFilter,
  startDate,
  setStartDate,
  endDate,
  setEndDate,
  onClear,
  hasActiveFilters,
}: AuditLogFiltersProps) {
  const t = useTranslations("audit-logs");

  const selectClassName = "h-8 min-w-[120px] shrink-0 px-2.5 text-xs";

  const userOptions = [
    ["Mai Tran", "maiTran"],
    ["Hoang Le", "hoangLe"],
    ["Linh Pham", "linhPham"],
    ["Ngoc Vo", "ngocVo"],
    ["System Risk Engine", "systemRiskEngine"],
  ] as const;
  const moduleOptions = [
    ["Loans", "loans"],
    ["eKYC", "ekyc"],
    ["Settings", "settings"],
    ["Users", "users"],
    ["Risk Engine", "riskEngine"],
    ["Permissions", "permissions"],
    ["Transactions", "transactions"],
    ["System", "system"],
    ["Contracts", "contracts"],
    ["Wallet", "wallet"],
  ] as const;
  const actionOptions = [
    ["create", "create"],
    ["update", "update"],
    ["delete", "delete"],
    ["approve", "approve"],
    ["reject", "reject"],
    ["login", "login"],
    ["logout", "logout"],
    ["assign", "assign"],
    ["export", "export"],
    ["import", "import"],
    ["reset", "reset"],
    ["unlock", "unlock"],
    ["lock", "lock"],
    ["enable", "enable"],
    ["disable", "disable"],
  ] as const;

  const renderSelect = (
    value: string,
    onValueChange: (nextValue: string) => void,
    label: string,
    placeholder: string,
    options: readonly (readonly [string, string])[],
    optionNamespace: "users" | "modules" | "actions"
  ) => (
    <Select value={value || "__all__"} onValueChange={(nextValue) => onValueChange(nextValue === "__all__" ? "" : nextValue)}>
      <SelectTrigger aria-label={label} className={selectClassName}>
        <SelectValue placeholder={placeholder} />
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="__all__">{placeholder}</SelectItem>
        {options.map(([optionValue, optionKey]) => (
          <SelectItem key={optionValue} value={optionValue}>
            {t(`filters.options.${optionNamespace}.${optionKey}`)}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );

  return (
    <div className="flex flex-wrap gap-2 items-center w-full">
      {renderSelect(userFilter, setUserFilter, t("filters.user"), t("filters.allUsers"), userOptions, "users")}
      {renderSelect(moduleFilter, setModuleFilter, t("filters.module"), t("filters.allModules"), moduleOptions, "modules")}
      {renderSelect(actionFilter, setActionFilter, t("filters.actionType"), t("filters.allActions"), actionOptions, "actions")}
      <Select value={severityFilter || "__all__"} onValueChange={(nextValue) => setSeverityFilter(nextValue === "__all__" ? "" : nextValue)}>
        <SelectTrigger aria-label={t("filters.severity")} className={selectClassName}>
          <SelectValue placeholder={t("filters.allSeverities")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__all__">{t("filters.allSeverities")}</SelectItem>
          {(["low", "medium", "high", "critical"] as const).map((severity) => (
            <SelectItem key={severity} value={severity}>{t(`severity.${severity}`)}</SelectItem>
          ))}
        </SelectContent>
      </Select>
      <Select value={statusFilter || "__all__"} onValueChange={(nextValue) => setStatusFilter(nextValue === "__all__" ? "" : nextValue)}>
        <SelectTrigger aria-label={t("filters.status")} className={selectClassName}>
          <SelectValue placeholder={t("filters.allStatuses")} />
        </SelectTrigger>
        <SelectContent>
          <SelectItem value="__all__">{t("filters.allStatuses")}</SelectItem>
          {(["Success", "Failed", "Pending", "Cancelled"] as const).map((status) => (
            <SelectItem key={status} value={status}>{t(`status.${status}`)}</SelectItem>
          ))}
        </SelectContent>
      </Select>

      {/* IP Address */}
      <Input
        placeholder={t("filters.ipAddress")}
        aria-label={t("filters.ipAddress")}
        value={ipFilter}
        onChange={(e) => setIpFilter(e.target.value)}
        className="h-8 max-w-[120px] text-xs px-2.5"
      />

      {/* Start Date */}
      <div className="flex items-center gap-1.5 shrink-0" aria-label={t("filters.dateRange")}>
        <AdminDatePicker value={startDate} onChange={setStartDate} placeholder={t("filters.startDate")} className="h-8 max-w-[130px] text-xs px-2" />
        <span className="text-muted-foreground text-xs">{t("filters.to")}</span>
        <AdminDatePicker value={endDate} onChange={setEndDate} placeholder={t("filters.endDate")} className="h-8 max-w-[130px] text-xs px-2" />
      </div>

      {/* Clear Filters */}
      {hasActiveFilters ? (
        <Button size="sm" variant="ghost" className="h-8 text-xs font-semibold gap-1" onClick={onClear}>
          <X className="h-3 w-3" />
          {t("filters.clear")}
        </Button>
      ) : null}
    </div>
  );
}
