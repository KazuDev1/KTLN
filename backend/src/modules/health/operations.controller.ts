import { Controller, Get } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import { Roles } from '@common/decorators/roles.decorator';
import { Role } from '@common/constants/role.constant';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Permission } from '@common/constants/permission.constant';
import { metrics } from './operations';

@StaffOnly()
@Roles(Role.ADMIN)
@Permissions(Permission.SYSTEM_CONFIG_MANAGE)
@Controller({ path: 'staff/operations', version: '1' })
export class OperationsController {
  constructor(@InjectConnection() private readonly db: Connection) {}
  @Get('metrics')
  async snapshot() {
    const start = performance.now();
    try {
      await this.db.db!.command({ ping: 1 }, { timeoutMS: 2000 });
      return {
        ...metrics(),
        mongo: {
          available: true,
          pingMs: Math.round(performance.now() - start),
        },
      };
    } catch {
      return { ...metrics(), mongo: { available: false } };
    }
  }
}
