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
import { INVESTMENT_STATUSES } from '@infra/database/schemas/database.enums';

export class InvestmentStaffQueryDto {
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

  @IsIn(INVESTMENT_STATUSES)
  @IsOptional()
  status?: (typeof INVESTMENT_STATUSES)[number];

  @IsString()
  @MaxLength(80)
  @IsOptional()
  loanId?: string;

  @IsString()
  @MaxLength(80)
  @IsOptional()
  investorId?: string;

  @IsString()
  @MaxLength(120)
  @IsOptional()
  search?: string;

  @IsDateString()
  @IsOptional()
  fromDate?: string;

  @IsDateString()
  @IsOptional()
  toDate?: string;

  @IsIn(['loan'])
  @IsOptional()
  groupBy?: 'loan';
}
