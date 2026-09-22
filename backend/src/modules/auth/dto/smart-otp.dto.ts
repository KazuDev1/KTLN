import { IsString, Matches } from 'class-validator';

export class VerifySmartOtpDto {
  @IsString()
  @Matches(/^\d{6}$/, { message: 'OTP must contain exactly 6 digits' })
  otp!: string;
}
