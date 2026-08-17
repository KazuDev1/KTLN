import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  Max,
  Min,
} from 'class-validator';
import { EMPLOYMENT_STATUSES } from '@infra/database/schemas/database.enums';
import type { EmploymentStatus } from '@infra/database/schemas/database.enums';
import { AI_HOME_OWNERSHIP_VALUES } from '../borrower-risk-profile.constants';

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

  @IsOptional()
  @IsIn(AI_HOME_OWNERSHIP_VALUES)
  homeOwnership?: (typeof AI_HOME_OWNERSHIP_VALUES)[number];

  @Type(() => Number)
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0)
  @Max(60)
  employmentLengthYears?: number;

  @IsOptional()
  @IsBoolean()
  /** @deprecated Accepted for old clients only; the server ignores it. */
  hasPriorDefault?: boolean;

  @Type(() => Number)
  @IsOptional()
  @IsNumber({ maxDecimalPlaces: 0 })
  @Min(0)
  @Max(100)
  /** @deprecated Accepted for old clients only; the server ignores it. */
  creditHistoryLengthYears?: number;
}
