import { Type } from 'class-transformer';
import { IsNumber, IsString, IsUUID, Matches, Max, Min } from 'class-validator';

export class CreateInvestmentDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(100_000)
  @Max(2_000_000_000)
  amount!: number;

  @IsUUID()
  loanId!: string;

  @IsString()
  @Matches(/^\d{6}$/, { message: 'Smart OTP must contain exactly 6 digits' })
  smartOtp!: string;
}
