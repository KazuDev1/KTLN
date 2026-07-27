import { Type } from 'class-transformer';
import { IsNumber, IsUUID, Max, Min } from 'class-validator';

export class CreateInvestmentDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(100_000)
  @Max(2_000_000_000)
  amount!: number;

  @IsUUID()
  loanId!: string;
}
