import { Type } from 'class-transformer';
import {
  ArrayMaxSize,
  ArrayMinSize,
  IsArray,
  IsBoolean,
  IsDate,
  IsOptional,
  IsIn,
  IsString,
  MaxLength,
  MinLength,
} from 'class-validator';

export class DocumentReferenceDto {
  @IsString()
  @MinLength(3)
  @MaxLength(512)
  documentReference!: string;
}

export class ProfileCorrectionDto {
  @IsString()
  @MinLength(5)
  @MaxLength(500)
  correctionReason!: string;

  @IsOptional()
  @IsString()
  @MaxLength(120)
  fullName?: string;

  @IsOptional()
  @Type(() => Date)
  @IsDate()
  dateOfBirth?: Date;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  permanentAddress?: string;

  @IsOptional()
  @IsString()
  @MaxLength(1000)
  currentAddress?: string;
}

export class ConsentDto {
  @IsBoolean()
  accepted!: boolean;
}

export class ProviderWebhookDto {
  @IsString()
  @MinLength(1)
  @MaxLength(160)
  eventId!: string;

  @IsString()
  @MinLength(1)
  @MaxLength(160)
  providerSessionId!: string;

  @IsString()
  @IsIn(['APPROVED', 'REJECTED', 'MANUAL_REVIEW', 'PENDING'])
  outcome!: 'APPROVED' | 'REJECTED' | 'MANUAL_REVIEW' | 'PENDING';

  @IsOptional()
  @IsString()
  @MaxLength(160)
  rejectionCode?: string;
}

export class SelfieBase64Dto {
  @IsArray()
  @ArrayMinSize(3)
  @ArrayMaxSize(3)
  @IsString({ each: true })
  @MaxLength(3_000_000, { each: true })
  images!: string[];
}

export class DocumentBase64Dto {
  @IsString()
  @MaxLength(14_000_000)
  image!: string;

  @IsIn(['image/jpeg', 'image/png', 'image/webp'])
  mimeType!: 'image/jpeg' | 'image/png' | 'image/webp';
}

export class EkycDecisionDto {
  @IsIn(['APPROVE', 'REJECT', 'REQUEST_UPDATE'])
  action!: 'APPROVE' | 'REJECT' | 'REQUEST_UPDATE';

  @IsString()
  @MinLength(5)
  @MaxLength(1000)
  reason!: string;

  @IsOptional()
  @Type(() => Number)
  expectedVersion?: number;
}
