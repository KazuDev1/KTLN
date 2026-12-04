import { ContractsPage } from "@/features/oversight/components/contracts-page";

export default async function Page({
  searchParams,
}: {
  searchParams: Promise<{ loanId?: string | string[] }>;
}) {
  const { loanId } = await searchParams;
  return <ContractsPage key={typeof loanId === "string" ? loanId : ""} loanId={typeof loanId === "string" ? loanId : undefined} />;
}
