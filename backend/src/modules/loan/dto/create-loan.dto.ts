import { Type } from 'class-transformer';
import {
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  Min,
  MinLength,
} from 'class-validator';

export class CreateLoanDto {
  @Type(() => Number)
  @IsInt()
  loanProductId!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(0) // actual validation against Fineract bounds happens in service
  amount!: number;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  termMonths!: number;

  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 4 })
  @Min(0) // actual validation against Fineract bounds happens in service
  requestedInterestRate!: number;

  @IsString()
  @IsOptional()
  purpose?: string;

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
