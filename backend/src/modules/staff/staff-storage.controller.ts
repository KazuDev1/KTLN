import { Controller, Get } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import { ObjectStorageService } from '@integrations/object-storage.service';

@ApiBearerAuth()
@ApiTags('Staff Storage')
@StaffOnly()
@Roles(Role.ADMIN, Role.EMPLOYEE)
@Permissions(Permission.SYSTEM_CONFIG_MANAGE)
@Controller({ path: 'staff/storage', version: '1' })
export class StaffStorageController {
  constructor(private readonly storage: ObjectStorageService) {}

  @Get()
  @ApiOperation({
    summary:
      'List every MinIO bucket with all stored objects and short-lived signed view URLs',
  })
  listBuckets() {
    return this.storage.listBucketsWithObjects();
  }
}
