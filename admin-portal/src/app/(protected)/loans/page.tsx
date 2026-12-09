import { Suspense } from "react";
import { LoanReviewList } from "@/features/loans/components/loan-review-list";

export default function LoansPage() {
  return <Suspense fallback={<p>Đang tải khoản vay…</p>}><LoanReviewList /></Suspense>;
}
