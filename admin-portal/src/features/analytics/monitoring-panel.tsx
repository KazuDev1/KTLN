"use client";
import { formatDate } from "@/lib/business-format";
import { displayCell, fieldLabel, displayText } from "@/lib/display-labels";
import { useCallback, useEffect, useRef, useState } from "react";
import { useAuth } from "@/features/auth/auth-context";
import { PageContainer } from "@/components/layout/page-container";
import { SectionCard } from "@/components/cards/section-card";
import { Button } from "@/components/ui/button";
import { jobs, policies, type Jobs } from "./analytics-api";
export function MonitoringPanel({ policy = false }: { policy?: boolean }) {
  const auth = useAuth();
  const allowed = auth.hasPermission("SYSTEM_CONFIG_MANAGE");
  const [data, setData] = useState<Jobs | null>(null);
  const [history, setHistory] = useState<Awaited<
    ReturnType<typeof policies>
  > | null>(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  const sequence = useRef(0);
  const load = useCallback(async () => {
    if (!allowed) return;
    const current = ++sequence.current;
    setLoading(true);
    setError("");
    try {
      if (policy) {
        const value = await policies();
        if (current === sequence.current) setHistory(value);
      } else {
        const value = await jobs();
        if (current === sequence.current) setData(value);
      }
    } catch {
      if (current === sequence.current) {
        setData(null);
        setHistory(null);
        setError(
          "Nguồn giám sát chưa khả dụng. Không suy luận tác vụ nền đang nghỉ hoặc tự tạo lịch sử.",
        );
      }
    } finally {
      if (current === sequence.current) setLoading(false);
    }
  }, [allowed, policy]);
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
          <h1 className="text-2xl font-semibold">
            {policy ? "Lịch sử và phiên bản chính sách" : "Giám sát tác vụ"}
          </h1>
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
        {history && (
          <>
            <p className="text-xs">Thời điểm quan sát: {formatDate(history.asOf)}</p>
            <SectionCard
              title="Phiên bản chính sách quá hạn"
              description="Chỉ phiên bản đã lưu thật."
            >
              <div className="space-y-2">
                {history.versions.map((version, index) => (
                  <pre
                    key={index}
                    className="overflow-auto rounded bg-muted p-3 text-xs"
                  >
                    {Object.entries(version).map(([key, value]) => `${fieldLabel(key)}: ${displayCell(key, value)}`).join("\n")}
                  </pre>
                ))}
                {!history.versions.length && <p>Không có lịch sử phiên bản.</p>}
              </div>
            </SectionCard>
            <SectionCard
              title="Chính sách lưu theo khoản vay"
              description="Dữ liệu quan sát được; không suy luận lịch sử hiệu lực chính sách."
            >
              <div className="space-y-2">
                {history.snapshots.map((snapshot, index) => (
                  <pre
                    key={index}
                    className="overflow-auto rounded bg-muted p-3 text-xs"
                  >
                    {Object.entries(snapshot).map(([key, value]) => `${fieldLabel(key)}: ${displayCell(key, value)}`).join("\n")}
                  </pre>
                ))}
              </div>
            </SectionCard>
            {history.warnings.map((w) => (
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
