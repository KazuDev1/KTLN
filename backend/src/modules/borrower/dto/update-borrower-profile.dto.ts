import { Type } from 'class-transformer';
import {
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { EMPLOYMENT_STATUSES } from '@infra/database/schemas/database.enums';
import type { EmploymentStatus } from '@infra/database/schemas/database.enums';

export class UpdateBorrowerProfileDto {
  @IsOptional()
  @IsIn(EMPLOYMENT_STATUSES)
  employmentStatus?: EmploymentStatus;

  @IsOptional()
  @IsString()
  employerName?: string;

  @Type(() => Number)
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(1_000_000_000_000)
  monthlyIncome?: number;
}
