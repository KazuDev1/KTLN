/** Editor shows percent; API stores fractional rates, matching platform fee policy. */
export function percentageToFraction(percent: number | null): number {
  return (percent ?? 0) / 100;
}

export function fractionToPercentage(fraction: number): number {
  return fraction * 100;
}
