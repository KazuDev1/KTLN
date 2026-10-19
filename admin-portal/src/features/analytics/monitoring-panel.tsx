"use client";
import { formatDate } from "@/lib/business-format";
import { displayText } from "@/lib/display-labels";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/features/auth/auth-context";
import { PageContainer } from "@/components/layout/page-container";
import { SectionCard } from "@/components/cards/section-card";
import { Button } from "@/components/ui/button";
import { jobs, type Jobs } from "./analytics-api";
import { PolicyHistoryPage } from "./policy-history-page";

export function MonitoringPanel({ policy = false }: { policy?: boolean }) {
  if (policy) return <PolicyHistoryPage />;
  return <JobsMonitoringPanel />;
}

function JobsMonitoringPanel() {
  const auth = useAuth();
  const allowed = auth.hasPermission("SYSTEM_CONFIG_MANAGE");
  const [data, setData] = useState<Jobs | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const sequence = useRef(0);

  const load = useCallback(async () => {
    if (!allowed) return;
    const current = ++sequence.current;
    setLoading(true);
    setError("");
    try {
      const value = await jobs();
      if (current === sequence.current) setData(value);
    } catch {
      if (current === sequence.current) {
        setData(null);
        setError(
          "Nguồn giám sát chưa khả dụng. Không suy luận tác vụ nền đang nghỉ hoặc tự tạo lịch sử.",
        );
      }
    } finally {
      if (current === sequence.current) setLoading(false);
    }
  }, [allowed]);

  const cancelRequests = useCallback(() => {
    sequence.current++;
  }, []);

  useEffect(() => {
    const timer = setTimeout(() => void load(), 0);
    return () => {
      clearTimeout(timer);
      cancelRequests();
    };
  }, [load, cancelRequests]);

  if (!allowed)
    return (
      <PageContainer>
        <p role="alert">Bạn không có quyền xem cấu hình hệ thống.</p>
      </PageContainer>
    );

  return (
    <PageContainer>
      <div className="space-y-5">
        <div className="flex items-center justify-between">
          <h1 className="text-2xl font-semibold">Giám sát tác vụ</h1>
          <Button
            variant="outline"
            disabled={loading}
            onClick={() => void load()}
          >
            Tải lại
          </Button>
        </div>
        <p className="text-sm text-muted-foreground">
          Giám sát chỉ đọc · mở trang không kích hoạt tác vụ.
        </p>
        {loading && <p role="status">Đang tải…</p>}
        {error && <p role="alert">{error}</p>}
        {data?.workerStartupEnabled === false && (
          <p role="status" className="rounded border p-3">
            Chế độ nghiệm thu {data.acceptanceMode}: khởi động tác vụ nền đã bị tắt.
            Lịch sử hiển thị không chứng minh tác vụ nền đang chạy.
          </p>
        )}
        {data && (
          <>
            {data.jobs.map((job) => (
              <SectionCard
                key={job.name}
                title={displayText(job.name)}
                description={displayText(job.description)}
              >
                <p className="text-sm">
                  {displayText(job.status)} · được bật:{" "}
                  {job.enabled == null ? "Chưa xác định" : displayText(job.enabled)} ·
                  đang chạy:{" "}
                  {job.running == null
                    ? "Chưa quan sát trong tiến trình này"
                    : displayText(job.running)}
                </p>
                <dl className="mt-3 grid gap-2 text-sm sm:grid-cols-3">
                  <div>
                    <dt>Lần bắt đầu gần nhất</dt>
                    <dd>{formatDate(job.lastStarted)}</dd>
                  </div>
                  <div>
                    <dt>Lần thành công gần nhất</dt>
                    <dd>{formatDate(job.lastSuccess)}</dd>
                  </div>
                  <div>
                    <dt>Lần lỗi gần nhất</dt>
                    <dd>{formatDate(job.lastFailure)}</dd>
                  </div>
                </dl>
                <div className="mt-4 overflow-x-auto">
                  <table className="w-full text-left text-sm">
                    <thead>
                      <tr>
                        <th>Bắt đầu</th>
                        <th>Kết quả</th>
                        <th>Thời gian (ms)</th>
                        <th>Mã lỗi</th>
                      </tr>
                    </thead>
                    <tbody>
                      {job.recentHistory.map((run) => (
                        <tr key={run.id} className="border-t">
                          <td className="py-2">{formatDate(run.startedAt)}</td>
                          <td>{displayText(run.status)}</td>
                          <td>{run.durationMs}</td>
                          <td>{run.safeErrorCode ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                  {!job.recentHistory.length && (
                    <p>Chưa có lần chạy được ghi nhận.</p>
                  )}
                </div>
              </SectionCard>
            ))}
            {data.warnings.map((w) => (
              <p key={w} title={w} className="text-sm text-muted-foreground">
                {displayText(w)}
              </p>
            ))}
          </>
        )}
      </div>
    </PageContainer>
  );
}
