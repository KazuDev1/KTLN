type DisplayQuote = {
  outstandingPrincipal: number;
  dueUnpaidInterest?: number;
  accruedNotDueInterest?: number;
  overdueInterest: number;
  accruedInterest: number;
  earlySettlementFee?: number;
  earlySettlementRate?: number;
  lateFees: number;
  otherFees: number;
};

/** Every monetary value comes directly from the authoritative backend quote. */
export function earlySettlementDisplayRows(quote: DisplayQuote) {
  const rate = new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 4 }).format((quote.earlySettlementRate ?? 0) * 100);
  return [
    { label: 'Dư nợ gốc', amount: quote.outstandingPrincipal },
    { label: 'Lãi đến hạn chưa thanh toán', amount: quote.dueUnpaidInterest ?? quote.overdueInterest },
    { label: 'Lãi phát sinh chưa đến hạn', amount: quote.accruedNotDueInterest ?? quote.accruedInterest },
    { label: `Phí tất toán sớm (${rate}%)`, amount: quote.earlySettlementFee ?? 0 },
    { label: 'Phí phạt', amount: quote.lateFees },
    { label: 'Phí chưa thanh toán', amount: quote.otherFees },
  ].filter((row) => row.amount > 0 || row.label.startsWith('Lãi') || row.label.startsWith('Phí tất toán'));
}

export function isPayoffQuoteExpired(validUntil: string, now: number) {
  const expiry = Date.parse(validUntil);
  return !Number.isFinite(expiry) || expiry <= now;
}
