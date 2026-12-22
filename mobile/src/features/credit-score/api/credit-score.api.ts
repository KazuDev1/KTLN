import { authenticatedRequest } from '@/services/api/authenticated-request';
import { useFocusEffect } from 'expo-router';
import { useState, useCallback } from 'react';

export type CreditScoreSummary = {
  score: number;
  needsEkyc?: boolean;
  needsFinancialProfile?: boolean;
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

export type CreditScoreHistoryItem = {
  id: string;
  loanId: string;
  tierId: string;
  reason: string;
  previousScore: number;
  delta: number;
  requestedDelta: number;
  newScore: number;
  appliedAt: string;
};

export const creditScoreApi = {
  async getSummary(loanId?: string): Promise<CreditScoreSummary> {
    const endpoint = loanId
      ? `/api/v1/investor/loans/${encodeURIComponent(loanId)}/credit-score`
      : '/api/v1/borrower/credit-score';
    const response = await authenticatedRequest(endpoint);
    if (!response.ok) {
      throw new Error('Failed to fetch credit score');
    }
    const data = await response.json();
    return (data.data ?? data) as CreditScoreSummary;
  },
  async getHistory(): Promise<CreditScoreHistoryItem[]> {
    const response = await authenticatedRequest('/api/v1/borrower/credit-score/history');
    if (!response.ok) {
      throw new Error('Failed to fetch credit score history');
    }
    const data = await response.json();
    const list = data.data ?? data;
    return Array.isArray(list) ? (list as CreditScoreHistoryItem[]) : [];
  },
};

export function useCreditScore(loanId?: string) {
  const [data, setData] = useState<CreditScoreSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<Error | null>(null);

  const fetchScore = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const summary = await creditScoreApi.getSummary(loanId);
      setData(summary);
    } catch (err: any) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [loanId]);

  useFocusEffect(useCallback(() => {
    void fetchScore();
  }, [fetchScore]));

  return { data, loading, error, refetch: fetchScore };
}

export function useCreditScoreHistory(enabled = true) {
  const [data, setData] = useState<CreditScoreHistoryItem[]>([]);
  const [loading, setLoading] = useState(enabled);
  const [error, setError] = useState<Error | null>(null);

  const fetchHistory = useCallback(async () => {
    if (!enabled) return;
    setLoading(true);
    setError(null);
    try {
      const items = await creditScoreApi.getHistory();
      setData(items);
    } catch (err: any) {
      setError(err);
    } finally {
      setLoading(false);
    }
  }, [enabled]);

  useFocusEffect(
    useCallback(() => {
      if (!enabled) return;
      void fetchHistory();
    }, [enabled, fetchHistory]),
  );

  return { data, loading, error, refetch: fetchHistory };
}
