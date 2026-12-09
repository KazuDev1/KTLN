import { IsString, Matches, MinLength } from 'class-validator';

export class ActivateSmartOtpDto {
  @IsString()
  @MinLength(1)
  currentPassword!: string;
}

export class VerifySmartOtpDto {
  @IsString()
  @Matches(/^\d{6}$/, { message: 'OTP must contain exactly 6 digits' })
  otp!: string;
}
