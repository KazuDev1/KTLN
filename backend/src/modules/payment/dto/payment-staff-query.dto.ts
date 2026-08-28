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
import {
  PAYMENT_STATUSES,
  PAYMENT_TYPES,
} from '@infra/database/schemas/database.enums';

export class PaymentStaffQueryDto {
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

  @IsIn(PAYMENT_STATUSES)
  @IsOptional()
  status?: (typeof PAYMENT_STATUSES)[number];

  @IsIn(PAYMENT_TYPES)
  @IsOptional()
  type?: (typeof PAYMENT_TYPES)[number];

  @IsString()
  @MaxLength(80)
  @IsOptional()
  loanId?: string;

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
}
