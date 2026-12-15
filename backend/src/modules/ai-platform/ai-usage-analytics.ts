import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AiConfigMigrationService } from './ai-config-migration.service';
import { getAiUsageDateKey } from './ai-platform.types';
import { AiUsageLogEntity } from './schemas/ai-usage-log.schema';

@Injectable()
export class AiUsageAnalytics {
  constructor(
    @InjectModel(AiUsageLogEntity.name)
    private readonly usageLogs: Model<AiUsageLogEntity>,
    private readonly migration: AiConfigMigrationService,
  ) {}

  async getUsageAnalytics() {
    await this.migration.ensureMigrated();
    const logs = await this.usageLogs
      .find({})
      .sort({ createdAt: -1 })
      .limit(1000)
      .lean()
      .exec();

    const today = getAiUsageDateKey();
    let totalRequests = 0;
    let successCount = 0;
    let errorCount = 0;
    let latencySum = 0;
    let promptTokens = 0;
    let completionTokens = 0;
    let totalTokens = 0;
    let todayRequests = 0;
    let todayTokens = 0;

    const byProviderMap = new Map<
      string,
      {
        providerId: string;
        providerCode: string;
        providerName: string;
        requests: number;
        successCount: number;
        errorCount: number;
        latencySum: number;
        promptTokens: number;
        completionTokens: number;
        totalTokens: number;
      }
    >();

    const byModelMap = new Map<
      string,
      {
        providerId: string;
        providerName: string;
        modelId: string;
        requests: number;
        successCount: number;
        errorCount: number;
        latencySum: number;
        promptTokens: number;
        completionTokens: number;
        totalTokens: number;
        lastUsedAt: string | null;
      }
    >();

    const dailyMap = new Map<
      string,
      {
        date: string;
        requests: number;
        successCount: number;
        errorCount: number;
        totalTokens: number;
        promptTokens: number;
        completionTokens: number;
      }
    >();

    for (const row of logs) {
      totalRequests += 1;
      if (row.ok) successCount += 1;
      else errorCount += 1;
      latencySum += row.latencyMs ?? 0;
      promptTokens += row.promptTokens ?? 0;
      completionTokens += row.completionTokens ?? 0;
      totalTokens += row.totalTokens ?? 0;
      if (row.dateKey === today) {
        todayRequests += 1;
        todayTokens += row.totalTokens ?? 0;
      }

      const pCur = byProviderMap.get(row.providerId) ?? {
        providerId: row.providerId,
        providerCode: row.providerCode,
        providerName: row.providerName,
        requests: 0,
        successCount: 0,
        errorCount: 0,
        latencySum: 0,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
      };
      pCur.requests += 1;
      if (row.ok) pCur.successCount += 1;
      else pCur.errorCount += 1;
      pCur.latencySum += row.latencyMs ?? 0;
      pCur.promptTokens += row.promptTokens ?? 0;
      pCur.completionTokens += row.completionTokens ?? 0;
      pCur.totalTokens += row.totalTokens ?? 0;
      byProviderMap.set(row.providerId, pCur);

      const mKey = `${row.providerId}::${row.modelId}`;
      const mCur = byModelMap.get(mKey) ?? {
        providerId: row.providerId,
        providerName: row.providerName,
        modelId: row.modelId,
        requests: 0,
        successCount: 0,
        errorCount: 0,
        latencySum: 0,
        promptTokens: 0,
        completionTokens: 0,
        totalTokens: 0,
        lastUsedAt: null,
      };
      mCur.requests += 1;
      if (row.ok) mCur.successCount += 1;
      else mCur.errorCount += 1;
      mCur.latencySum += row.latencyMs ?? 0;
      mCur.promptTokens += row.promptTokens ?? 0;
      mCur.completionTokens += row.completionTokens ?? 0;
      mCur.totalTokens += row.totalTokens ?? 0;
      const ts = row.createdAt ? new Date(row.createdAt).toISOString() : null;
      if (ts && (!mCur.lastUsedAt || ts > mCur.lastUsedAt)) {
        mCur.lastUsedAt = ts;
      }
      byModelMap.set(mKey, mCur);

      const dCur = dailyMap.get(row.dateKey) ?? {
        date: row.dateKey,
        requests: 0,
        successCount: 0,
        errorCount: 0,
        totalTokens: 0,
        promptTokens: 0,
        completionTokens: 0,
      };
      dCur.requests += 1;
      if (row.ok) dCur.successCount += 1;
      else dCur.errorCount += 1;
      dCur.totalTokens += row.totalTokens ?? 0;
      dCur.promptTokens += row.promptTokens ?? 0;
      dCur.completionTokens += row.completionTokens ?? 0;
      dailyMap.set(row.dateKey, dCur);
    }

    return {
      summary: {
        usageDate: today,
        totalRequests,
        successCount,
        errorCount,
        successRate:
          totalRequests > 0
            ? Math.round((successCount / totalRequests) * 1000) / 10
            : 0,
        errorRate:
          totalRequests > 0
            ? Math.round((errorCount / totalRequests) * 1000) / 10
            : 0,
        avgLatencyMs:
          totalRequests > 0 ? Math.round(latencySum / totalRequests) : 0,
        promptTokens,
        completionTokens,
        totalTokens,
        todayRequests,
        todayTokens,
        lastUsedAt: logs[0]?.createdAt
          ? new Date(logs[0].createdAt).toISOString()
          : null,
      },
      byProvider: Array.from(byProviderMap.values()).map((p) => ({
        ...p,
        avgLatencyMs:
          p.requests > 0 ? Math.round(p.latencySum / p.requests) : 0,
      })),
      byModel: Array.from(byModelMap.values())
        .map((m) => ({
          ...m,
          avgLatencyMs:
            m.requests > 0 ? Math.round(m.latencySum / m.requests) : 0,
        }))
        .sort(
          (a, b) => b.requests - a.requests || b.totalTokens - a.totalTokens,
        ),
      dailyStats: Array.from(dailyMap.values())
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-30),
      recentLogs: logs.slice(0, 60).map((l) => ({
        id: l.id,
        dateKey: l.dateKey,
        taskKey: l.taskKey,
        providerId: l.providerId,
        providerCode: l.providerCode,
        providerName: l.providerName,
        modelId: l.modelId,
        credentialLabel: l.credentialLabel,
        ok: l.ok,
        errorCategory: l.errorCategory,
        httpStatus: l.httpStatus,
        latencyMs: l.latencyMs,
        promptTokens: l.promptTokens,
        completionTokens: l.completionTokens,
        totalTokens: l.totalTokens,
        tokenUsageAvailable: l.tokenUsageAvailable,
        errorMessage: l.errorMessage,
        isTest: l.isTest,
        createdAt: l.createdAt ? new Date(l.createdAt).toISOString() : null,
      })),
      errorLogs: logs
        .filter((l) => !l.ok)
        .slice(0, 40)
        .map((l) => ({
          id: l.id,
          taskKey: l.taskKey,
          providerName: l.providerName,
          modelId: l.modelId,
          credentialLabel: l.credentialLabel,
          errorCategory: l.errorCategory,
          httpStatus: l.httpStatus,
          latencyMs: l.latencyMs,
          errorMessage: l.errorMessage,
          createdAt: l.createdAt ? new Date(l.createdAt).toISOString() : null,
        })),
    };
  }
}
