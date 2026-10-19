import { apiRequest } from "@/services/api-client";

export interface GlobalSearchResults {
  borrowers: Array<{ id: string; name: string; email: string | null }>;
  loans: Array<{
    id: string;
    reference: string;
    borrowerName: string;
    status: string;
  }>;
  transactions: Array<{
    id: string;
    reference: string;
    loanId: string | null;
    type: string;
    status: string;
  }>;
}

export function searchGlobal(
  query: string,
  accessToken: string,
  signal: AbortSignal,
) {
  const params = new URLSearchParams({ q: query });
  return apiRequest<GlobalSearchResults>(`/api/v1/staff/search?${params}`, {
    accessToken,
    signal,
  });
}
