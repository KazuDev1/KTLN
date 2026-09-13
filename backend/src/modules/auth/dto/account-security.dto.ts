import { IsString, Matches, MinLength } from 'class-validator';

export class ChangePasswordDto {
  @IsString()
  @MinLength(1)
  currentPassword!: string;

  @IsString()
  @MinLength(12)
  newPassword!: string;

  @IsString()
  @MinLength(12)
  confirmPassword!: string;
}

export class SetTransactionPinDto {
  @IsString()
  @MinLength(1)
  currentPassword!: string;

  @IsString()
  @Matches(/^\d{6}$/)
  pin!: string;

  @IsString()
  @Matches(/^\d{6}$/)
  confirmPin!: string;
}

export class VerifyTransactionPinDto {
  @IsString()
  @Matches(/^\d{6}$/)
  pin!: string;
}
