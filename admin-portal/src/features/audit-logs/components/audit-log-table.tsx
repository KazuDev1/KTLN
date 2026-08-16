"use client";

import type { ColumnDef } from "@tanstack/react-table";
import { useTranslations } from "next-intl";
import { useState, useMemo } from "react";
import { MetricCard } from "@/components/cards/metric-card";
import { SectionCard } from "@/components/cards/section-card";
import { DataTable } from "@/components/data-table/data-table";
import { PageContainer } from "@/components/layout/page-container";
import { StatusBadge } from "@/components/status/status-badge";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import {
  Activity,
  AlertTriangle,
  UsersRound,
  ShieldCheck,
  RefreshCw,
  Download,
  AlertOctagon,
  BadgeInfo,
  ShieldAlert,
} from "lucide-react";
import { mockAuditLogs } from "../services/audit-logs-mock";
import { AuditLogEntry, AuditSeverity } from "../types/audit-logs-types";
import { AuditLogFilters } from "./audit-log-filters";
import { AuditLogDrawer } from "./audit-log-drawer";
import { appToast } from "@/lib/toast";
import { cn } from "@/lib/utils";

function severityBadge(severity: AuditSeverity) {
  switch (severity) {
    case "critical":
      return { className: "border-destructive/30 bg-destructive/10 text-destructive", icon: AlertOctagon };
    case "high":
      return { className: "border-destructive/30 bg-destructive/10 text-destructive", icon: ShieldAlert };
    case "medium":
      return { className: "border-warning/30 bg-warning/10 text-warning", icon: ShieldAlert };
    case "low":
    default:
      return { className: "border-info/30 bg-info/10 text-info", icon: BadgeInfo };
  }
}

export function AuditLogTable() {
  const t = useTranslations("audit-logs");

  // Filters State
  const [userFilter, setUserFilter] = useState("");
  const [moduleFilter, setModuleFilter] = useState("");
  const [actionFilter, setActionFilter] = useState("");
  const [severityFilter, setSeverityFilter] = useState("");
  const [statusFilter, setStatusFilter] = useState("");
  const [ipFilter, setIpFilter] = useState("");
  const [startDate, setStartDate] = useState("");
  const [endDate, setEndDate] = useState("");

  const [isLoading, setIsLoading] = useState(false);
  const [selectedLog, setSelectedLog] = useState<AuditLogEntry | null>(null);
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);

  // Clear filters
  const handleClearFilters = () => {
    setUserFilter("");
    setModuleFilter("");
    setActionFilter("");
    setSeverityFilter("");
    setStatusFilter("");
    setIpFilter("");
    setStartDate("");
    setEndDate("");
    appToast.info({ title: t("filters.clear") });
  };

  const hasActiveFilters = useMemo(() => {
    return (
      userFilter !== "" ||
      moduleFilter !== "" ||
      actionFilter !== "" ||
      severityFilter !== "" ||
      statusFilter !== "" ||
      ipFilter !== "" ||
      startDate !== "" ||
      endDate !== ""
    );
  }, [userFilter, moduleFilter, actionFilter, severityFilter, statusFilter, ipFilter, startDate, endDate]);

  // Filter dynamic logs database
  const filteredLogs = useMemo(() => {
    return mockAuditLogs.filter((log) => {
      if (userFilter && log.administrator !== userFilter) return false;
      if (moduleFilter && log.module !== moduleFilter) return false;
      if (actionFilter && log.actionType !== actionFilter) return false;
      if (severityFilter && log.severity !== severityFilter) return false;
      if (statusFilter && log.status !== statusFilter) return false;
      
      if (ipFilter && !log.ipAddress.toLowerCase().includes(ipFilter.toLowerCase().trim())) return false;
      
      // Date validations
      if (startDate) {
        const logDate = log.timestamp.split(" ")[0];
        if (logDate < startDate) return false;
      }
      if (endDate) {
        const logDate = log.timestamp.split(" ")[0];
        if (logDate > endDate) return false;
      }

      return true;
    });
  }, [userFilter, moduleFilter, actionFilter, severityFilter, statusFilter, ipFilter, startDate, endDate]);

  // Exporters
  const handleExport = (format: "CSV" | "Excel") => {
    appToast.success({
      title: t("table.exportInProgress", { format }),
      description: `Saving ${filteredLogs.length} audit trail rows as system_${format.toLowerCase()}_extract.bin`,
    });
  };

  const handleRefresh = () => {
    setIsLoading(true);
    setTimeout(() => {
      setIsLoading(false);
      appToast.success({ title: t("table.synchronized") });
    }, 800);
  };

  // KPIs
  const kpis = useMemo(() => {
    const today = "2026-07-13";
    const todayActivities = mockAuditLogs.filter((log) => log.timestamp.startsWith(today)).length;
    const criticalActions = mockAuditLogs.filter((log) => log.severity === "critical").length;
    const failedOperations = mockAuditLogs.filter((log) => log.status === "Failed").length;
    const activeAdmins = new Set(mockAuditLogs.map((log) => log.administrator)).size;

    return { todayActivities, criticalActions, failedOperations, activeAdmins };
  }, []);

  const columns = useMemo<ColumnDef<AuditLogEntry>[]>(
    () => [
      {
        id: "stt",
        cell: ({ row }) => <span className="font-mono text-xs text-muted-foreground font-medium">{row.index + 1}</span>,
        header: "STT",
      },
      {
        accessorKey: "timestamp",
        cell: ({ row }) => <span className="font-mono text-xs whitespace-nowrap">{row.original.timestamp}</span>,
        header: t("columns.timestamp"),
      },
      {
        accessorKey: "administrator",
        cell: ({ row }) => (
          <div className="min-w-32">
            <p className="font-medium">{row.original.administrator}</p>
            <p className="text-[10px] text-muted-foreground font-mono">{row.original.userId}</p>
          </div>
        ),
        header: t("columns.administrator"),
      },
      {
        accessorKey: "module",
        cell: ({ row }) => <span className="font-semibold text-xs">{row.original.module}</span>,
        header: t("columns.module"),
      },
      {
        accessorKey: "action",
        cell: ({ row }) => <span className="text-xs">{row.original.action}</span>,
        header: t("columns.action"),
      },
      {
        accessorKey: "resource",
        cell: ({ row }) => <span className="font-mono text-xs text-muted-foreground">{row.original.resource}</span>,
        header: t("columns.resource"),
      },
      {
        accessorKey: "severity",
        cell: ({ row }) => {
          const sev = row.original.severity;
          const meta = severityBadge(sev);
          const Icon = meta.icon;
          return (
            <Badge className={cn(meta.className, "text-[10px]")} variant="outline">
              <Icon className="h-3 w-3 mr-1 shrink-0" />
              {t(`severity.${sev}`)}
            </Badge>
          );
        },
        header: t("columns.severity"),
      },
      {
        accessorKey: "status",
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
        header: t("columns.status"),
      },
      {
        accessorKey: "ipAddress",
        cell: ({ row }) => <span className="font-mono text-xs">{row.original.ipAddress}</span>,
        header: t("columns.ipAddress"),
      },
      {
        accessorKey: "device",
        cell: ({ row }) => <span className="text-xs text-muted-foreground truncate max-w-28" title={row.original.device}>{row.original.device}</span>,
        header: t("columns.device"),
      },
      {
        accessorKey: "location",
        cell: ({ row }) => <span className="text-xs whitespace-nowrap">{row.original.location}</span>,
        header: t("columns.location"),
      },
      {
        accessorKey: "duration",
        cell: ({ row }) => <span className="font-mono text-xs text-muted-foreground">{row.original.duration} ms</span>,
        header: t("columns.duration"),
      },
      {
        cell: ({ row }) => (
          <Button
            size="sm"
            variant="outline"
            onClick={() => {
              setSelectedLog(row.original);
              setIsDrawerOpen(true);
            }}
          >
            {t("actions.viewDetails")}
          </Button>
        ),
        header: t("columns.actions"),
      },
    ],
    [t]
  );

  const filterToolbar = (
    <div className="flex flex-col gap-2.5 w-full">
      <div className="flex items-center justify-between gap-2 border-b border-border pb-2">
        <AuditLogFilters
          userFilter={userFilter}
          setUserFilter={setUserFilter}
          moduleFilter={moduleFilter}
          setModuleFilter={setModuleFilter}
          actionFilter={actionFilter}
          setActionFilter={setActionFilter}
          severityFilter={severityFilter}
          setSeverityFilter={setSeverityFilter}
          statusFilter={statusFilter}
          setStatusFilter={setStatusFilter}
          ipFilter={ipFilter}
          setIpFilter={setIpFilter}
          startDate={startDate}
          setStartDate={setStartDate}
          endDate={endDate}
          setEndDate={setEndDate}
          onClear={handleClearFilters}
          hasActiveFilters={hasActiveFilters}
        />
        <div className="flex items-center gap-2 shrink-0">
          <Button size="sm" variant="outline" className="h-8 text-xs gap-1.5" onClick={handleRefresh}>
            <RefreshCw className={cn("h-3.5 w-3.5", isLoading && "animate-spin")} />
            {t("actions.refresh")}
          </Button>
          <Button size="sm" variant="outline" className="h-8 text-xs gap-1.5" onClick={() => handleExport("CSV")}>
            <Download className="h-3.5 w-3.5" />
            CSV
          </Button>
          <Button size="sm" variant="outline" className="h-8 text-xs gap-1.5" onClick={() => handleExport("Excel")}>
            <Download className="h-3.5 w-3.5" />
            Excel
          </Button>
        </div>
      </div>
    </div>
  );

  return (
    <PageContainer className="max-w-none gap-4 px-3 sm:px-4 md:px-5 xl:px-6 2xl:px-8 flex min-h-0 flex-1 flex-col">
      {/* KPI Cards */}
      <div className="grid gap-3.5 md:grid-cols-2 xl:grid-cols-4 shrink-0">
        <MetricCard
          icon={<Activity className="h-4 w-4 text-info" />}
          label={t("kpis.todayActivities")}
          value={String(kpis.todayActivities)}
        />
        <MetricCard
          icon={<AlertTriangle className="h-4 w-4 text-destructive" />}
          label={t("kpis.criticalActions")}
          value={String(kpis.criticalActions)}
        />
        <MetricCard
          icon={<ShieldCheck className="h-4 w-4 text-warning" />}
          label={t("kpis.failedOperations")}
          value={String(kpis.failedOperations)}
        />
        <MetricCard
          icon={<UsersRound className="h-4 w-4 text-success" />}
          label={t("kpis.activeAdmins")}
          value={String(kpis.activeAdmins)}
        />
      </div>

      {/* Data Table */}
      <SectionCard title={t("table.title")} description={t("table.description")}>
        <DataTable
          columns={columns}
          data={filteredLogs}
          loading={isLoading}
          statusFilter={filterToolbar}
          filterClassName="xl:flex-nowrap"
          toolbarClassName="xl:flex-wrap xl:gap-3 flex-col items-stretch md:items-stretch lg:flex-row lg:items-center"
          tableClassName="min-w-[1360px] xl:min-w-full"
          pageSize={10}
        />
      </SectionCard>

      {/* Details Side-Drawer */}
      <AuditLogDrawer
        log={selectedLog}
        open={isDrawerOpen}
        onOpenChange={setIsDrawerOpen}
      />
    </PageContainer>
  );
}
