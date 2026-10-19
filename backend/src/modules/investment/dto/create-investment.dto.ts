import { Type } from 'class-transformer';
import {
  IsNumber,
  IsString,
  Matches,
  Max,
  Min,
  IsOptional,
  MaxLength,
} from 'class-validator';
import { INVESTMENT_POLICY } from '../investment.policy';

export class CreateInvestmentDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: INVESTMENT_POLICY.digitsAfterDecimal })
  @Min(INVESTMENT_POLICY.minimum)
  @Max(INVESTMENT_POLICY.maximum)
  amount!: number;

  @IsString()
  @Matches(/^\d{6}$/, { message: 'Transaction PIN must contain exactly 6 digits' })
  transactionPin!: string;

  @IsString()
  @Matches(/^\d{6}$/, { message: 'Smart OTP must contain exactly 6 digits' })
  smartOtp!: string;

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
  signatureData?: string;

  @IsOptional()
  @IsString()
  smartCaTransactionId?: string;

  @IsOptional()
  @IsString()
  @MaxLength(160)
  idempotencyKey?: string;
}
