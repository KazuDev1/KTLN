import { ContractsPage } from "@/features/oversight/components/contracts-page";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ search?: string | string[]; loanId?: string | string[] }>;
}) {
  const { loanId, search } = await searchParams;
  const initialSearch = typeof search === "string" ? search : "";
  return <ContractsPage initialSearch={initialSearch} key={JSON.stringify([loanId, initialSearch])} loanId={typeof loanId === "string" ? loanId : undefined} />;
}
