export const AUTO_INVEST_TERM_OPTIONS = {
  '1_3_MONTHS': { minMonths: 1, maxMonths: 3 },
  '4_6_MONTHS': { minMonths: 4, maxMonths: 6 },
  '7_12_MONTHS': { minMonths: 7, maxMonths: 12 },
  '13_24_MONTHS': { minMonths: 13, maxMonths: 24 },
} as const;

export type AutoInvestTermCriterion =
  keyof typeof AUTO_INVEST_TERM_OPTIONS;

export const AUTO_INVEST_RISK_OPTIONS = ['LOW', 'MEDIUM', 'HIGH'] as const;

export type AutoInvestRiskLevel =
  (typeof AUTO_INVEST_RISK_OPTIONS)[number];
