import { Controller, Get, Param, Query, Res } from '@nestjs/common';
import { ApiBearerAuth, ApiTags } from '@nestjs/swagger';
import type { Response } from 'express';
import { Roles } from '@common/decorators/roles.decorator';
import { StaffOnly } from '@common/decorators/staff-only.decorator';
import { Permissions } from '@common/decorators/permissions.decorator';
import { Role } from '@common/constants/role.constant';
import { Permission } from '@common/constants/permission.constant';
import { SecurityRateLimit } from '@common/security/security-rate-limit.decorator';
import { AnalyticsQueryDto, csvCell } from './analytics-query.dto';
import { StaffAnalyticsService } from './staff-analytics.service';
import { JobMonitorService } from '@modules/job-monitor/job-monitor.service';
import { CurrentUser } from '@common/decorators/current-user.decorator';
import { acceptanceMode } from '@config/admin-acceptance';
import type { RequestWithUser } from '@common/interfaces/request-with-user.interface';

@ApiTags('Staff Analytics')
@ApiBearerAuth()
@StaffOnly()
@Roles(Role.ADMIN, Role.EMPLOYEE)
@Permissions(Permission.FINANCIAL_DATA_READ)
@Controller({ path: 'staff/analytics', version: '1' })
export class StaffAnalyticsController {
  constructor(
    private readonly analytics: StaffAnalyticsService,
    private readonly jobs: JobMonitorService,
  ) {}
  @Get('overview') overview(
    @Query() query: AnalyticsQueryDto,
    @CurrentUser() user: RequestWithUser['user'],
  ) {
    return this.analytics.overview(
      query,
      user?.permissions?.includes(Permission.SYSTEM_CONFIG_MANAGE) ?? false,
    );
  }
  @Get('queue') queue(@Query() query: AnalyticsQueryDto) {
    return this.analytics.queue(query);
  }
  @Get('jobs')
  @Permissions(Permission.SYSTEM_CONFIG_MANAGE)
  monitoring() {
    return this.jobs.read().then((result) => ({
      ...result,
      acceptanceMode: acceptanceMode(),
      workerStartupEnabled: acceptanceMode() === 'off',
    }));
  }
  @Get('policies')
  @Permissions(Permission.SYSTEM_CONFIG_MANAGE)
  policies() {
    return this.analytics.policyHistory();
  }
  @Get('reports/:kind') report(
    @Param('kind') kind: string,
    @Query() query: AnalyticsQueryDto,
  ) {
    return this.analytics.report(kind, query);
  }
  @Get('reports/:kind/export')
  @SecurityRateLimit({
    identifiers: ['user'],
    key: 'analytics-export',
    limit: 6,
    ttlSeconds: 300,
  })
  async export(
    @Param('kind') kind: string,
    @Query() query: AnalyticsQueryDto,
    @Res() response: Response,
  ) {
    const { definition, cursor, total } = await this.analytics.exportCursor(
      kind,
      query,
    );
    const columns = Object.keys(definition.projection).filter(
      (key) => key !== '_id',
    );
    response.setHeader('Content-Type', 'text/csv; charset=utf-8');
    response.setHeader(
      'Content-Disposition',
      `attachment; filename="${kind}-${definition.period.from}-${definition.period.to}.csv"`,
    );
    response.setHeader('Cache-Control', 'no-store');
    response.write('\uFEFF');
    response.write(
      [
        `source=${definition.collection}`,
        `period=${definition.period.from}..${definition.period.to}`,
        'timezone=Asia/Ho_Chi_Minh',
        'currency=VND',
        `timeBasis=${definition.timeBasis}`,
        `asOf=${new Date().toISOString()}`,
        'scope=all filtered rows, current status; provider reversals require reconciliation',
      ]
        .map(csvCell)
        .join(',') + '\r\n',
    );
    response.write(columns.map(csvCell).join(',') + '\r\n');
    try {
      let count = 0;
      for await (const row of cursor) {
        if (response.destroyed) break;
        if (row.__analyticsConflict) throw new Error('EXPORT_SOURCE_CONFLICT');
        if (++count > 50_000) throw new Error('EXPORT_LIMIT_CHANGED');
        const line =
          columns
            .map((column) =>
              csvCell(
                row[column] instanceof Date
                  ? row[column].toISOString()
                  : row[column],
              ),
            )
            .join(',') + '\r\n';
        if (!response.write(line))
          await new Promise<void>((resolve) => {
            const done = () => {
              response.off('drain', done);
              response.off('close', done);
              resolve();
            };
            response.once('drain', done);
            response.once('close', done);
          });
      }
      if (!response.destroyed) {
        if (count !== total) throw new Error('EXPORT_SOURCE_CHANGED');
        response.end();
      }
    } catch {
      // Never terminate a partial file as a successful complete export.
      response.destroy();
    } finally {
      await cursor.close();
    }
  }
}
