"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { LoadingState } from "@/components/feedback/loading-state";
import { useAuth } from "@/features/auth/auth-context";
import { apiRequest } from "@/services/api-client";

type Review = {
  id: string;
  fullName: string | null;
  maskedCitizenId: string | null;
  status: string;
  submittedAt: string | null;
  reviewerId: string | null;
};

function statusLabel(status: string, t: ReturnType<typeof useTranslations>) {
  const key = status === "APPROVED" ? "approved" : status === "REJECTED" ? "rejected" : status === "UNDER_REVIEW" ? "manualReview" : "pending";
  return t(`status.${key}`);
}

export function EkycReviewList() {
  const { accessToken } = useAuth();
  const t = useTranslations("users.ekycList");
  const [rows, setRows] = useState<Review[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setLoading(true);
    setError(null);
    try {
      setRows(await apiRequest<Review[]>("/api/v1/admin/ekyc/reviews", { accessToken }));
    } catch {
      setError(t("page.description"));
    } finally {
      setLoading(false);
    }
  }, [accessToken, t]);

  useEffect(() => {
    // The queue is loaded once the authenticated staff token is available.
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  return (
    <PageContainer>
      <PageHeader
        actions={<Button onClick={() => void load()} variant="outline">{t("actions.refresh")}</Button>}
        description={t("page.description")}
        title={t("page.title")}
      />
      {error ? <ErrorState message={error} onAction={() => void load()} /> : null}
      {loading ? (
        <LoadingState />
      ) : rows.length === 0 ? (
        <Card className="min-h-[23rem] p-5">
          <EmptyState message={t("table.description")} title={t("table.title")} />
        </Card>
      ) : (
        <Card className="min-h-[23rem] overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[760px] text-sm">
              <thead className="border-b border-border bg-primary-soft/45 text-left text-xs font-semibold uppercase tracking-wide text-muted-foreground">
                <tr>
                  <th className="px-4 py-3">{t("columns.applicantName")}</th>
                  <th className="px-4 py-3">{t("columns.citizenId")}</th>
                  <th className="px-4 py-3">{t("columns.verificationStatus")}</th>
                  <th className="px-4 py-3">{t("columns.submittedAt")}</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {rows.map((row) => (
                  <tr className="transition-colors hover:bg-primary-soft/25" key={row.id}>
                    <td className="px-4 py-3 font-medium">{row.fullName ?? t("columns.applicantName")}</td>
                    <td className="px-4 py-3 text-muted-foreground">{row.maskedCitizenId ?? "—"}</td>
                    <td className="px-4 py-3">
                      <Badge
                        className={
                          row.status === "APPROVED"
                            ? "border-success/30 bg-success/10 text-success"
                            : row.status === "REJECTED"
                              ? "border-destructive/30 bg-destructive/10 text-destructive"
                              : "border-warning/30 bg-warning/10 text-warning"
                        }
                        variant="outline"
                      >
                        {statusLabel(row.status, t)}
                      </Badge>
                    </td>
                    <td className="px-4 py-3 text-muted-foreground">
                      {row.submittedAt ? new Date(row.submittedAt).toLocaleString() : "—"}
                    </td>
                    <td className="px-4 py-3 text-right">
                      <Button asChild size="sm" variant="outline">
                        <Link href={`/ekyc-reviews/${row.id}`}>{t("actions.review")}</Link>
                      </Button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      )}
    </PageContainer>
  );
}
