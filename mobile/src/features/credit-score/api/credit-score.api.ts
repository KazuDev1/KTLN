import { authenticatedRequest } from '@/services/api/authenticated-request';
import { useEffect, useState, useCallback } from 'react';

export type CreditScoreSummary = {
  score: number;
  minScore: number;
  maxScore: number;
  rating: string;
  ratingLabel: string;
  maxLoanAmount: number;
  currency: 'VND';
  debtGroup: number | null;
  eligibleForNewLoan: boolean;
  nextBand?: { minimumScore: number; pointsRequired: number; maxLoanAmount: number };
  bands: { minimumScore: number; maximumScore: number; rating: string; ratingLabel: string; maxLoanAmount: number }[];
};

export const creditScoreApi = {
  async getSummary(): Promise<CreditScoreSummary> {
    const response = await authenticatedRequest('/api/v1/borrower/credit-score');
    if (!response.ok) {
      throw new Error('Failed to fetch credit score');
    }
    const data = await response.json();
    return (data.data ?? data) as CreditScoreSummary;
  },
};

export function useCreditScore() {
  const [data, setData] = useState<CreditScoreSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const fetchScore = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      // Add artificial delay to demonstrate skeleton loader
      await new Promise(resolve => setTimeout(resolve, 1500));
      const summary = await creditScoreApi.getSummary();
      setData(summary);
    } catch (err: any) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const timeout = setTimeout(() => {
      void fetchScore();
    }, 0);
    return () => clearTimeout(timeout);
  }, [fetchScore]);

  return { data, loading, error, refetch: fetchScore };
}
