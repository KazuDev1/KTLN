/**
 * Compatibility name for the dedicated banking mapping concept. The physical
 * model intentionally reuses the existing `savings_accounts` collection so
 * there is one canonical mapping instead of two account architectures.
 */
export {
  SavingsAccount as FineractSavingsAccountMapping,
  SavingsAccountSchema as FineractSavingsAccountMappingSchema,
} from '@modules/fineract/schemas/savings-account.schema';
