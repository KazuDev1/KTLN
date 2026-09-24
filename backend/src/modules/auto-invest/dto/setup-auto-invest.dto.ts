import { Type } from 'class-transformer';
import { OmitType } from '@nestjs/swagger';
import {
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';

export class AutoInvestTermRangeDto {
  @IsInt()
  @Min(1)
  minMonths!: number;

  @IsInt()
  @Min(1)
  maxMonths!: number;
}

export class SetupAutoInvestDto {
  @Type(() => Number)
  @IsInt()
  @Min(100_000)
  totalBudget!: number;

  @Type(() => Number)
  @IsInt()
  @Min(100_000)
  perLoanAmount!: number;

  @Type(() => Number)
  @IsInt()
  @Min(100_000)
  perBorrowerLimit!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(20)
  minInterestRate!: number;

  @Type(() => Number)
  @IsNumber()
  @Min(0)
  @Max(20)
  maxInterestRate!: number;

  @IsArray()
  @ArrayMinSize(1)
  @ValidateNested({ each: true })
  @Type(() => AutoInvestTermRangeDto)
  termRanges!: AutoInvestTermRangeDto[];

  @IsArray()
  @ArrayMinSize(1)
  @IsIn(['LOW', 'MEDIUM', 'HIGH'], { each: true })
  riskLevels!: ('LOW' | 'MEDIUM' | 'HIGH')[];

  @IsArray()
  @ArrayMinSize(1)
  @IsInt({ each: true })
  loanProductIds!: number[];

  @IsBoolean()
  autoReinvest!: boolean;

  @IsOptional()
  @IsString()
  sourceSavingsAccountId?: string;

  @IsString()
  @Matches(/^\d{6}$/)
  transactionPin!: string;

  @IsString()
  @Matches(/^\d{6}$/)
  smartOtp!: string;
}

export class TopUpAutoInvestDto {
  @Type(() => Number)
  @IsInt()
  @Min(100_000)
  amount!: number;

  @IsString()
  @Matches(/^[A-Za-z0-9:_-]{8,128}$/)
  idempotencyKey!: string;

  @IsString()
  @Matches(/^\d{6}$/)
  transactionPin!: string;

  @IsString()
  @Matches(/^\d{6}$/)
  smartOtp!: string;
}

export class UpdateAutoInvestDto extends OmitType(SetupAutoInvestDto, [
  'transactionPin',
  'smartOtp',
] as const) {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  configVersion!: number;

  @IsOptional()
  @IsString()
  @Matches(/^\d{6}$/)
  transactionPin?: string;

  @IsOptional()
  @IsString()
  @Matches(/^\d{6}$/)
  smartOtp?: string;
}
