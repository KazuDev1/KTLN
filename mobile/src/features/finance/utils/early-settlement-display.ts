type DisplayQuote = {
  outstandingPrincipal: number;
  dueUnpaidInterest?: number;
  accruedNotDueInterest?: number;
  overdueInterest: number;
  accruedInterest: number;
  earlySettlementFee?: number;
  earlySettlementRate?: number;
  /** @deprecated Unclassified provider aggregate. */
  lateFees: number;
  overduePrincipalInterest?: number | null;
  lateInterestOnUnpaidInterest?: number | null;
  violationPenalty?: number | null;
  unclassifiedOverdueCharges?: number;
  otherFees: number;
};

/** Every monetary value comes directly from the authoritative backend quote. */
export function earlySettlementDisplayRows(quote: DisplayQuote) {
  const rate = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 4 }).format((quote.earlySettlementRate ?? 0) * 100);
  return [
    { label: 'Dư nợ gốc', amount: quote.outstandingPrincipal },
    { label: 'Lãi đến hạn chưa thanh toán', amount: quote.dueUnpaidInterest ?? quote.overdueInterest },
    { label: 'Lãi phát sinh chưa đến hạn', amount: quote.accruedNotDueInterest ?? quote.accruedInterest },
    { label: `Phí trả nợ trước hạn (${rate}%)`, amount: quote.earlySettlementFee ?? 0 },
    ...(quote.overduePrincipalInterest != null ? [{ label: 'Lãi trên dư nợ gốc quá hạn', amount: quote.overduePrincipalInterest }] : []),
    ...(quote.lateInterestOnUnpaidInterest != null ? [{ label: 'Lãi chậm trả trên tiền lãi', amount: quote.lateInterestOnUnpaidInterest }] : []),
    ...(quote.violationPenalty != null ? [{ label: 'Phạt vi phạm khác', amount: quote.violationPenalty }] : []),
    { label: 'Khoản quá hạn chưa phân loại', amount: quote.unclassifiedOverdueCharges ?? (quote.overduePrincipalInterest != null && quote.lateInterestOnUnpaidInterest != null && quote.violationPenalty != null ? 0 : quote.lateFees) },
    { label: 'Phí chưa thanh toán', amount: quote.otherFees },
  ].filter((row) => row.amount > 0 || row.label.startsWith('Lãi') || row.label.startsWith('Phí trả nợ trước hạn'));
}

export function isPayoffQuoteExpired(validUntil: string, now: number) {
  const expiry = Date.parse(validUntil);
  return !Number.isFinite(expiry) || expiry <= now;
}
