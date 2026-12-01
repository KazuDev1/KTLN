export const SIMULATED_BANK = {
  code: 'HDB_SIM',
  name: 'HD Bank',
  simulated: true,
  provider: 'FINERACT_SIMULATION',
  productShortName: 'HDBP',
  currency: 'VND',
} as const;

export const SUPPORTED_BANKS = [SIMULATED_BANK] as const;
export const LOCAL_TEST_OPENING_BALANCE = 10_000_000_000;
export const LOCAL_TEST_CUSTOMER_EMAILS = {
  borrower: 'borrower@p2p.local',
  investor: 'investor@p2p.local',
} as const;

