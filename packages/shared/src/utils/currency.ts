const VND_FORMATTER = new Intl.NumberFormat('vi-VN');

export function formatVnd(amount: number): string {
  return VND_FORMATTER.format(amount);
}

export function formatMoney(amount: number, currency = 'VND'): string {
  if (currency === 'VND') return formatVnd(amount);
  return `${new Intl.NumberFormat('vi-VN').format(Math.abs(amount))} ${currency}`;
}