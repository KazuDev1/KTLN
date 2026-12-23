import { Type } from 'class-transformer';
import {
  IsDateString,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import {
  CONTRACT_STATUSES,
  CONTRACT_TYPES,
} from '@infra/database/schemas/database.enums';

export class ContractStaffQueryDto {
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @IsOptional()
  page = 1;

  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(100)
  @IsOptional()
  limit = 20;

  @IsOptional()
  @IsIn(['PENDING', 'SIGNED', 'EXPIRED', 'DECLINED'])
  signingStatus?: string;
  @IsIn(CONTRACT_STATUSES)
  @IsOptional()
  status?: (typeof CONTRACT_STATUSES)[number];

  @IsIn(CONTRACT_TYPES)
  @IsOptional()
  type?: (typeof CONTRACT_TYPES)[number];

  @IsIn(['APPLICATION', 'FUNDED'])
  @IsOptional()
  scope?: 'APPLICATION' | 'FUNDED';

  @IsString()
  @MaxLength(80)
  @IsOptional()
  loanId?: string;

  @IsString()
  @MaxLength(120)
  @IsOptional()
  search?: string;

  @IsDateString()
  @IsOptional()
  fromDate?: string;

  @IsDateString()
  @IsOptional()
  toDate?: string;
}
