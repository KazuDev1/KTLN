import { BadRequestException, Injectable } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import { type Connection } from 'mongoose';
import { type Doc } from './analytics-aggregation';
import { AnalyticsBalancesService } from './analytics-balances.service';
import { AnalyticsOperationsService } from './analytics-operations.service';
import { AnalyticsOverviewService } from './analytics-overview.service';
import { AnalyticsQueryDto, resolvePeriod } from './analytics-query.dto';
import { AnalyticsSeriesService } from './analytics-series.service';

/** Read-only Mongo aggregations. No provider calls, worker execution or business writes. */
@Injectable()
export class StaffAnalyticsService {
  repayments(kind: string, query: AnalyticsQueryDto, download = false) {
    if (kind !== 'repayments') throw new BadRequestException('Unknown report');
    const period = resolvePeriod(query);
    const cursor = this.connection
      .db!.collection<{
        id: string;
        amount: import('mongoose').Types.Decimal128;
        type: string;
        status: string;
        repaymentRefunded?: boolean;
        completedAt: Date;
      }>('payments')
      .find(
        {
          type: 'REPAYMENT',
          status: 'COMPLETED',
          repaymentRefunded: { $ne: true },
          completedAt: { $gte: period.start, $lt: period.end },
        },
        { projection: { _id: 0, id: 1, amount: 1, completedAt: 1 } },
      )
      .sort({ completedAt: -1, _id: -1 });
    if (!download)
      cursor.skip((query.page - 1) * query.limit).limit(query.limit);
    return { cursor, period };
  }

  constructor(
    private readonly analyticsBalances: AnalyticsBalancesService,
    private readonly analyticsOverview: AnalyticsOverviewService,
    private readonly analyticsOperations: AnalyticsOperationsService,
    private readonly analyticsSeries: AnalyticsSeriesService,
    @InjectConnection() private readonly connection: Connection,
  ) {}

  customerFinancialSummary(userId: string, kind: 'borrower' | 'investor') {
    return this.analyticsBalances.customerFinancialSummary(userId, kind);
  }

  overview(query: AnalyticsQueryDto) {
    return this.analyticsOverview.overview(query);
  }

  operationalCounts() {
    return this.analyticsOperations.operationalCounts();
  }

  series(
    collection: string,
    match: Doc,
    field: string,
    amount: string | null,
    query: AnalyticsQueryDto,
  ) {
    return this.analyticsSeries.series(collection, match, field, amount, query);
  }

  queue(query: AnalyticsQueryDto) {
    return this.analyticsOperations.queue(query);
  }

  policyHistory() {
    return this.analyticsOperations.policyHistory();
  }
}
