import { Type } from 'class-transformer';
import {
  IsDate,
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
  @MinLength(5)
  purpose!: string;

  @Type(() => Date)
  @IsDate()
  expectedDisbursementDate!: Date;

  @IsString()
  @IsOptional()
  receivingAccountId?: string;
}
