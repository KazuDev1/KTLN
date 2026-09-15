import { Type } from 'class-transformer';
import {
  IsNumber,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { IsEntityId } from '@common/validators/is-entity-id.decorator';

export class CreateRepaymentDto {
  @Type(() => Number)
  @IsNumber({ maxDecimalPlaces: 0 })
  @Min(1)
  @Max(2_000_000_000)
  amount!: number;

  @IsEntityId('loan', 'LN')
  loanId!: string;

  @IsString()
  @Matches(/^\d{6}$/, { message: 'Smart OTP must contain exactly 6 digits' })
  smartOtp!: string;

  @IsString()
  @MaxLength(160)
  @Matches(/^[A-Za-z0-9._:-]{16,160}$/, {
    message: 'Idempotency key has an invalid format',
  })
  idempotencyKey!: string;

  @IsString()
  @Matches(/^\d{6}$/, { message: 'Transaction PIN must contain exactly 6 digits' })
  transactionPin!: string;
}
