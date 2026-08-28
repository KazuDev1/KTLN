import type { AiLoanIntent } from './loan-risk-prediction.constants';

/**
 * Canonical product -> model taxonomy mapping.
 *
 * Fineract loan products do not expose a purpose-category field, so this
 * business mapping is owned by the backend. Unknown products deliberately
 * return null instead of silently becoming PERSONAL.
 */
const PRODUCT_PURPOSE_CATEGORY: Readonly<Record<string, AiLoanIntent>> =
  Object.freeze({
    P2PC: 'PERSONAL',
    P2PS: 'PERSONAL',
    P2PH: 'HOMEIMPROVEMENT',
    P2PB: 'VENTURE',
  });

export function purposeCategoryForLoanProduct(
  shortName: string | null | undefined,
): AiLoanIntent | null {
  if (!shortName) return null;
  return (
    PRODUCT_PURPOSE_CATEGORY[String(shortName).trim().toUpperCase()] ?? null
  );
}

export const loanProductPurposeCategory = PRODUCT_PURPOSE_CATEGORY;
