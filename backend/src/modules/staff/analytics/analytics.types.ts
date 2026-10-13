export interface Metric {
  id: string;
  label: string;
  value: string | null;
  unit: 'VND' | 'count';
  source: string;
  calculation: string;
  population: string;
  timeBasis: string;
  timestampField: string | null;
  deduplication: string;
  reversalTreatment: string;
  asOf: string;
  lastSyncedAt: string | null;
  lastEventAt: string | null;
  status: 'AVAILABLE' | 'STALE' | 'UNAVAILABLE';
  href?: string;
}
export interface QueueItem {
  id: string;
  kind: string;
  targetId: string;
  loanId?: string;
  amount: string | null;
  amountCurrency: string | null;
  amountBasis: string;
  status: string;
  occurredAt: Date | null;
  priority: number;
  href: string;
  ageHours: number | null;
}
