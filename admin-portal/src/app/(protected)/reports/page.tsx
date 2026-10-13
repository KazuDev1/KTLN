import { Suspense } from "react";
import { ReportsPanel } from "@/features/analytics/reports-panel";
export default function ReportsPage() { return <Suspense fallback={<p>Đang tải báo cáo…</p>}><ReportsPanel/></Suspense>; }
