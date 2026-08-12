"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/features/auth/auth-context";
import { apiRequest } from "@/services/api-client";

type Review = { id: string; fullName: string | null; maskedCitizenId: string | null; status: string; submittedAt: string | null; reviewerId: string | null };

export function EkycReviewList() {
  const { accessToken } = useAuth();
  const [rows, setRows] = useState<Review[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const load = async () => {
    if (!accessToken) return;
    setLoading(true); setError(null);
    try { setRows(await apiRequest<Review[]>("/api/v1/admin/ekyc/reviews", { accessToken })); }
    catch { setError("Không thể tải hồ sơ eKYC."); }
    finally { setLoading(false); }
  };
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [accessToken]);
  return <PageContainer className="space-y-5"><PageHeader title="Duyệt eKYC" description="Danh sách hồ sơ thật đang chờ nhân viên xử lý." actions={<Button onClick={() => void load()} variant="outline">Làm mới</Button>} />
    {error ? <p className="text-destructive">{error}</p> : null}
    <div className="rounded-lg border"><table className="w-full text-sm"><thead><tr className="border-b text-left"><th className="p-3">Hồ sơ</th><th className="p-3">CCCD</th><th className="p-3">Trạng thái</th><th className="p-3">Gửi lúc</th><th className="p-3" /></tr></thead><tbody>{loading ? <tr><td className="p-3" colSpan={5}>Đang tải…</td></tr> : rows.map((row) => <tr className="border-b" key={row.id}><td className="p-3">{row.fullName ?? "Chưa có OCR"}</td><td className="p-3">{row.maskedCitizenId ?? "—"}</td><td className="p-3">{row.status}</td><td className="p-3">{row.submittedAt ? new Date(row.submittedAt).toLocaleString("vi-VN") : "—"}</td><td className="p-3"><Button asChild size="sm"><Link href={`/ekyc-reviews/${row.id}`}>Mở duyệt</Link></Button></td></tr>)}</tbody></table></div>
  </PageContainer>;
}
