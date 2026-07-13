import { ApiPropertyOptional } from '@nestjs/swagger';
import {
  ArrayUnique,
  IsArray,
  IsEnum,
  IsOptional,
  IsString,
  MinLength,
} from 'class-validator';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import type { UserStatus } from '../user.types';

export class UpdateUserDto {
  @ApiPropertyOptional({ example: 'System Admin' })
  @IsOptional()
  @IsString()
  @MinLength(2)
  name?: string;

  @ApiPropertyOptional({ enum: Permission, isArray: true })
  @ArrayUnique()
  @IsArray()
  @IsEnum(Permission, { each: true })
  @IsOptional()
  permissions?: Permission[];

  @ApiPropertyOptional({ enum: Role, isArray: true })
  @ArrayUnique()
  @IsArray()
  @IsEnum(Role, { each: true })
  @IsOptional()
  roles?: Role[];

  @ApiPropertyOptional({ enum: ['ACTIVE', 'INACTIVE', 'LOCKED'] })
  @IsEnum(['ACTIVE', 'INACTIVE', 'LOCKED'])
  @IsOptional()
  status?: UserStatus;
}
