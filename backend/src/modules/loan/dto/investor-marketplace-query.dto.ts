import { Type } from 'class-transformer';
import { IsIn, IsInt, IsOptional, Max, Min } from 'class-validator';

export class InvestorMarketplaceQueryDto {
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

  @IsIn(['createdAt', 'amount', 'annualInterestRate', 'aiProbabilityOfDefault'])
  @IsOptional()
  sortBy?:
    'createdAt' | 'amount' | 'annualInterestRate' | 'aiProbabilityOfDefault';

  @IsIn(['asc', 'desc'])
  @IsOptional()
  sortOrder?: 'asc' | 'desc';
}

export interface InvestorMarketplacePagination {
  page: number;
  limit: number;
  totalItems: number;
  totalPages: number;
  hasNextPage: boolean;
  hasPreviousPage: boolean;
}

export interface InvestorMarketplaceResponse<T = unknown> {
  items: T[];
  pagination: InvestorMarketplacePagination;
}
