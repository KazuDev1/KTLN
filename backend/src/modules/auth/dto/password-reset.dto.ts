import { IsString, Matches, MinLength } from 'class-validator';

export class PasswordResetRequestDto {
  @IsString()
  @MinLength(1)
  phoneNumber!: string;
}

export class PasswordResetConfirmDto {
  @IsString()
  @MinLength(1)
  phoneNumber!: string;

  @IsString()
  @Matches(/^\d{6}$/)
  otpCode!: string;

  @IsString()
  @MinLength(12)
  password!: string;

  @IsString()
  @MinLength(12)
  confirmPassword!: string;
}
