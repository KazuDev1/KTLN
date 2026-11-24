type SuggestionInput = {
  loanAmount: number;
  maximum: number;
  minimum: number;
  step: number;
  riskLevel: string | null;
};

export function getInvestmentAmountSuggestions({
  loanAmount, maximum, minimum, step, riskLevel,
}: SuggestionInput): number[] {
  if (![loanAmount, maximum, minimum, step].every(Number.isFinite) ||
      loanAmount <= 0 || step <= 0 || minimum < 0) return [];

  const minUnits = Math.max(1, Math.ceil(minimum / step));
  // Reserve the maximum for its own button and avoid duplicate options.
  const lastUnits = Math.floor(maximum / step) - 1;
  if (lastUnits < minUnits) return [];
  const weights = riskLevel === 'LOW' ? [0.05, 0.1]
    : riskLevel === 'MEDIUM' ? [0.03, 0.06] : [0.01, 0.02];
  const first = Math.max(minUnits, Math.min(lastUnits - 1,
    Math.floor(loanAmount * weights[0] / step)));
  const second = Math.min(lastUnits, Math.max(first + 1,
    Math.floor(loanAmount * weights[1] / step)));
  return [...new Set([first, second])].map((units) => units * step);
}
