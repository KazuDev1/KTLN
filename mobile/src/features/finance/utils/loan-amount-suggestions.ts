import { LOAN_AMOUNT_STEP } from '../loan-amount.constants';

export function getLoanAmountSuggestions(input: string, min: number, max: number): number[] {
  const amount = Number(input);
  if (!Number.isSafeInteger(amount) || amount <= 0) return [];

  const suggestions: number[] = [];
  for (let scale = amount * 10; scale <= max && suggestions.length < 3; scale *= 10) {
    for (const multiplier of [1, 2, 5]) {
      const candidate = scale * multiplier;
      if (
        suggestions.length < 3 &&
        Number.isSafeInteger(candidate) &&
        candidate >= min &&
        candidate <= max &&
        candidate % LOAN_AMOUNT_STEP === 0
      ) {
        suggestions.push(candidate);
      }
    }
  }
  return suggestions;
}
