export const RISK_LEVEL_LABELS_VN: Record<string, string> = {
  LOW: 'Thấp',
  MEDIUM: 'Trung bình',
  HIGH: 'Cao',
  CRITICAL: 'Rất cao',
};

export const RISK_LEVEL_CLASSES: Record<string, string> = {
  LOW: 'border-success/30 bg-success/10 text-success font-semibold',
  MEDIUM: 'border-warning/30 bg-warning/10 text-warning font-semibold',
  HIGH: 'border-destructive/30 bg-destructive/10 text-destructive font-semibold',
  CRITICAL: 'border-destructive/30 bg-destructive/10 text-destructive font-semibold',
  default: 'border-border bg-muted text-muted-foreground font-semibold',
};

export function getVietnameseRiskLevel(risk: string | null): string {
  if (!risk) return '—';
  return RISK_LEVEL_LABELS_VN[risk] ?? risk;
}

export function getRiskLevelClass(risk: string | null): string {
  if (!risk) return RISK_LEVEL_CLASSES.default;
  return RISK_LEVEL_CLASSES[risk] ?? RISK_LEVEL_CLASSES.default;
}