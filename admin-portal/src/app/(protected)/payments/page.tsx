import { PaymentsPage } from "@/features/oversight/components/payments-page";
import { Suspense } from "react";

export default function Page() {
  return <Suspense fallback={<p>Đang tải giao dịch…</p>}><PaymentsPage /></Suspense>;
}
