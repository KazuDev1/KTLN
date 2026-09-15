export const LOAN_AMOUNT_STEP = 100_000;
export const LOAN_AMOUNT_STEP_ERROR = 'Số tiền vay phải là bội số của 100.000 ₫';

export function alignLoanAmountMin(value: number) {
  return Math.ceil(value / LOAN_AMOUNT_STEP) * LOAN_AMOUNT_STEP;
}

export function alignLoanAmountMax(value: number) {
  return Math.floor(value / LOAN_AMOUNT_STEP) * LOAN_AMOUNT_STEP;
}
