export function estimateBorrowerSchedule(
  amount: number,
  annualRate: number,
  months: number,
  method?: string | null,
) {
  if (months <= 0) return { borrowerSchedule: [], totalBorrowerInterest: 0 };
  const rate = annualRate / 1200;
  const principalPerMonth = amount / months;
  // Older marketplace loans may have a fixed payment or no method in the snapshot.
  const fixedPayment = method !== 'amortizationType.equal.principal' && rate > 0
    ? (amount * rate) / (1 - (1 + rate) ** -months)
    : null;
  let balance = amount;
  let totalBorrowerInterest = 0;
  const borrowerSchedule = Array.from({ length: months }, (_, index) => {
    const interest = balance * rate;
    const principal = index === months - 1
      ? balance
      : Math.min(balance, fixedPayment === null ? principalPerMonth : fixedPayment - interest);
    balance -= principal;
    totalBorrowerInterest += interest;
    return { principal, interest };
  });
  return { borrowerSchedule, totalBorrowerInterest };
}
