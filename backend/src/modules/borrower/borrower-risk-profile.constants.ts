export const AI_HOME_OWNERSHIP_VALUES = [
  'OWN',
  'MORTGAGE',
  'RENT',
  'OTHER',
] as const;

export type AiHomeOwnership = (typeof AI_HOME_OWNERSHIP_VALUES)[number];
