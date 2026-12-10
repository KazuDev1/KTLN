import { Type } from 'class-transformer';
import {
  ArrayMinSize,
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsDate,
  IsEmail,
  IsEnum,
  IsIn,
  IsOptional,
  IsString,
  Matches,
  MinLength,
  ValidateIf,
} from 'class-validator';
import type { CustomerRoleCode } from '@infra/database/schemas/database.enums';

export enum RegistrationRole {
  BORROWER = 'BORROWER',
  INVESTOR = 'INVESTOR',
}

export class RegisterDto {
  @IsString()
  @MinLength(2)
  fullName!: string;

  @IsString()
  @MinLength(1)
  phoneNumber!: string;

  @IsString()
  @Matches(/^\d{6}$/)
  otpCode!: string;

  @IsOptional()
  @IsEmail()
  email?: string;

  @Type(() => Date)
  @IsOptional()
  @IsDate()
  dateOfBirth?: Date;

  @IsString()
  @MinLength(12)
  password!: string;

  @IsString()
  @ValidateIf((value: RegisterDto) => value.password !== undefined)
  confirmPassword!: string;

  @IsOptional()
  @IsEnum(RegistrationRole)
  role?: RegistrationRole;

  /**
   * @deprecated Compatibility only. New clients must send `role`.
   * The service rejects privileged roles and canonicalizes LENDER to INVESTOR.
   */
  @IsOptional()
  @IsArray()
  @ArrayMinSize(1)
  @ArrayMaxSize(1)
  @IsIn(['BORROWER', 'INVESTOR', 'LENDER'], { each: true })
  roles?: Array<CustomerRoleCode | 'LENDER'>;

  @IsBoolean()
  acceptedTerms!: boolean;

  @IsBoolean()
  acceptedPrivacyPolicy!: boolean;

  @IsOptional()
  @Matches(/^[A-Za-z0-9_-]{8,128}$/)
  idempotencyKey?: string;

  @IsOptional()
  @IsString()
  turnstileToken?: string;
}
