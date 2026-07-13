"use client";

import type { ColumnDef } from "@tanstack/react-table";
import {
  CalendarDays,
  Download,
  Filter,
  FileArchive,
  MoreHorizontal,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  UserRoundCheck,
  UsersRound,
} from "lucide-react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useMemo } from "react";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { MetricCard } from "@/components/cards/metric-card";
import { SectionCard } from "@/components/cards/section-card";
import { DataTable } from "@/components/data-table/data-table";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { StatusBadge } from "@/components/status/status-badge";
import { cn } from "@/lib/utils";
import { ekycReviewRows, type EkycReviewRow } from "./ekyc-review-list.mock";

function riskScoreClass(score: number) {
  if (score >= 70) {
    return "text-destructive";
  }

  if (score >= 40) {
    return "text-warning";
  }

  return "text-success";
}

function scoreClass(score: number) {
  if (score >= 90) {
    return "text-success";
  }

  if (score >= 75) {
    return "text-warning";
  }

  return "text-destructive";
}

function SelectFilter({
  label,
  options,
}: {
  label: string;
  options: string[];
}) {
  return (
    <select
      aria-label={label}
      className="h-8 min-w-36 rounded-md border border-border bg-background px-3 text-xs font-medium text-foreground outline-none transition-colors hover:bg-muted focus-visible:ring-2 focus-visible:ring-ring xl:min-w-40 2xl:min-w-44"
      defaultValue=""
    >
      <option value="">{label}</option>
      {options.map((option) => (
        <option key={option} value={option}>
          {option}
        </option>
      ))}
    </select>
  );
}

export function EkycReviewList() {
  const t = useTranslations("users.ekycList");
  const tCommon = useTranslations("common");

  const metrics = useMemo(
    () => [
      {
        icon: <UsersRound className="h-4 w-4 text-info" />,
        label: t("metrics.pendingReviews"),
        value: "18",
      },
      {
        icon: <ShieldAlert className="h-4 w-4 text-warning" />,
        label: t("metrics.manualReview"),
        value: "7",
      },
      {
        icon: <ShieldCheck className="h-4 w-4 text-success" />,
        label: t("metrics.approvedToday"),
        value: "24",
      },
      {
        icon: <UserRoundCheck className="h-4 w-4 text-destructive" />,
        label: t("metrics.rejectedToday"),
        value: "3",
      },
    ],
    [t],
  );

  const filterBar = (
    <>
      <SelectFilter
        label={t("filters.status")}
        options={[
          t("status.pending"),
          t("status.manualReview"),
          t("status.approved"),
          t("status.rejected"),
          t("status.reuploadRequested"),
        ]}
      />
      <SelectFilter
        label={t("filters.reviewStatus")}
        options={[
          t("reviewStatus.queue"),
          t("reviewStatus.unassigned"),
          t("reviewStatus.escalated"),
          t("reviewStatus.completed"),
        ]}
      />
      <SelectFilter
        label={t("filters.documentType")}
        options={[t("documentTypes.cccd"), t("documentTypes.passport")]}
      />
      <SelectFilter
        label={t("filters.riskLevel")}
        options={[t("risk.low"), t("risk.medium"), t("risk.high")]}
      />
      <Button size="sm" variant="outline">
        <CalendarDays className="h-4 w-4" />
        {t("filters.submissionDate")}
      </Button>
      <SelectFilter
        label={t("filters.assignedReviewer")}
        options={["Mai Tran", "Hoang Le", "Linh Pham", "Ngoc Vo"]}
      />
      <Button size="sm" variant="ghost">
        {t("filters.reset")}
      </Button>
    </>
  );

  const columns = useMemo<ColumnDef<EkycReviewRow>[]>(
    () => [
      {
        cell: ({ row }) => (
          <Avatar className="h-8 w-8">
            <AvatarFallback>{row.original.avatar}</AvatarFallback>
          </Avatar>
        ),
        header: t("columns.avatar"),
      },
      {
        accessorKey: "applicantName",
        cell: ({ row }) => (
          <div className="min-w-36">
            <p className="font-medium">{row.original.applicantName}</p>
            <p className="text-xs text-muted-foreground">{row.original.id}</p>
          </div>
        ),
        header: t("columns.applicantName"),
      },
      {
        accessorKey: "phoneNumber",
        header: t("columns.phoneNumber"),
      },
      {
        accessorKey: "userId",
        header: t("columns.userId"),
      },
      {
        accessorKey: "documentType",
        header: t("columns.documentType"),
      },
      {
        accessorKey: "submittedAt",
        header: t("columns.submittedAt"),
      },
      {
        accessorKey: "ocrScore",
        cell: ({ row }) => (
          <span className={cn("font-medium tabular-nums", scoreClass(row.original.ocrScore))}>
            {row.original.ocrScore}%
          </span>
        ),
        header: t("columns.ocrScore"),
      },
      {
        accessorKey: "faceMatch",
        cell: ({ row }) => (
          <span className={cn("font-medium tabular-nums", scoreClass(row.original.faceMatch))}>
            {row.original.faceMatch}%
          </span>
        ),
        header: t("columns.faceMatch"),
      },
      {
        accessorKey: "liveness",
        cell: ({ row }) => (
          <span className={cn("font-medium tabular-nums", scoreClass(row.original.liveness))}>
            {row.original.liveness}%
          </span>
        ),
        header: t("columns.liveness"),
      },
      {
        accessorKey: "riskScore",
        cell: ({ row }) => (
          <div className="min-w-24">
            <span className={cn("font-semibold tabular-nums", riskScoreClass(row.original.riskScore))}>
              {row.original.riskScore}
            </span>
            <div className="mt-1 h-1.5 rounded-full bg-muted">
              <div
                className={cn(
                  "h-1.5 rounded-full",
                  row.original.riskScore >= 70
                    ? "bg-destructive"
                    : row.original.riskScore >= 40
                      ? "bg-warning"
                      : "bg-success",
                )}
                style={{ width: `${row.original.riskScore}%` }}
              />
            </div>
          </div>
        ),
        header: t("columns.riskScore"),
      },
      {
        accessorKey: "status",
        cell: ({ row }) => <StatusBadge status={row.original.status} />,
        header: t("columns.verificationStatus"),
      },
      {
        accessorKey: "assignedReviewer",
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <UserCheck className="h-4 w-4 text-muted-foreground" />
            <span>{row.original.assignedReviewer}</span>
          </div>
        ),
        header: t("columns.assignedReviewer"),
      },
      {
        cell: ({ row }) => (
          <div className="flex items-center gap-2">
            <Button asChild size="sm">
              <Link href={`/ekyc-reviews/${row.original.id}`}>{t("actions.review")}</Link>
            </Button>
            <DropdownMenu>
              <DropdownMenuTrigger asChild>
                <Button aria-label={t("actions.more")} size="icon" variant="ghost">
                  <MoreHorizontal className="h-4 w-4" />
                </Button>
              </DropdownMenuTrigger>
              <DropdownMenuContent align="end">
                <DropdownMenuItem>
                  <UserCheck className="h-4 w-4" />
                  {t("actions.assignReviewer")}
                </DropdownMenuItem>
                <DropdownMenuItem>
                  <UsersRound className="h-4 w-4" />
                  {t("actions.viewUser")}
                </DropdownMenuItem>
                <DropdownMenuItem>
                  <FileArchive className="h-4 w-4" />
                  {t("actions.downloadDocuments")}
                </DropdownMenuItem>
              </DropdownMenuContent>
            </DropdownMenu>
          </div>
        ),
        header: t("columns.actions"),
      },
    ],
    [t],
  );

  return (
    <PageContainer className="max-w-none space-y-5 px-3 sm:px-4 md:px-5 xl:px-6 2xl:px-8">
      <PageHeader
        actions={
          <>
            <Button size="sm" variant="outline">
              <RefreshCw className="h-4 w-4" />
              {tCommon("actions.refresh")}
            </Button>
            <Button size="sm" variant="outline">
              <Download className="h-4 w-4" />
              {tCommon("actions.export")}
            </Button>
            <Button size="sm" variant="outline">
              <Filter className="h-4 w-4" />
              {t("actions.filter")}
            </Button>
          </>
        }
        description={t("page.description")}
        title={t("page.title")}
      />

      <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
        {metrics.map((metric) => (
          <MetricCard
            icon={metric.icon}
            key={metric.label}
            label={metric.label}
            value={metric.value}
          />
        ))}
      </div>

      <SectionCard description={t("table.description")} title={t("table.title")}>
        <DataTable
          columns={columns}
          data={ekycReviewRows}
          filterClassName="xl:flex-nowrap"
          searchClassName="md:min-w-80 md:max-w-sm xl:min-w-96 xl:max-w-md 2xl:min-w-[28rem] 2xl:max-w-lg"
          searchPlaceholder={t("filters.search")}
          statusFilter={filterBar}
          tableClassName="min-w-[1320px] xl:min-w-[1420px] 2xl:min-w-full"
          toolbarClassName="xl:flex-nowrap xl:gap-3"
        />
      </SectionCard>
    </PageContainer>
  );
}
