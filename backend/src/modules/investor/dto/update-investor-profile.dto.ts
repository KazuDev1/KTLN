import { IsEnum, IsOptional, IsString, Matches } from 'class-validator';
import { RiskTolerance } from '@prisma/client';

export class UpdateInvestorProfileDto {
  @IsOptional()
  @IsString()
  @Matches(/^[0-9]{6,32}$/)
  bankAccount?: string;

  @IsOptional()
  @IsString()
  bankName?: string;

  @IsOptional()
  @IsEnum(RiskTolerance)
  riskTolerance?: RiskTolerance;
}
