import type { TranslationKey } from '@/i18n/types';

type LoanProductNameKey = Extract<TranslationKey, `finance.loanProducts.${string}.name`>;

const LOAN_PRODUCT_NAME_KEYS: Partial<Record<string, LoanProductNameKey>> = {
  P2PA: 'finance.loanProducts.P2PA.name',
  P2PB: 'finance.loanProducts.P2PB.name',
  P2PC: 'finance.loanProducts.P2PC.name',
  P2PH: 'finance.loanProducts.P2PH.name',
  P2PS: 'finance.loanProducts.P2PS.name',
};

export function getLoanProductNameTranslationKey(shortName: string): LoanProductNameKey | undefined {
  return LOAN_PRODUCT_NAME_KEYS[shortName.trim().toUpperCase()];
}
