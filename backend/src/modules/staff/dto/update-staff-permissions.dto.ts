import {
  ArrayMaxSize,
  ArrayUnique,
  IsArray,
  IsIn,
  IsInt,
  Min,
} from 'class-validator';
import { Permission } from '@common/constants/permission.constant';

export class UpdateStaffPermissionsDto {
  @IsArray()
  @ArrayUnique()
  @ArrayMaxSize(Object.values(Permission).length)
  @IsIn(Object.values(Permission), { each: true })
  permissions!: Permission[];

  @IsInt()
  @Min(0)
  revision!: number;
}
