import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';
import { INVESTMENT_STATUSES } from '@infra/database/schemas/database.enums';

export class InvestmentListQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  page?: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(50)
  @IsOptional()
  limit?: number;

  @IsIn(INVESTMENT_STATUSES)
  @IsOptional()
  status?: (typeof INVESTMENT_STATUSES)[number];

  @IsIn(['createdAt', 'amount'])
  @IsOptional()
  sortBy?: 'createdAt' | 'amount';

  @IsIn(['asc', 'desc'])
  @IsOptional()
  sortOrder?: 'asc' | 'desc';
}

export interface InvestmentListPagination {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface InvestmentListResponse<T = unknown> {
  items: T[];
  pagination: InvestmentListPagination;
}
