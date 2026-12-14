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
import { EKYC_STATUSES } from '@infra/database/schemas/database.enums';
import { P2P_CREDIT_RATINGS } from '@modules/credit-score/policies/credit-score.policy';

export const STAFF_CUSTOMER_ACCOUNT_FILTER_STATUSES = [
  'ACTIVE',
  'LOCKED',
] as const;
export const STAFF_CUSTOMER_SORT_FIELDS = ['createdAt', 'creditScore'] as const;
export const STAFF_CUSTOMER_SORT_ORDERS = ['asc', 'desc'] as const;

export class StaffCustomerDirectoryQueryDto {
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
  limit = 7;

  @IsString()
  @MaxLength(120)
  @IsOptional()
  search?: string;

  @IsIn(STAFF_CUSTOMER_ACCOUNT_FILTER_STATUSES)
  @IsOptional()
  status?: (typeof STAFF_CUSTOMER_ACCOUNT_FILTER_STATUSES)[number];

  @IsIn(EKYC_STATUSES)
  @IsOptional()
  ekycStatus?: (typeof EKYC_STATUSES)[number];

  @IsIn(P2P_CREDIT_RATINGS)
  @IsOptional()
  creditRating?: string;

  @IsDateString()
  @IsOptional()
  fromDate?: string;

  @IsDateString()
  @IsOptional()
  toDate?: string;

  @IsIn(STAFF_CUSTOMER_SORT_FIELDS)
  @IsOptional()
  sortBy: (typeof STAFF_CUSTOMER_SORT_FIELDS)[number] = 'createdAt';

  @IsIn(STAFF_CUSTOMER_SORT_ORDERS)
  @IsOptional()
  sortOrder: (typeof STAFF_CUSTOMER_SORT_ORDERS)[number] = 'desc';
}
