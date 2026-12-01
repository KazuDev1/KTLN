const productLabels: Readonly<Record<string, string>> = {
  "P2P Consumer Loan": "Vay tiêu dùng P2P",
  "P2P Salary Loan": "Vay theo lương P2P",
  "P2P Home Loan": "Vay mua nhà P2P",
  "P2P Auto Loan": "Vay mua ô tô P2P",
  "P2P Business Loan": "Vay kinh doanh P2P",
  "Consumer Loan": "Vay tiêu dùng",
  "Salary Loan": "Vay theo lương",
  "Home Loan": "Vay mua nhà",
  "Auto Loan": "Vay mua ô tô",
  "Business Loan": "Vay kinh doanh",
};

export function formatProductName(
  name: string | null | undefined,
  fallbackId?: number | string,
  translate?: (key: string) => string,
): string {
  if (!name) return fallbackId ? `#${fallbackId}` : "—";
  if (translate) {
    try {
      const key = `products.${name}`;
      const translated = translate(key);
      if (translated && translated !== key) return translated;
    } catch {
      // Missing translations retain the existing product label fallback.
    }
  }
  return productLabels[name] ?? name;
}

export function formatProbability(value: number | null): string {
  return value === null ? "—" : `${(value * 100).toFixed(1)}%`;
}
