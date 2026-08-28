import { Type } from 'class-transformer';
import {
  IsEmail,
  IsIn,
  IsInt,
  IsOptional,
  IsString,
  Max,
  MaxLength,
  Min,
  MinLength,
} from 'class-validator';
import {
  STAFF_ROLES,
  STAFF_STATUSES,
  type StaffRole,
  type StaffStatus,
} from '../constants/staff.constants';

export class CreateStaffUserDto {
  @IsEmail()
  email!: string;

  @IsString()
  @MinLength(2)
  @MaxLength(120)
  fullName!: string;

  @IsString()
  @MinLength(12)
  @MaxLength(128)
  initialPassword!: string;

  @IsIn(STAFF_ROLES)
  role!: StaffRole;
}

export class UpdateStaffRoleDto {
  @IsIn(STAFF_ROLES)
  role!: StaffRole;
}

export class UpdateStaffStatusDto {
  @IsIn(STAFF_STATUSES)
  status!: StaffStatus;
}

export class StaffListQueryDto {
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

  @IsString()
  @MaxLength(120)
  @IsOptional()
  search?: string;
}
