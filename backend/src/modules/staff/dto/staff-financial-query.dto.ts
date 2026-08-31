import { Type } from 'class-transformer';
import { IsInt, IsOptional, Max, Min } from 'class-validator';

export class StaffFinancialQueryDto {
  @IsInt()
  @IsOptional()
  @Type(() => Number)
  @Min(1)
  page = 1;

  @IsInt()
  @IsOptional()
  @Type(() => Number)
  @Min(1)
  @Max(100)
  size = 20;
}

export function paginateFinancialItems<T>(
  items: T[],
  query: StaffFinancialQueryDto,
) {
  const total = items.length;
  const totalPages = Math.max(1, Math.ceil(total / query.size));
  const page = Math.min(query.page, totalPages);
  const start = (page - 1) * query.size;
  return {
    data: items.slice(start, start + query.size),
    pagination: { page, size: query.size, total, totalPages },
  };
}
