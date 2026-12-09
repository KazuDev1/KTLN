import { Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';

const CONFIG_STATUSES = ['ACTIVE', 'PAUSED', 'CANCELLED'] as const;
const EXECUTION_STATUSES = [
  'RESERVED',
  'PROCESSING',
  'COMPLETED',
  'FAILED',
  'RECONCILIATION_REQUIRED',
] as const;

export class AutoInvestStaffQueryDto {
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

  @IsIn(CONFIG_STATUSES)
  @IsOptional()
  status?: (typeof CONFIG_STATUSES)[number];

  @IsString()
  @MaxLength(120)
  @IsOptional()
  search?: string;
}

export class AutoInvestExecutionStaffQueryDto {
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

  @IsIn(EXECUTION_STATUSES)
  @IsOptional()
  status?: (typeof EXECUTION_STATUSES)[number];

  @IsString()
  @MaxLength(80)
  @IsOptional()
  investorId?: string;

  @IsString()
  @MaxLength(80)
  @IsOptional()
  loanId?: string;

  @IsString()
  @MaxLength(120)
  @IsOptional()
  search?: string;
}
