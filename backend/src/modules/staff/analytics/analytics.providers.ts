import { AnalyticsBalancesService } from './analytics-balances.service';
import { AnalyticsOperationsService } from './analytics-operations.service';
import { AnalyticsOverviewService } from './analytics-overview.service';
import { AnalyticsSeriesService } from './analytics-series.service';
import { AnalyticsRepository } from './analytics.repository';
export const ANALYTICS_PROVIDERS = [
  AnalyticsBalancesService,
  AnalyticsOverviewService,
  AnalyticsOperationsService,
  AnalyticsSeriesService,
  AnalyticsRepository,
];
