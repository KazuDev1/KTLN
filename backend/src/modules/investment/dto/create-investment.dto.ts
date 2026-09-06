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

export class CreateInvestmentDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(100_000)
  @Max(2_000_000_000)
  amount!: number;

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
  @MaxLength(160)
  idempotencyKey?: string;
}
