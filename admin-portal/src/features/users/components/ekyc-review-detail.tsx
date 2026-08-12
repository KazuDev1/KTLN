"use client";

import { useParams, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { useAuth } from "@/features/auth/auth-context";
import { apiRequest } from "@/services/api-client";

type Detail = { id: string; fullName: string | null; citizenId: string | null; status: string; version: number; images: { side: string; url: string }[]; rejectionReason: string | null; updateRequestReason: string | null };
export function EkycReviewDetail() {
  const { accessToken } = useAuth(); const params = useParams<{ id: string }>(); const router = useRouter();
  const [item, setItem] = useState<Detail | null>(null); const [reason, setReason] = useState(""); const [error, setError] = useState<string | null>(null);
  const load = async () => { if (!accessToken) return; try { setItem(await apiRequest<Detail>(`/api/v1/admin/ekyc/reviews/${params.id}`, { accessToken })); } catch { setError("Không thể tải hồ sơ hoặc quyền truy cập không hợp lệ."); } };
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [accessToken, params.id]);
  const claim = async () => { if (!accessToken) return; await apiRequest(`/api/v1/admin/ekyc/reviews/${params.id}/claim`, { accessToken, method: "POST" }); await load(); };
  const decide = async (action: "APPROVE" | "REJECT" | "REQUEST_UPDATE") => { if (!accessToken || !item || (action !== "APPROVE" && reason.trim().length < 5)) return; try { await apiRequest(`/api/v1/admin/ekyc/reviews/${params.id}/decision`, { accessToken, body: JSON.stringify({ action, expectedVersion: item.version, reason: action === "APPROVE" ? "Đã đối chiếu và chấp thuận" : reason }), method: "POST" }); router.push("/ekyc-reviews"); } catch { setError("Quyết định không thành công; hồ sơ có thể đã được thay đổi."); } };
  return <PageContainer className="space-y-5"><PageHeader title="Kiểm tra hồ sơ eKYC" description="Ảnh là URL ký ngắn hạn, chỉ dành cho nhân viên được phân quyền." actions={<Button onClick={() => router.push("/ekyc-reviews")} variant="outline">Quay lại</Button>} />{error ? <p className="text-destructive">{error}</p> : null}{!item ? <p>Đang tải…</p> : <><div className="rounded-lg border p-4"><p><b>Họ tên:</b> {item.fullName ?? "—"}</p><p><b>CCCD:</b> {item.citizenId ?? "—"}</p><p><b>Trạng thái:</b> {item.status}</p><p><b>Lý do trước đó:</b> {item.rejectionReason ?? item.updateRequestReason ?? "—"}</p></div><div className="grid gap-4 md:grid-cols-3">{item.images.map((image) => <figure className="rounded border p-2" key={image.side}><figcaption className="mb-2 font-medium">{image.side}</figcaption><img alt={`eKYC ${image.side}`} className="max-h-80 w-full object-contain" src={image.url} /></figure>)}</div>{item.status === "SUBMITTED" ? <Button onClick={() => void claim()}>Nhận xử lý hồ sơ</Button> : null}{item.status === "UNDER_REVIEW" ? <div className="space-y-3"><textarea className="w-full rounded border p-2" onChange={(event) => setReason(event.target.value)} placeholder="Lý do từ chối hoặc yêu cầu bổ sung (ít nhất 5 ký tự)" value={reason} /><div className="flex gap-2"><Button onClick={() => void decide("APPROVE")}>Duyệt</Button><Button onClick={() => void decide("REQUEST_UPDATE")} variant="outline">Yêu cầu bổ sung</Button><Button onClick={() => void decide("REJECT")} variant="destructive">Từ chối</Button></div></div> : null}</>}</PageContainer>;
}
