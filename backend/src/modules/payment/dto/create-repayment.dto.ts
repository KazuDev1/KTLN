import { Type } from 'class-transformer';
import {
  IsInt,
  IsString,
  Matches,
  MaxLength,
  Min,
} from 'class-validator';
import { IsEntityId } from '@common/validators/is-entity-id.decorator';

export class CreateRepaymentDto {
  @IsEntityId('loan', 'LN')
  loanId!: string;

  /** The client selects a schedule period; the server loads the amount. */
  @Type(() => Number)
  @IsInt()
  @Min(1)
  installmentNumber!: number;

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
