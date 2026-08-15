import { redirect } from "next/navigation";

export default async function LoanReviewDetailPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  redirect(`/loan-applications/${encodeURIComponent(id)}`);
}
