export const SIMULATED_BANK = {
  code: 'HDB_SIM',
  name: 'HD Bank',
  simulated: true,
  provider: 'FINERACT_SIMULATION',
  productShortName: 'HDBPAY',
  currency: 'VND',
} as const;

export const SUPPORTED_BANKS = [SIMULATED_BANK] as const;
