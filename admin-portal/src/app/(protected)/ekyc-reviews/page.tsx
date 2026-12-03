import { EkycReviewList } from "@/features/users/components/ekyc-review-list/ekyc-review-list";

export default async function EkycReviewsPage({
  searchParams,
}: {
  searchParams: Promise<{ status?: string }>;
}) {
  const { status } = await searchParams;
  const initialStatus =
    status === "SUBMITTED" || status === "PENDING" ? "SUBMITTED" : "all";
  return <EkycReviewList key={initialStatus} initialStatus={initialStatus} />;
}
