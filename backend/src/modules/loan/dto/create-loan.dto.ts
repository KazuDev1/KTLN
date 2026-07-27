import { Type } from 'class-transformer';
import {
  IsInt,
  IsNumber,
  IsString,
  Max,
  Min,
  MinLength,
} from 'class-validator';

export class CreateLoanDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1_000_000)
  @Max(2_000_000_000)
  amount!: number;

  @IsString()
  @MinLength(5)
  purpose!: string;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(60)
  termMonths!: number;
}
