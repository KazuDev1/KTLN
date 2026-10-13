/** Read-only classification; never changes servicing status or monetary amounts. */
export function installmentDisplayStatus(
  installment: {
    remainingTotal: number;
    totalPaid: number;
    status: string;
    dueDate: string | null;
  },
  now = new Date(),
) {
  if (installment.remainingTotal === 0 || installment.status === 'PAID')
    return 'PAID';
  if (installment.status === 'OVERDUE') return 'OVERDUE';
  if (installment.totalPaid > 0) return 'PARTIALLY_PAID';
  if (!installment.dueDate) return installment.status;
  const today = new Date(now.getTime() + 7 * 3600000)
    .toISOString()
    .slice(0, 10);
  const due = installment.dueDate.slice(0, 10);
  return due < today ? 'OVERDUE' : due === today ? 'DUE' : 'UPCOMING';
}
