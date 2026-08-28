export const LOAN_PRODUCT_NAME_MAP: Record<string, string> = {
  'P2P Consumer Loan': 'Vay tiêu dùng P2P',
  'P2P Salary Loan': 'Vay theo lương P2P',
  'P2P Home Loan': 'Vay mua nhà P2P',
  'P2P Auto Loan': 'Vay mua ô tô P2P',
  'P2P Business Loan': 'Vay kinh doanh P2P',
  'Consumer Loan': 'Vay tiêu dùng',
  'Salary Loan': 'Vay theo lương',
  'Home Loan': 'Vay mua nhà',
  'Auto Loan': 'Vay mua ô tô',
  'Business Loan': 'Vay kinh doanh',
};

export function formatLoanProductName(
  name: string | null | undefined,
  fallbackId?: number | string,
): string {
  if (!name) return fallbackId ? `#${fallbackId}` : '—';
  return LOAN_PRODUCT_NAME_MAP[name] ?? name;
}