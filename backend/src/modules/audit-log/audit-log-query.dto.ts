import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

export const AUDIT_LOG_SORT_FIELDS = [
  'createdAt',
  'action',
  'targetType',
] as const;
export const AUDIT_LOG_SORT_ORDERS = ['asc', 'desc'] as const;
export const AUDIT_LOG_RESULTS = ['SUCCESS', 'FAILED', 'SKIPPED'] as const;

export class AuditLogQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  page = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  limit = 20;

  @IsString()
  @MaxLength(120)
  @IsOptional()
  search?: string;

  @IsString()
  @MaxLength(80)
  @IsOptional()
  action?: string;

  @IsString()
  @MaxLength(40)
  @IsOptional()
  targetType?: string;

  @IsIn(AUDIT_LOG_RESULTS)
  @IsOptional()
  result?: (typeof AUDIT_LOG_RESULTS)[number];

  @IsDateString()
  @IsOptional()
  fromDate?: string;

  @IsDateString()
  @IsOptional()
  toDate?: string;

  @IsIn(AUDIT_LOG_SORT_FIELDS)
  @IsOptional()
  sortBy: (typeof AUDIT_LOG_SORT_FIELDS)[number] = 'createdAt';

  @IsIn(AUDIT_LOG_SORT_ORDERS)
  @IsOptional()
  sortOrder: (typeof AUDIT_LOG_SORT_ORDERS)[number] = 'desc';
}
