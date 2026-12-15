import { IsString, Matches, MaxLength } from 'class-validator';

export class CreatePayoffDto {
  @IsString()
  @MaxLength(4096)
  quoteToken!: string;

  @IsString()
  @MaxLength(160)
  @Matches(/^[A-Za-z0-9._:-]{16,160}$/, {
    message: 'Idempotency key has an invalid format',
  })
  idempotencyKey!: string;

  @IsString()
  @Matches(/^\d{6}$/, { message: 'Smart OTP must contain exactly 6 digits' })
  smartOtp!: string;

  @IsString()
  @Matches(/^\d{6}$/, {
    message: 'Transaction PIN must contain exactly 6 digits',
  })
  transactionPin!: string;
}
