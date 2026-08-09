import { IsString, IsUUID, Matches } from 'class-validator';

export class ConfirmSmartOtpDto {
  @IsString()
  @Matches(/^\d{6}$/, { message: 'OTP phải có đúng 6 chữ số' })
  otp!: string;

  @IsUUID()
  activationId!: string;
}

export class VerifySmartOtpDto {
  @IsString()
  @Matches(/^\d{6}$/, { message: 'OTP phải có đúng 6 chữ số' })
  otp!: string;
}
