import { type Connection } from 'mongoose';
import { AnalyticsBalancesService } from './analytics-balances.service';
import { AnalyticsOperationsService } from './analytics-operations.service';
import { AnalyticsOverviewService } from './analytics-overview.service';
import { AnalyticsSeriesService } from './analytics-series.service';
import { AnalyticsRepository } from './analytics.repository';
import { StaffAnalyticsService } from './staff-analytics.service';
export function createAnalyticsFixture(connection: Connection) {
  const db = new AnalyticsRepository(connection);
  const analyticsBalances = new AnalyticsBalancesService(db);
  const analyticsSeries = new AnalyticsSeriesService(db);
  const analyticsOperations = new AnalyticsOperationsService(db);
  const analyticsOverview = new AnalyticsOverviewService(
    db,
    analyticsBalances,
    analyticsOperations,
    analyticsSeries,
  );
  const service = new StaffAnalyticsService(
    analyticsBalances,
    analyticsOverview,
    analyticsOperations,
    analyticsSeries,
    connection,
  );
  return { service, db, analyticsSeries, analyticsBalances };
}
