import { Param, Header, StreamableFile } from '@nestjs/common';
import { Readable } from 'node:stream';
import { csvCell } from './analytics-query.dto';
import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Role } from '@common/constants/role.constant';
import { Permission } from '@common/constants/permission.constant';
import { AnalyticsQueryDto } from './analytics-query.dto';
import { StaffAnalyticsService } from './staff-analytics.service';

@ApiTags('Staff Analytics')
@ApiBearerAuth()
@StaffOnly()
@Roles(Role.ADMIN, Role.EMPLOYEE)
@Permissions(Permission.FINANCIAL_DATA_READ)
@Controller({ path: 'staff/analytics', version: '1' })
export class StaffAnalyticsController {
  constructor(private readonly analytics: StaffAnalyticsService) {}
  @Get('overview') overview(@Query() query: AnalyticsQueryDto) {
    return this.analytics.overview(query);
  }
  @Get('queue') queue(@Query() query: AnalyticsQueryDto) {
    return this.analytics.queue(query);
  }
  @Get('reports/:kind')
  async report(@Param('kind') kind: string, @Query() query: AnalyticsQueryDto) {
    const { cursor, period } = this.analytics.repayments(kind, query);
    const items = (await cursor.toArray()).map((row) => ({
      ...row,
      amount: String(row.amount),
    }));
    return { items, period, page: query.page, limit: query.limit };
  }

  @Get('reports/:kind/export')
  @Header('Content-Disposition', 'attachment; filename="repayments.csv"')
  exportReport(@Param('kind') kind: string, @Query() query: AnalyticsQueryDto) {
    const { cursor, period } = this.analytics.repayments(kind, query, true);
    async function* rows() {
      try {
        yield 'source=payments,from=' +
          period.from +
          ',to=' +
          period.to +
          '\r\nid,amount,completedAt\r\n';
        for await (const row of cursor)
          yield [row.id, String(row.amount), row.completedAt.toISOString()]
            .map(csvCell)
            .join(',') + '\r\n';
      } finally {
        await cursor.close();
      }
    }
    return new StreamableFile(Readable.from(rows()), {
      type: 'text/csv; charset=utf-8',
    });
  }

  @Get('policies')
  @Permissions(Permission.SYSTEM_CONFIG_MANAGE)
  policies() {
    return this.analytics.policyHistory();
  }
}
