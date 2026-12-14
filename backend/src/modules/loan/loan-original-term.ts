export type OriginalTermSnapshot = {
  actualDisbursementAt: string;
  originalMaturityAt: string;
  capturedAt: string;
  source: 'FINERACT_INITIAL_DISBURSEMENT';
};

function providerDate(value: unknown): Date | null {
  if (Array.isArray(value) && value.length >= 3) {
    const date = new Date(
      Date.UTC(Number(value[0]), Number(value[1]) - 1, Number(value[2])),
    );
    return Number.isFinite(date.getTime()) ? date : null;
  }
  if (!value) return null;
  const date = new Date(value as string);
  return Number.isFinite(date.getTime()) ? date : null;
}

/** Capture only during initial disbursement; servicing/restructure must never overwrite it. */
export function captureOriginalTermSnapshot(
  existing: OriginalTermSnapshot | null | undefined,
  actualDisbursementDate: Date | null,
  coreLoan: any,
  capturedAt = new Date(),
): OriginalTermSnapshot | null {
  if (existing) return existing;
  const periods = coreLoan.repaymentSchedule?.periods ?? [];
  const maturity = providerDate(
    coreLoan.timeline?.expectedMaturityDate ??
      coreLoan.timeline?.maturityDate ??
      periods[periods.length - 1]?.dueDate,
  );
  if (
    !actualDisbursementDate ||
    !maturity ||
    maturity.getTime() <= actualDisbursementDate.getTime()
  )
    return null;
  return {
    actualDisbursementAt: actualDisbursementDate.toISOString(),
    originalMaturityAt: maturity.toISOString(),
    capturedAt: capturedAt.toISOString(),
    source: 'FINERACT_INITIAL_DISBURSEMENT',
  };
}
