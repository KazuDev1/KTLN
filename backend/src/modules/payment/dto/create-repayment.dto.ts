import { Type } from 'class-transformer';
import {
  IsNumber,
  IsOptional,
  IsString,
  Matches,
  Max,
  Min,
} from 'class-validator';
import { IsEntityId } from '@common/validators/is-entity-id.decorator';

export class CreateRepaymentDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 2 })
  @Min(1)
  @Max(2_000_000_000)
  amount!: number;

  @IsEntityId('loan', 'LN')
  loanId!: string;

  @IsString()
  @Matches(/^\d{6}$/, { message: 'Smart OTP must contain exactly 6 digits' })
  smartOtp!: string;

  @IsString()
  @IsOptional()
  idempotencyKey?: string;
}
