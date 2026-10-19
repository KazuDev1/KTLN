import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Matches, Max, Min } from 'class-validator';
import { BadRequestException } from '@nestjs/common';

export const REPORT_KINDS = [
  'loans',
  'funding',
  'repayments',
  'investments',
  'revenue',
  'operations',
  'disbursements',
  'payouts',
] as const;
export type ReportKind = (typeof REPORT_KINDS)[number];
export const TIMEZONE = 'Asia/Ho_Chi_Minh';
const DAY = 86_400_000;

export class AnalyticsQueryDto {
  @IsOptional()
  @IsIn([
    'DISBURSEMENT',
    'DEFAULTED',
    'OVERDUE',
    'FUNDING_DEADLINE',
    'LOAN_REVIEW',
    'MOVEMENT',
    'REFUND',
    'PAYOUT',
    'INVESTOR_EXIT',
    'INVESTOR_SETTLEMENT',
    'EKYC_REVIEW',
  ])
  issueKind?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) from?: string;
  @IsOptional() @Matches(/^\d{4}-\d{2}-\d{2}$/) to?: string;
  @IsOptional() @IsIn(['day', 'week', 'month']) bucket:
    'day' | 'week' | 'month' = 'day';
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) page = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
}

export function resolvePeriod(query: AnalyticsQueryDto, now = new Date()) {
  const today = new Date(now.getTime() + 7 * 3_600_000)
    .toISOString()
    .slice(0, 10);
  const to = query.to ?? today;
  const from =
    query.from ??
    new Date(Date.parse(`${to}T00:00:00+07:00`) - 29 * DAY + 7 * 3_600_000)
      .toISOString()
      .slice(0, 10);
  for (const date of [from, to]) {
    const parsed = new Date(`${date}T00:00:00Z`);
    if (
      !Number.isFinite(parsed.getTime()) ||
      parsed.toISOString().slice(0, 10) !== date
    )
      throw new BadRequestException('Invalid calendar date');
  }
  const start = new Date(`${from}T00:00:00+07:00`);
  const end = new Date(Date.parse(`${to}T00:00:00+07:00`) + DAY);
  const days = (end.getTime() - start.getTime()) / DAY;
  if (days < 1 || days > 366 || to > today)
    throw new BadRequestException(
      'Period must be 1–366 days and cannot end in the future',
    );
  return {
    from,
    to,
    start,
    end,
    timezone: TIMEZONE,
    days,
    bucket: query.bucket ?? 'day',
  };
}

export function csvCell(value: unknown): string {
  let text =
    value == null
      ? ''
      : typeof value === 'object'
        ? (JSON.stringify(value) ?? '')
        : typeof value === 'string' ||
            typeof value === 'number' ||
            typeof value === 'boolean' ||
            typeof value === 'bigint'
          ? String(value)
          : '';
  // Control prefixes must be included to prevent formula injection via tabs/newlines.
  // eslint-disable-next-line no-control-regex
  if (/^[\s\u0000-\u001f]*[=+@-]/u.test(text)) text = `'${text}`;
  return `"${text.replace(/"/g, '""')}"`;
}
