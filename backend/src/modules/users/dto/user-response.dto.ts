import { ApiProperty } from '@nestjs/swagger';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import type { UserStatus } from '../user.types';

export class UserResponseDto {
  @ApiProperty()
  email!: string;

  @ApiProperty()
  id!: string;

  @ApiProperty()
  name!: string;

  @ApiProperty({ enum: Permission, isArray: true })
  permissions!: Permission[];

  @ApiProperty({ enum: Role, isArray: true })
  roles!: Role[];

  @ApiProperty({ enum: ['ACTIVE', 'INACTIVE', 'LOCKED'] })
  status!: UserStatus;
}
