import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import {
  LOAN_STATUSES,
  type LoanStatus,
} from '@infra/database/schemas/database.enums';

export class BorrowerLoanListQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  page = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  @IsOptional()
  limit = 10;

  @IsIn([...LOAN_STATUSES])
  @IsOptional()
  status?: LoanStatus;

  @IsOptional()
  @IsIn(['true', 'false'])
  servicingOnly?: string;
}

export interface BorrowerLoanListPagination {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface BorrowerLoanListResponse<T = unknown> {
  items: T[];
  pagination: BorrowerLoanListPagination;
}
