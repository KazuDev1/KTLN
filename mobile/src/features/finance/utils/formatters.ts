export function formatVnd(value: number) {
  return `${new Intl.NumberFormat('vi-VN').format(Math.abs(value))} ₫`;
}

export function formatSignedVnd(value: number) {
  return `${value >= 0 ? '+' : '-'}${formatVnd(value)}`;
}

export function fundingPercent(funded: number, target: number) {
  return Math.min(100, Math.round((funded / target) * 100));
}
