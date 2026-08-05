import { IsIn, IsOptional, IsString, Matches } from 'class-validator';
import { RISK_TOLERANCES } from '@infra/database/schemas/database.enums';
import type { RiskTolerance } from '@infra/database/schemas/database.enums';

export class UpdateInvestorProfileDto {
  @IsOptional()
  @IsString()
  @Matches(/^[0-9]{6,32}$/)
  bankAccount?: string;

  @IsOptional()
  @IsString()
  bankName?: string;

  @IsOptional()
  @IsIn(RISK_TOLERANCES)
  riskTolerance?: RiskTolerance;
}
