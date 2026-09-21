export type AutoInvestTermCriterion = '1_3_MONTHS' | '3_6_MONTHS' | '6_12_MONTHS' | '12_24_MONTHS';
export type AutoInvestTermClassification = 1 | 2 | 3 | 4;

export const AUTO_INVEST_TERM_OPTIONS: readonly {
  classification: AutoInvestTermClassification;
  criterion: AutoInvestTermCriterion;
  label: string;
}[] = [
  { classification: 1, criterion: '1_3_MONTHS', label: '1-3 tháng' },
  { classification: 2, criterion: '3_6_MONTHS', label: '3-6 tháng' },
  { classification: 3, criterion: '6_12_MONTHS', label: '6-12 tháng' },
  { classification: 4, criterion: '12_24_MONTHS', label: '12-24 tháng' },
];

export const AUTO_INVEST_TERM_CLASSIFICATION_BY_CRITERION: Record<
  AutoInvestTermCriterion,
  AutoInvestTermClassification
> = {
  '1_3_MONTHS': 1,
  '3_6_MONTHS': 2,
  '6_12_MONTHS': 3,
  '12_24_MONTHS': 4,
};
