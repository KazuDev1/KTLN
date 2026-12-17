import { transportRequest } from "@/services/api-transport";

export interface ExplorerLoanItem {
  id: string;
  referenceCode?: string | null;
  amount: string | number | { $numberDecimal?: string } | null;
  termMonths: number;
  status: string;
  blockchainStatus?: string | null;
  blockchainBlockNumber?: string | null;
  createdAt?: string | null;
}

export function fetchMyExplorerLoans(
  accessToken: string,
  signal?: AbortSignal,
) {
  return transportRequest<{ items: ExplorerLoanItem[] }>(
    "/api/v1/borrower/loans?limit=20",
    {
      accessToken,
      signal,
      cache: "no-store",
      credentials: "omit",
    },
  );
}
