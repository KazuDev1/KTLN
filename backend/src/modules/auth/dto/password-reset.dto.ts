import {
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  MinLength,
} from 'class-validator';

export class PasswordResetRequestDto {
  @IsString()
  @MinLength(1)
  phoneNumber!: string;

  @IsOptional()
  @IsString()
  turnstileToken?: string;
}

export class PasswordResetConfirmDto {
  @IsUUID()
  resetRequestId!: string;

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

  @IsOptional()
  @IsString()
  turnstileToken?: string;
}
