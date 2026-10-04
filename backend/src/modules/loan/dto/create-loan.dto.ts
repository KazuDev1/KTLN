import { ApiProperty } from '@nestjs/swagger';
import { Type } from 'class-transformer';
import {
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MinLength,
} from 'class-validator';
import { AI_LOAN_INTENTS } from '../loan-risk-prediction.constants';

export class CreateLoanDto {
  @Type(() => Number)
  @IsInt()
  loanProductId!: number;

  @Type(() => Number)
  @IsInt()
  @Min(0) // actual validation against Fineract bounds happens in service
  amount!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @ApiProperty({ description: 'Loan term in months, determining maturity; not the repayment installment frequency.' })
  termMonths!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0) // actual validation against Fineract bounds happens in service
  requestedInterestRate!: number;

  @IsString()
  @IsOptional()
  purpose?: string;

  /**
   * Legacy client hint kept for backwards-compatible payloads. The backend
   * ignores its value and derives the category from the selected product.
   */
  @IsString()
  @IsOptional()
  loanIntent?: (typeof AI_LOAN_INTENTS)[number];

  @IsString()
  @IsOptional()
  receivingAccountId?: string;

  /**
   * Optional canonical preview fingerprint accepted at final submission.
   * Financial values are always re-derived by the backend.
   */
  @IsString()
  @IsOptional()
  previewFingerprint?: string;
}
