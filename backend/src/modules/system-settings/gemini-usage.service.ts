import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import {
  COOLDOWN_MS_BY_REASON,
  DEFAULT_GEMINI_MODEL,
  DEPRECATED_GEMINI_MODELS,
  GEMINI_MODEL_PATTERN,
  type GeminiKeyFailureReason,
  type GeminiTokenUsage,
  getUsageDateKey,
  type KeyHealthEntry,
  type KeyUsageEntry,
  type PublicAiUsageSummary,
  type StoredAiUsageSummary,
  type StoredDailyUsageEntry,
  type StoredGeminiKey,
  type StoredModelUsageEntry,
} from './gemini-settings';
import { SystemSetting } from './schemas/system-setting.schema';
@Injectable()
export class GeminiUsageService {
  readonly usageStats = new Map<string, KeyUsageEntry>();
  readonly runtimeHealth = new Map<string, KeyHealthEntry>();
  readonly usageState: {
    aggregateUsage: StoredAiUsageSummary | null;
    lastActiveModel: string | null;
  } = { aggregateUsage: null, lastActiveModel: null };
  constructor(
    @InjectModel(SystemSetting.name)
    private readonly settings: Model<SystemSetting>,
    private readonly config: ConfigService,
  ) {}
  getDefaultModel(): string {
    const configured =
      this.config.get<string>('integrations.geminiModel')?.trim() ?? '';
    return GEMINI_MODEL_PATTERN.test(configured)
      ? this.coerceActiveModel(configured)
      : DEFAULT_GEMINI_MODEL;
  }
  coerceActiveModel(candidate: string): string {
    if (DEPRECATED_GEMINI_MODELS.has(candidate.toLowerCase())) {
      return DEFAULT_GEMINI_MODEL;
    }
    return candidate;
  }
  isInCooldown(keyId: string): boolean {
    const entry = this.runtimeHealth.get(keyId);
    if (!entry?.cooldownUntil) return false;
    return Date.now() < entry.cooldownUntil;
  }

  createEmptyUsageSummary(today = getUsageDateKey()): StoredAiUsageSummary {
    return {
      usageDate: today,
      todayRequests: 0,
      todayPromptTokens: 0,
      todayCandidatesTokens: 0,
      todayTokens: 0,
      totalRequests: 0,
      totalPromptTokens: 0,
      totalCandidatesTokens: 0,
      totalTokens: 0,
      lastUsedAt: null,
      modelStats: [],
      dailyStats: [],
    };
  }

  private toNonNegativeInt(raw: unknown): number {
    return typeof raw === 'number' && Number.isFinite(raw)
      ? Math.max(0, Math.round(raw))
      : 0;
  }

  readUsageSummary(
    rawSummary: unknown,
    apiKeys: StoredGeminiKey[],
    fallbackModel: string,
  ): StoredAiUsageSummary {
    const today = getUsageDateKey();
    const record =
      rawSummary && typeof rawSummary === 'object' && !Array.isArray(rawSummary)
        ? (rawSummary as Record<string, unknown>)
        : null;

    let fromDb: StoredAiUsageSummary;
    if (record) {
      const storedDate =
        typeof record.usageDate === 'string' && record.usageDate.trim()
          ? record.usageDate.trim()
          : today;
      const sameDay = storedDate === today;
      const modelStats: StoredModelUsageEntry[] = Array.isArray(
        record.modelStats,
      )
        ? record.modelStats
            .filter(
              (item): item is Record<string, unknown> =>
                Boolean(item) &&
                typeof item === 'object' &&
                typeof (item as Record<string, unknown>).model === 'string' &&
                Boolean((item as Record<string, unknown>).model),
            )
            .map((item) => {
              const entryDate =
                typeof item.usageDate === 'string' && item.usageDate.trim()
                  ? item.usageDate.trim()
                  : storedDate;
              const entrySameDay = entryDate === today;
              return {
                model: String(item.model).trim(),
                usageDate: today,
                todayRequests: entrySameDay
                  ? this.toNonNegativeInt(item.todayRequests)
                  : 0,
                todayPromptTokens: entrySameDay
                  ? this.toNonNegativeInt(item.todayPromptTokens)
                  : 0,
                todayCandidatesTokens: entrySameDay
                  ? this.toNonNegativeInt(item.todayCandidatesTokens)
                  : 0,
                todayTokens: entrySameDay
                  ? this.toNonNegativeInt(item.todayTokens)
                  : 0,
                totalRequests: this.toNonNegativeInt(item.totalRequests),
                totalPromptTokens: this.toNonNegativeInt(
                  item.totalPromptTokens,
                ),
                totalCandidatesTokens: this.toNonNegativeInt(
                  item.totalCandidatesTokens,
                ),
                totalTokens: this.toNonNegativeInt(item.totalTokens),
                lastUsedAt:
                  typeof item.lastUsedAt === 'string' && item.lastUsedAt.trim()
                    ? item.lastUsedAt
                    : null,
              };
            })
        : [];

      const dailyStats: StoredDailyUsageEntry[] = Array.isArray(
        record.dailyStats,
      )
        ? record.dailyStats
            .filter(
              (item): item is Record<string, unknown> =>
                Boolean(item) &&
                typeof item === 'object' &&
                typeof (item as Record<string, unknown>).date === 'string' &&
                Boolean((item as Record<string, unknown>).date),
            )
            .map((item) => ({
              date: String(item.date).trim(),
              requests: this.toNonNegativeInt(item.requests),
              promptTokens: this.toNonNegativeInt(item.promptTokens),
              candidatesTokens: this.toNonNegativeInt(item.candidatesTokens),
              totalTokens: this.toNonNegativeInt(item.totalTokens),
            }))
            .sort((a, b) => a.date.localeCompare(b.date))
            .slice(-30)
        : [];

      fromDb = {
        usageDate: today,
        todayRequests: sameDay
          ? this.toNonNegativeInt(record.todayRequests)
          : 0,
        todayPromptTokens: sameDay
          ? this.toNonNegativeInt(record.todayPromptTokens)
          : 0,
        todayCandidatesTokens: sameDay
          ? this.toNonNegativeInt(record.todayCandidatesTokens)
          : 0,
        todayTokens: sameDay ? this.toNonNegativeInt(record.todayTokens) : 0,
        totalRequests: this.toNonNegativeInt(record.totalRequests),
        totalPromptTokens: this.toNonNegativeInt(record.totalPromptTokens),
        totalCandidatesTokens: this.toNonNegativeInt(
          record.totalCandidatesTokens,
        ),
        totalTokens: this.toNonNegativeInt(record.totalTokens),
        lastUsedAt:
          typeof record.lastUsedAt === 'string' && record.lastUsedAt.trim()
            ? record.lastUsedAt
            : null,
        modelStats,
        dailyStats,
      };
    } else {
      // Seed initial aggregate summary from existing key counters when migrating legacy records.
      const totalRequests = apiKeys.reduce(
        (sum, item) => sum + (item.totalRequests ?? 0),
        0,
      );
      const totalTokens = apiKeys.reduce(
        (sum, item) => sum + (item.totalTokens ?? 0),
        0,
      );
      const todayRequests = apiKeys.reduce(
        (sum, item) => sum + (item.todayRequests ?? 0),
        0,
      );
      const todayTokens = apiKeys.reduce(
        (sum, item) => sum + (item.todayTokens ?? 0),
        0,
      );
      fromDb = this.createEmptyUsageSummary(today);
      if (totalRequests > 0 || totalTokens > 0) {
        const seededModel = this.coerceActiveModel(fallbackModel);
        fromDb.todayRequests = todayRequests;
        fromDb.todayTokens = todayTokens;
        fromDb.totalRequests = totalRequests;
        fromDb.totalTokens = totalTokens;
        fromDb.modelStats = [
          {
            model: seededModel,
            usageDate: today,
            todayRequests,
            todayPromptTokens: 0,
            todayCandidatesTokens: 0,
            todayTokens,
            totalRequests,
            totalPromptTokens: 0,
            totalCandidatesTokens: 0,
            totalTokens,
            lastUsedAt: null,
          },
        ];
        if (todayRequests > 0 || todayTokens > 0) {
          fromDb.dailyStats = [
            {
              date: today,
              requests: todayRequests,
              promptTokens: 0,
              candidatesTokens: 0,
              totalTokens: todayTokens,
            },
          ];
        }
      }
    }

    this.usageState.lastActiveModel = fallbackModel;
    const mem = this.usageState.aggregateUsage;
    const useDb =
      !mem ||
      fromDb.totalTokens > mem.totalTokens ||
      fromDb.totalRequests > mem.totalRequests;
    const resolved = useDb ? fromDb : this.rollAggregateSummaryDate(mem, today);
    this.usageState.aggregateUsage = resolved;
    return resolved;
  }

  private rollAggregateSummaryDate(
    summary: StoredAiUsageSummary,
    today = getUsageDateKey(),
  ): StoredAiUsageSummary {
    if (summary.usageDate === today) {
      return summary;
    }
    return {
      ...summary,
      usageDate: today,
      todayRequests: 0,
      todayPromptTokens: 0,
      todayCandidatesTokens: 0,
      todayTokens: 0,
      modelStats: summary.modelStats.map((entry) =>
        entry.usageDate === today
          ? entry
          : {
              ...entry,
              usageDate: today,
              todayRequests: 0,
              todayPromptTokens: 0,
              todayCandidatesTokens: 0,
              todayTokens: 0,
            },
      ),
    };
  }

  toPublicUsageSummary(summary: StoredAiUsageSummary): PublicAiUsageSummary {
    const rolled = this.rollAggregateSummaryDate(summary);
    return {
      usageDate: rolled.usageDate,
      todayRequests: rolled.todayRequests,
      todayPromptTokens: rolled.todayPromptTokens,
      todayCandidatesTokens: rolled.todayCandidatesTokens,
      todayTokens: rolled.todayTokens,
      totalRequests: rolled.totalRequests,
      totalPromptTokens: rolled.totalPromptTokens,
      totalCandidatesTokens: rolled.totalCandidatesTokens,
      totalTokens: rolled.totalTokens,
      lastUsedAt: rolled.lastUsedAt,
      modelStats: [...rolled.modelStats]
        .sort(
          (a, b) =>
            b.totalTokens - a.totalTokens ||
            b.totalRequests - a.totalRequests ||
            a.model.localeCompare(b.model),
        )
        .map((entry) => ({
          model: entry.model,
          todayRequests: entry.todayRequests,
          todayPromptTokens: entry.todayPromptTokens,
          todayCandidatesTokens: entry.todayCandidatesTokens,
          todayTokens: entry.todayTokens,
          totalRequests: entry.totalRequests,
          totalPromptTokens: entry.totalPromptTokens,
          totalCandidatesTokens: entry.totalCandidatesTokens,
          totalTokens: entry.totalTokens,
          lastUsedAt: entry.lastUsedAt,
        })),
      dailyStats: [...rolled.dailyStats].sort((a, b) =>
        a.date.localeCompare(b.date),
      ),
    };
  }

  recordSuccess(
    keyId: string,
    usage?: Partial<GeminiTokenUsage>,
    model?: string,
  ): void {
    const today = getUsageDateKey();
    const nowIso = new Date().toISOString();
    const promptTokens = Math.max(
      0,
      Math.round(Number(usage?.promptTokens) || 0),
    );
    const candidatesTokens = Math.max(
      0,
      Math.round(Number(usage?.candidatesTokens) || 0),
    );
    const rawTotal = Math.max(0, Math.round(Number(usage?.totalTokens) || 0));
    const tokensAdded =
      rawTotal > 0 ? rawTotal : promptTokens + candidatesTokens;
    const resolvedModel =
      (typeof model === 'string' && model.trim() ? model.trim() : null) ??
      this.usageState.lastActiveModel ??
      this.getDefaultModel();

    const baseSummary = this.rollAggregateSummaryDate(
      this.usageState.aggregateUsage ?? this.createEmptyUsageSummary(today),
      today,
    );
    const existingModelIdx = baseSummary.modelStats.findIndex(
      (entry) => entry.model === resolvedModel,
    );
    const nextModelStats = [...baseSummary.modelStats];
    if (existingModelIdx >= 0) {
      const prevModel = nextModelStats[existingModelIdx];
      nextModelStats[existingModelIdx] = {
        ...prevModel,
        usageDate: today,
        todayRequests: prevModel.todayRequests + 1,
        todayPromptTokens: prevModel.todayPromptTokens + promptTokens,
        todayCandidatesTokens:
          prevModel.todayCandidatesTokens + candidatesTokens,
        todayTokens: prevModel.todayTokens + tokensAdded,
        totalRequests: prevModel.totalRequests + 1,
        totalPromptTokens: prevModel.totalPromptTokens + promptTokens,
        totalCandidatesTokens:
          prevModel.totalCandidatesTokens + candidatesTokens,
        totalTokens: prevModel.totalTokens + tokensAdded,
        lastUsedAt: nowIso,
      };
    } else {
      nextModelStats.push({
        model: resolvedModel,
        usageDate: today,
        todayRequests: 1,
        todayPromptTokens: promptTokens,
        todayCandidatesTokens: candidatesTokens,
        todayTokens: tokensAdded,
        totalRequests: 1,
        totalPromptTokens: promptTokens,
        totalCandidatesTokens: candidatesTokens,
        totalTokens: tokensAdded,
        lastUsedAt: nowIso,
      });
    }

    const nextDailyStats = [...baseSummary.dailyStats];
    const existingDayIdx = nextDailyStats.findIndex(
      (entry) => entry.date === today,
    );
    if (existingDayIdx >= 0) {
      const prevDay = nextDailyStats[existingDayIdx];
      nextDailyStats[existingDayIdx] = {
        ...prevDay,
        requests: prevDay.requests + 1,
        promptTokens: prevDay.promptTokens + promptTokens,
        candidatesTokens: prevDay.candidatesTokens + candidatesTokens,
        totalTokens: prevDay.totalTokens + tokensAdded,
      };
    } else {
      nextDailyStats.push({
        date: today,
        requests: 1,
        promptTokens,
        candidatesTokens,
        totalTokens: tokensAdded,
      });
    }

    const nextSummary: StoredAiUsageSummary = {
      usageDate: today,
      todayRequests: baseSummary.todayRequests + 1,
      todayPromptTokens: baseSummary.todayPromptTokens + promptTokens,
      todayCandidatesTokens:
        baseSummary.todayCandidatesTokens + candidatesTokens,
      todayTokens: baseSummary.todayTokens + tokensAdded,
      totalRequests: baseSummary.totalRequests + 1,
      totalPromptTokens: baseSummary.totalPromptTokens + promptTokens,
      totalCandidatesTokens:
        baseSummary.totalCandidatesTokens + candidatesTokens,
      totalTokens: baseSummary.totalTokens + tokensAdded,
      lastUsedAt: nowIso,
      modelStats: nextModelStats,
      dailyStats: nextDailyStats
        .sort((a, b) => a.date.localeCompare(b.date))
        .slice(-30),
    };
    this.usageState.aggregateUsage = nextSummary;

    const isPersistedDbKey =
      Boolean(keyId) && keyId !== 'env-fallback' && keyId !== '__unsaved__';

    if (isPersistedDbKey) {
      this.runtimeHealth.set(keyId, {
        status: 'OK',
        lastError: null,
        lastUsedAt: nowIso,
        cooldownUntil: null,
      });

      const prev = this.usageStats.get(keyId);
      const sameDay = prev?.usageDate === today;
      const nextUsage: KeyUsageEntry = {
        usageDate: today,
        todayRequests: (sameDay ? prev.todayRequests : 0) + 1,
        todayTokens: (sameDay ? prev.todayTokens : 0) + tokensAdded,
        totalRequests: (prev?.totalRequests ?? 0) + 1,
        totalTokens: (prev?.totalTokens ?? 0) + tokensAdded,
      };
      this.usageStats.set(keyId, nextUsage);

      if (
        typeof (this.settings as { updateOne?: unknown }).updateOne ===
        'function'
      ) {
        const updateOp = this.settings.updateOne(
          { section: 'ai-assistant', 'value.apiKeys.id': keyId },
          {
            $set: {
              'value.apiKeys.$.usageDate': nextUsage.usageDate,
              'value.apiKeys.$.todayRequests': nextUsage.todayRequests,
              'value.apiKeys.$.todayTokens': nextUsage.todayTokens,
              'value.apiKeys.$.totalRequests': nextUsage.totalRequests,
              'value.apiKeys.$.totalTokens': nextUsage.totalTokens,
              'value.usageSummary': nextSummary,
            },
          },
        );
        if (typeof updateOp?.exec === 'function') {
          void updateOp.exec().catch(() => undefined);
        }
      }
      return;
    }

    if (
      typeof (this.settings as { updateOne?: unknown }).updateOne === 'function'
    ) {
      const updateOp = this.settings.updateOne(
        { section: 'ai-assistant' },
        {
          $set: {
            'value.usageSummary': nextSummary,
          },
        },
      );
      if (typeof updateOp?.exec === 'function') {
        void updateOp.exec().catch(() => undefined);
      }
    }
  }

  recordFailure(
    keyId: string,
    reason: GeminiKeyFailureReason,
    errorMessage?: string,
  ): void {
    const cooldownMs = COOLDOWN_MS_BY_REASON[reason];
    this.runtimeHealth.set(keyId, {
      status: reason,
      lastError: errorMessage?.trim() || null,
      lastUsedAt: new Date().toISOString(),
      cooldownUntil: Date.now() + cooldownMs,
    });
  }
}
