import { Transform, Type } from 'class-transformer';
import {
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Matches,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';

export const SUPPORT_TYPES = [
  'LOAN',
  'SCHEDULE',
  'DISBURSEMENT',
  'PAYMENT',
  'REFUND',
  'PAYOUT',
  'COMPLAINT',
  'DOCUMENT',
  'OTHER',
] as const;
export const SUPPORT_STATUSES = [
  'OPEN',
  'IN_REVIEW',
  'WAITING_FOR_INFORMATION',
  'RESOLVED',
  'REJECTED',
  'CLOSED',
] as const;
export type SupportStatus = (typeof SUPPORT_STATUSES)[number];
export class ExpansionQueryDto {
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(10000) page = 1;
  @IsOptional() @Type(() => Number) @IsInt() @Min(1) @Max(100) limit = 20;
  @IsOptional() @IsString() @MaxLength(100) search?: string;
  @IsOptional() @IsString() @MaxLength(60) status?: string;
  @IsOptional() @IsIn(SUPPORT_TYPES) type?: string;
  @IsOptional() @IsString() @MaxLength(100) assigneeId?: string;
  @IsOptional() @IsIn(['all', 'read', 'unread']) read:
    'all' | 'read' | 'unread' = 'all';
}
export class CreateSupportDto {
  @IsIn(SUPPORT_TYPES) type!: string;
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  subject!: string;
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(3)
  @MaxLength(2000)
  description!: string;
  @IsString() @Matches(/^[A-Za-z0-9_-]{3,100}$/) customerId!: string;
  @IsOptional() @IsString() @Matches(/^[A-Za-z0-9_-]{3,100}$/) loanId?: string;
  @IsString() @Matches(/^[A-Za-z0-9_-]{16,100}$/) requestKey!: string;
}
export class UpdateSupportDto {
  @Type(() => Number) @IsInt() @Min(1) version!: number;
  @IsOptional() @IsIn(SUPPORT_STATUSES) status?: SupportStatus;
  @IsOptional() @IsString() @MaxLength(100) assigneeId?: string;
  @IsOptional() @IsString() @MinLength(1) @MaxLength(2000) note?: string;
}
export class DocumentDraftDto {
  @IsString() @Matches(/^[A-Z][A-Z0-9_]{2,60}$/) code!: string;
  @Transform(({ value }: { value: unknown }) =>
    typeof value === 'string' ? value.trim() : value,
  )
  @IsString()
  @MinLength(3)
  @MaxLength(160)
  name!: string;
  @IsString() @MaxLength(1000) description!: string;
  @IsString() @MaxLength(60) productReference!: string;
  @IsIn(['REQUIRED', 'OPTIONAL']) requirement!: string;
  @Type(() => Number) @IsInt() @Min(0) @Max(1000) displayOrder!: number;
}
export class EditDocumentDraftDto extends DocumentDraftDto {
  @Type(() => Number) @IsInt() @Min(1) version!: number;
}
