import { LoanReviewList } from "@/features/loans/components/loan-review-list";
import { Suspense } from "react";

export default function LoanApplicationsPage() {
  return <Suspense fallback={<p>Đang tải khoản vay…</p>}><LoanReviewList /></Suspense>;
}
