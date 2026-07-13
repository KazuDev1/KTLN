"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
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
  const t = useTranslations("audit-logs.filters");

  const selectClassName =
    "h-8 min-w-[120px] rounded-md border border-border bg-background px-2.5 text-xs font-medium text-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring shrink-0";

  return (
    <div className="flex flex-wrap gap-2 items-center w-full">
      {/* User */}
      <select
        aria-label={t("user")}
        value={userFilter}
        onChange={(e) => setUserFilter(e.target.value)}
        className={selectClassName}
      >
        <option value="">{t("allUsers")}</option>
        <option value="Mai Tran">Mai Tran</option>
        <option value="Hoang Le">Hoang Le</option>
        <option value="Linh Pham">Linh Pham</option>
        <option value="Ngoc Vo">Ngoc Vo</option>
        <option value="System Risk Engine">System Risk Engine</option>
      </select>

      {/* Module */}
      <select
        aria-label={t("module")}
        value={moduleFilter}
        onChange={(e) => setModuleFilter(e.target.value)}
        className={selectClassName}
      >
        <option value="">{t("allModules")}</option>
        <option value="Loans">Loans</option>
        <option value="eKYC">eKYC</option>
        <option value="Settings">Settings</option>
        <option value="Users">Users</option>
        <option value="Risk Engine">Risk Engine</option>
        <option value="Permissions">Permissions</option>
        <option value="Transactions">Transactions</option>
        <option value="System">System</option>
        <option value="Contracts">Contracts</option>
        <option value="Wallet">Wallet</option>
      </select>

      {/* Action Type */}
      <select
        aria-label={t("actionType")}
        value={actionFilter}
        onChange={(e) => setActionFilter(e.target.value)}
        className={selectClassName}
      >
        <option value="">{t("allActions")}</option>
        <option value="create">Create</option>
        <option value="update">Update</option>
        <option value="delete">Delete</option>
        <option value="approve">Approve</option>
        <option value="reject">Reject</option>
        <option value="login">Login</option>
        <option value="logout">Logout</option>
        <option value="assign">Assign</option>
        <option value="export">Export</option>
        <option value="import">Import</option>
        <option value="reset">Reset</option>
        <option value="unlock">Unlock</option>
        <option value="lock">Lock</option>
        <option value="enable">Enable</option>
        <option value="disable">Disable</option>
      </select>

      {/* Severity */}
      <select
        aria-label={t("severity")}
        value={severityFilter}
        onChange={(e) => setSeverityFilter(e.target.value)}
        className={selectClassName}
      >
        <option value="">{t("allSeverities")}</option>
        <option value="low">Low</option>
        <option value="medium">Medium</option>
        <option value="high">High</option>
        <option value="critical">Critical</option>
      </select>

      {/* Status */}
      <select
        aria-label={t("status")}
        value={statusFilter}
        onChange={(e) => setStatusFilter(e.target.value)}
        className={selectClassName}
      >
        <option value="">{t("allStatuses")}</option>
        <option value="Success">Success</option>
        <option value="Failed">Failed</option>
        <option value="Pending">Pending</option>
        <option value="Cancelled">Cancelled</option>
      </select>

      {/* IP Address */}
      <Input
        placeholder="IP Address"
        value={ipFilter}
        onChange={(e) => setIpFilter(e.target.value)}
        className="h-8 max-w-[120px] text-xs px-2.5"
      />

      {/* Start Date */}
      <div className="flex items-center gap-1.5 shrink-0">
        <Input
          type="date"
          aria-label="Start date"
          value={startDate}
          onChange={(e) => setStartDate(e.target.value)}
          className="h-8 max-w-[130px] text-xs px-2"
        />
        <span className="text-muted-foreground text-xs">to</span>
        <Input
          type="date"
          aria-label="End date"
          value={endDate}
          onChange={(e) => setEndDate(e.target.value)}
          className="h-8 max-w-[130px] text-xs px-2"
        />
      </div>

      {/* Clear Filters */}
      {hasActiveFilters ? (
        <Button size="sm" variant="ghost" className="h-8 text-xs font-semibold gap-1" onClick={onClear}>
          <X className="h-3 w-3" />
          {t("clear")}
        </Button>
      ) : null}
    </div>
  );
}
