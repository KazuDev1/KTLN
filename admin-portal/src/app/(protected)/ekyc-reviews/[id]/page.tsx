import { EkycReviewList } from "@/features/users/components/ekyc-review-list/ekyc-review-list";

export default async function EkycReviewDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  return <EkycReviewList key={id} reviewId={id} />;
}
