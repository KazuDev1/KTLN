import { Type } from 'class-transformer';
import {
  IsBoolean,
  IsNumber,
  IsString,
  Matches,
  Max,
  Min,
  IsOptional,
  MaxLength,
  ValidateIf,
} from 'class-validator';
import { INVESTMENT_POLICY } from '../investment.policy';

export class CreateInvestmentDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: INVESTMENT_POLICY.digitsAfterDecimal })
  @Min(INVESTMENT_POLICY.minimum)
  @Max(INVESTMENT_POLICY.maximum)
  amount!: number;

  @IsOptional()
  @IsBoolean()
  acceptTerms?: boolean;

  @ValidateIf((o) => o.signatureMethod !== 'SMART_CA')
  @IsString()
  @Matches(/^\d{6}$/, {
    message: 'Transaction PIN must contain exactly 6 digits',
  })
  transactionPin?: string;

  @ValidateIf((o) => o.signatureMethod !== 'SMART_CA')
  @IsString()
  @Matches(/^\d{6}$/, { message: 'Smart OTP must contain exactly 6 digits' })
  smartOtp?: string;

  @IsOptional()
  @IsString()
  sourceSavingsAccountId?: string;

  @IsOptional()
  @IsString()
  loanId?: string;

  @IsOptional()
  @IsString()
  signatureMethod?: string;

  @IsOptional()
  @IsString()
  @MaxLength(3_000_000)
  signatureData?: string;

  @IsOptional()
  @IsString()
  smartCaTransactionId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  idempotencyKey?: string;
}
