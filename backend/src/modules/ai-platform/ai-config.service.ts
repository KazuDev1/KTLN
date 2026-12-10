import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { Model } from 'mongoose';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { SystemSetting } from '@modules/system-settings/schemas/system-setting.schema';
import {
  AI_PROVIDER_PRESETS,
  DEFAULT_RATE_LIMIT_CONFIG,
  getAiUsageDateKey,
  sanitizeAiSecretText,
  type AiAdapterType,
  type AiAuthType,
  type AiBillingMode,
  type AiCredentialRotationStrategy,
  type AiCredentialRuntime,
  type AiFallbackTarget,
  type AiModelCapabilities,
  type AiModelType,
  type AiProviderConfigMetadata,
  type AiProviderRuntime,
  type AiRateLimitConfig,
  type AiTaskKey,
} from './ai-platform.types';
import { buildCloudflareBaseUrl } from './adapters/cloudflare-provider.adapter';
import { ProviderRegistryService } from './adapters/provider-registry.service';
import { AiConfigMigrationService } from './ai-config-migration.service';
import { AiGatewayService } from './ai-gateway.service';
import { CredentialManagerService } from './credential-manager.service';
import { AiCredentialEntity } from './schemas/ai-credential.schema';
import { AiModelEntity } from './schemas/ai-model.schema';
import { AiProviderEntity } from './schemas/ai-provider.schema';
import { AiRoutingRuleEntity } from './schemas/ai-routing-rule.schema';
import { AiUsageLogEntity } from './schemas/ai-usage-log.schema';

@Injectable()
export class AiConfigService {
  constructor(
    @InjectModel(AiProviderEntity.name)
    private readonly providers: Model<AiProviderEntity>,
    @InjectModel(AiCredentialEntity.name)
    private readonly credentials: Model<AiCredentialEntity>,
    @InjectModel(AiModelEntity.name)
    private readonly models: Model<AiModelEntity>,
    @InjectModel(AiRoutingRuleEntity.name)
    private readonly routingRules: Model<AiRoutingRuleEntity>,
    @InjectModel(AiUsageLogEntity.name)
    private readonly usageLogs: Model<AiUsageLogEntity>,
    @InjectModel(SystemSetting.name)
    private readonly systemSettings: Model<SystemSetting>,
    @InjectModel(AuditLog.name)
    private readonly auditLogs: Model<AuditLog>,
    private readonly registry: ProviderRegistryService,
    private readonly credentialManager: CredentialManagerService,
    private readonly migration: AiConfigMigrationService,
    private readonly gateway: AiGatewayService,
  ) {}

  private toPublicCredential(doc: AiCredentialEntity) {
    const today = getAiUsageDateKey();
    const sameDay = doc.todayDate === today;
    const cooldownMs = doc.cooldownUntil ? Date.parse(doc.cooldownUntil) : NaN;
    const inCooldown = Number.isFinite(cooldownMs) && cooldownMs > Date.now();
    return {
      id: doc.id,
      providerId: doc.providerId,
      label: doc.label,
      maskedSecret: doc.maskedSecret,
      secretFingerprint: doc.secretFingerprint,
      accountId: doc.accountId ?? null,
      priority: doc.priority,
      enabled: doc.enabled,
      requestCount: doc.requestCount ?? 0,
      successCount: doc.successCount ?? 0,
      failedCount: doc.failedCount ?? 0,
      todayRequests: sameDay ? doc.todayRequests ?? 0 : 0,
      todayTokens: sameDay ? doc.todayTokens ?? 0 : 0,
      totalTokens: doc.totalTokens ?? 0,
      promptTokens: doc.promptTokens ?? 0,
      completionTokens: doc.completionTokens ?? 0,
      lastUsedAt: doc.lastUsedAt ?? null,
      lastError: doc.lastError ?? null,
      runtimeStatus: inCooldown ? doc.lastStatus : doc.lastStatus === 'OK' ? 'OK' : 'IDLE',
      cooldownUntil: inCooldown ? doc.cooldownUntil : null,
      createdAt: doc.createdAt ?? null,
    };
  }

  async getFullDashboard() {
    await this.migration.ensureMigrated();
    const [providerDocs, credentialDocs, modelDocs, routingDocs, usage] =
      await Promise.all([
        this.providers.find({}).sort({ priority: 1, createdAt: 1 }).lean().exec(),
        this.credentials
          .find({})
          .sort({ providerId: 1, priority: 1, createdAt: 1 })
          .lean()
          .exec(),
        this.models
          .find({})
          .sort({ providerId: 1, priority: 1, modelId: 1 })
          .lean()
          .exec(),
        this.routingRules.find({}).lean().exec(),
        this.getUsageAnalytics(),
      ]);

    const credCounts = new Map<string, { total: number; enabled: number }>();
    for (const c of credentialDocs) {
      const cur = credCounts.get(c.providerId) ?? { total: 0, enabled: 0 };
      cur.total += 1;
      if (c.enabled) cur.enabled += 1;
      credCounts.set(c.providerId, cur);
    }

    const providers = providerDocs.map((p) => {
      const adapter = this.registry.getAdapter(p.adapterType);
      const runtime = this.gateway.toProviderRuntime(p);
      const counts = credCounts.get(p.id) ?? { total: 0, enabled: 0 };
      return {
        ...p,
        effectiveBaseUrl: adapter.resolveEffectiveBaseUrl(runtime),
        capabilities: adapter.capabilities,
        credentialCount: counts.total,
        enabledCredentialCount: counts.enabled,
      };
    });

    return {
      providers,
      credentials: credentialDocs.map((c) => this.toPublicCredential(c)),
      models: modelDocs,
      routingRules: routingDocs,
      presets: AI_PROVIDER_PRESETS,
      usage,
      envFallbackConfigured: Boolean(
        this.credentialManager.getEnvFallbackGeminiKey(),
      ),
    };
  }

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
        .sort((a, b) => b.requests - a.requests || b.totalTokens - a.totalTokens),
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

  private normalizeProviderInput(
    input: {
      code?: string;
      name: string;
      adapterType: AiAdapterType;
      baseUrl?: string;
      authType: AiAuthType;
      customHeaders?: Record<string, string>;
      defaultModelId: string;
      priority?: number;
      timeoutMs?: number;
      maxRetries?: number;
      rateLimitConfig?: Partial<AiRateLimitConfig>;
      billingMode?: AiBillingMode;
      allowPaidFallback?: boolean;
      enabled?: boolean;
      providerConfig?: AiProviderConfigMetadata;
    },
    fallbackCode?: string,
  ) {
    const adapter = this.registry.getAdapter(input.adapterType);
    const name = String(input.name ?? '').trim().slice(0, 80);
    if (!name) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Tên nhà cung cấp AI không được để trống.',
      });
    }
    const rawCode = (input.code ?? fallbackCode ?? name)
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9_-]+/g, '-');
    if (!rawCode) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Mã nhà cung cấp AI (Provider Code) không hợp lệ.',
      });
    }

    const accountId = input.providerConfig?.accountId?.trim();
    let baseUrl = (input.baseUrl ?? '').trim();
    if (input.adapterType === 'cloudflare') {
      baseUrl = accountId
        ? buildCloudflareBaseUrl(accountId)
        : baseUrl || 'https://api.cloudflare.com/client/v4/accounts/{account_id}/ai/v1';
    } else if (!baseUrl) {
      const preset = AI_PROVIDER_PRESETS.find(
        (p) => p.adapterType === input.adapterType || p.code === rawCode,
      );
      baseUrl = preset?.defaultBaseUrl ?? '';
    }
    if (!baseUrl) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Base URL không được để trống.',
      });
    }

    const defaultModelId = String(input.defaultModelId ?? '').trim();
    if (!defaultModelId) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Default Model ID không được để trống.',
      });
    }

    const timeoutMs = Math.min(
      60_000,
      Math.max(2_000, Math.round(Number(input.timeoutMs ?? 12_000))),
    );
    const maxRetries = Math.min(
      5,
      Math.max(0, Math.round(Number(input.maxRetries ?? 1))),
    );
    const priority = Math.max(1, Math.round(Number(input.priority ?? 10)));

    const cleanHeaders: Record<string, string> = {};
    for (const [k, v] of Object.entries(input.customHeaders ?? {})) {
      if (k.trim() && typeof v === 'string' && v.trim()) {
        cleanHeaders[k.trim()] = v.trim();
      }
    }

    const normalized = {
      code: rawCode,
      name,
      adapterType: input.adapterType,
      baseUrl: baseUrl.replace(/\/+$/, ''),
      authType: input.authType,
      customHeaders: cleanHeaders,
      defaultModelId,
      priority,
      timeoutMs,
      maxRetries,
      rateLimitConfig: {
        ...DEFAULT_RATE_LIMIT_CONFIG,
        ...(input.rateLimitConfig ?? {}),
      },
      billingMode: input.billingMode ?? 'free',
      allowPaidFallback: Boolean(input.allowPaidFallback),
      enabled: input.enabled !== false,
      providerConfig: {
        ...(input.providerConfig ?? {}),
        ...(accountId ? { accountId } : {}),
      },
    };

    // Only enforce full adapter URL check at config time when not using dynamic {account_id} template
    if (
      normalized.adapterType !== 'cloudflare' ||
      Boolean(normalized.providerConfig.accountId)
    ) {
      adapter.validateConfig({ id: rawCode, ...normalized });
    }
    return normalized;
  }

  async createProvider(
    input: Parameters<AiConfigService['normalizeProviderInput']>[0] & {
      initialCredential?: { label?: string; secret?: string; accountId?: string };
    },
    staffId: string,
  ) {
    await this.migration.ensureMigrated();
    const norm = this.normalizeProviderInput(input);
    const existing = await this.providers
      .findOne({ $or: [{ id: norm.code }, { code: norm.code }] })
      .lean()
      .exec();
    const id = existing ? `${norm.code}-${randomUUID().slice(0, 6)}` : norm.code;
    const code = existing ? id : norm.code;

    const created = await this.providers.create({
      id,
      ...norm,
      code,
    });

    // Seed preset or default model into ai_models
    const preset = AI_PROVIDER_PRESETS.find(
      (p) => p.code === norm.providerConfig.presetCode || p.code === norm.code,
    );
    const seedModels = preset?.defaultModels ?? [];
    for (let i = 0; i < seedModels.length; i += 1) {
      const m = seedModels[i];
      await this.models.updateOne(
        { providerId: created.id, modelId: m.modelId },
        {
          $setOnInsert: {
            id: randomUUID(),
            providerId: created.id,
            modelId: m.modelId,
            name: m.name,
            modelType: m.modelType,
            contextWindow: m.contextWindow,
            maxOutputTokens: m.maxOutputTokens,
            defaultTemperature: 0.3,
            capabilities: m.capabilities,
            enabled: true,
            isDefault: m.modelId === norm.defaultModelId,
            priority: i + 1,
            source: 'preset',
            billingTier: m.billingTier,
          },
        },
        { upsert: true },
      ).exec();
    }

    if (!seedModels.some((m) => m.modelId === norm.defaultModelId)) {
      await this.models.updateOne(
        { providerId: created.id, modelId: norm.defaultModelId },
        {
          $setOnInsert: {
            id: randomUUID(),
            providerId: created.id,
            modelId: norm.defaultModelId,
            name: norm.defaultModelId,
            modelType: 'chat',
            contextWindow: 128_000,
            maxOutputTokens: 4_096,
            defaultTemperature: 0.3,
            capabilities: {
              streaming: true,
              vision: norm.adapterType === 'gemini',
              toolCalling: true,
              structuredOutput: true,
            },
            enabled: true,
            isDefault: true,
            priority: 1,
            source: 'manual',
            billingTier: norm.billingMode === 'paid' ? 'paid' : 'free',
          },
        },
        { upsert: true },
      ).exec();
    }

    if (input.initialCredential?.secret?.trim()) {
      await this.createCredential(
        {
          providerId: created.id,
          label:
            input.initialCredential.label?.trim() || `${norm.name} Key 1`,
          secret: input.initialCredential.secret.trim(),
          accountId:
            input.initialCredential.accountId?.trim() ||
            norm.providerConfig.accountId,
          priority: 1,
          enabled: true,
        },
        staffId,
      );
    }

    await this.auditLogs.create({
      action: 'AI_PROVIDER_CREATED',
      actorUserId: staffId,
      result: 'SUCCESS',
      targetId: created.id,
      targetType: 'AI_PROVIDER',
      metadata: { code: created.code, adapterType: created.adapterType },
    });

    return created.toJSON();
  }

  async updateProvider(
    id: string,
    input: Partial<Parameters<AiConfigService['normalizeProviderInput']>[0]>,
    staffId: string,
  ) {
    await this.migration.ensureMigrated();
    const existing = await this.providers.findOne({ id }).exec();
    if (!existing) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Không tìm thấy AI Provider.',
      });
    }
    const merged = this.normalizeProviderInput(
      {
        code: existing.code,
        name: input.name ?? existing.name,
        adapterType: input.adapterType ?? existing.adapterType,
        baseUrl: input.baseUrl ?? existing.baseUrl,
        authType: input.authType ?? existing.authType,
        customHeaders: input.customHeaders ?? existing.customHeaders,
        defaultModelId: input.defaultModelId ?? existing.defaultModelId,
        priority: input.priority ?? existing.priority,
        timeoutMs: input.timeoutMs ?? existing.timeoutMs,
        maxRetries: input.maxRetries ?? existing.maxRetries,
        rateLimitConfig: input.rateLimitConfig ?? existing.rateLimitConfig,
        billingMode: input.billingMode ?? existing.billingMode,
        allowPaidFallback:
          input.allowPaidFallback ?? existing.allowPaidFallback,
        enabled: input.enabled ?? existing.enabled,
        providerConfig: input.providerConfig ?? existing.providerConfig,
      },
      existing.code,
    );

    const updated = await this.providers
      .findOneAndUpdate(
        { id },
        { $set: merged },
        { returnDocument: 'after' },
      )
      .exec();

    if (merged.defaultModelId) {
      await this.models.updateMany(
        { providerId: id },
        { $set: { isDefault: false } },
      ).exec();
      await this.models.updateOne(
        { providerId: id, modelId: merged.defaultModelId },
        {
          $set: { isDefault: true },
          $setOnInsert: {
            id: randomUUID(),
            providerId: id,
            modelId: merged.defaultModelId,
            name: merged.defaultModelId,
            modelType: 'chat',
            contextWindow: 128_000,
            maxOutputTokens: 4_096,
            defaultTemperature: 0.3,
            capabilities: {
              streaming: true,
              vision: merged.adapterType === 'gemini',
              toolCalling: true,
              structuredOutput: true,
            },
            enabled: true,
            priority: 1,
            source: 'manual',
            billingTier: merged.billingMode === 'paid' ? 'paid' : 'free',
          },
        },
        { upsert: true },
      ).exec();
    }

    await this.auditLogs.create({
      action: 'AI_PROVIDER_UPDATED',
      actorUserId: staffId,
      result: 'SUCCESS',
      targetId: id,
      targetType: 'AI_PROVIDER',
      metadata: {
        enabled: merged.enabled,
        defaultModelId: merged.defaultModelId,
      },
    });

    await this.syncLegacySnapshotBestEffort(staffId);
    return updated?.toJSON();
  }

  async deleteProvider(id: string, staffId: string) {
    await this.migration.ensureMigrated();
    const target = await this.providers.findOne({ id }).lean().exec();
    if (!target) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Không tìm thấy AI Provider.',
      });
    }
    const remainingCount = await this.providers
      .countDocuments({ id: { $ne: id } })
      .exec();
    if (remainingCount === 0) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Hệ thống phải giữ lại ít nhất một AI Provider.',
      });
    }

    await Promise.all([
      this.providers.deleteOne({ id }).exec(),
      this.credentials.deleteMany({ providerId: id }).exec(),
      this.models.deleteMany({ providerId: id }).exec(),
    ]);

    const nextPrimary = await this.providers
      .findOne({ id: { $ne: id } })
      .sort({ enabled: -1, priority: 1 })
      .lean()
      .exec();

    if (nextPrimary) {
      const rules = await this.routingRules.find({}).exec();
      for (const rule of rules) {
        const nextFallbacks = (rule.fallbackTargets ?? []).filter(
          (f) => f.providerId !== id,
        );
        const primaryReplaced = rule.primaryProviderId === id;
        await this.routingRules.updateOne(
          { id: rule.id },
          {
            $set: {
              primaryProviderId: primaryReplaced
                ? nextPrimary.id
                : rule.primaryProviderId,
              primaryModelId: primaryReplaced
                ? nextPrimary.defaultModelId
                : rule.primaryModelId,
              fallbackTargets: nextFallbacks,
              updatedBy: staffId,
            },
          },
        ).exec();
      }
    }

    await this.auditLogs.create({
      action: 'AI_PROVIDER_DELETED',
      actorUserId: staffId,
      result: 'SUCCESS',
      targetId: id,
      targetType: 'AI_PROVIDER',
      metadata: { code: target.code },
    });

    return { deletedId: id };
  }

  async createCredential(
    input: {
      providerId: string;
      label?: string;
      secret: string;
      accountId?: string;
      priority?: number;
      enabled?: boolean;
    },
    staffId: string,
  ) {
    await this.migration.ensureMigrated();
    const providerDoc = await this.providers
      .findOne({ id: input.providerId })
      .lean()
      .exec();
    if (!providerDoc) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Không tìm thấy nhà cung cấp AI tương ứng.',
      });
    }
    const provider = this.gateway.toProviderRuntime(providerDoc);
    const trimmedSecret = String(input.secret ?? '').trim();
    const accountId =
      input.accountId?.trim() || provider.providerConfig?.accountId?.trim();

    if (provider.authType !== 'none') {
      if (trimmedSecret.length < 4 || /\s/.test(trimmedSecret)) {
        throw new AppException(ErrorCode.VALIDATION_ERROR, {
          message: 'API Key / Token không hợp lệ (tối thiểu 4 ký tự và không chứa khoảng trắng).',
        });
      }
    }

    if (provider.adapterType === 'cloudflare' && !accountId) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Credential Cloudflare Workers AI bắt buộc phải có Account ID.',
      });
    }

    const encrypted =
      provider.authType === 'none'
        ? {
            encryptedSecret: '',
            secretFingerprint: null,
            maskedSecret: 'No Auth',
          }
        : this.credentialManager.encryptSecret(trimmedSecret);

    if (encrypted.secretFingerprint) {
      const duplicate = await this.credentials
        .findOne({
          providerId: provider.id,
          secretFingerprint: encrypted.secretFingerprint,
          accountId: accountId ?? null,
        })
        .lean()
        .exec();
      if (duplicate) {
        throw new AppException(ErrorCode.VALIDATION_ERROR, {
          message: `Credential bị trùng giá trị với "${duplicate.label}" trong cùng provider.`,
        });
      }
    }

    const count = await this.credentials
      .countDocuments({ providerId: provider.id })
      .exec();
    const label = (
      input.label?.trim() || `${provider.name} Key ${count + 1}`
    ).slice(0, 80);

    const created = await this.credentials.create({
      id: randomUUID(),
      providerId: provider.id,
      label,
      encryptedSecret: encrypted.encryptedSecret,
      secretFingerprint: encrypted.secretFingerprint,
      maskedSecret: encrypted.maskedSecret,
      accountId: accountId ?? null,
      priority: Math.max(1, Math.round(Number(input.priority ?? count + 1))),
      enabled: input.enabled !== false,
      todayDate: getAiUsageDateKey(),
      lastStatus: 'IDLE',
    });

    await this.auditLogs.create({
      action: 'AI_CREDENTIAL_CREATED',
      actorUserId: staffId,
      result: 'SUCCESS',
      targetId: created.id,
      targetType: 'AI_CREDENTIAL',
      metadata: {
        providerId: provider.id,
        label,
        hasAccountId: Boolean(accountId),
      },
    });

    await this.syncLegacySnapshotBestEffort(staffId);
    return this.toPublicCredential(created);
  }

  async updateCredential(
    id: string,
    input: {
      label?: string;
      secret?: string;
      accountId?: string | null;
      priority?: number;
      enabled?: boolean;
    },
    staffId: string,
  ) {
    await this.migration.ensureMigrated();
    const existing = await this.credentials.findOne({ id }).exec();
    if (!existing) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Không tìm thấy Credential.',
      });
    }
    const providerDoc = await this.providers
      .findOne({ id: existing.providerId })
      .lean()
      .exec();
    if (!providerDoc) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Không tìm thấy nhà cung cấp AI của Credential.',
      });
    }

    const nextAccountId =
      input.accountId === undefined
        ? existing.accountId
        : input.accountId?.trim() || null;

    if (providerDoc.adapterType === 'cloudflare' && !nextAccountId) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Cloudflare Workers AI yêu cầu Account ID cho mỗi Credential.',
      });
    }

    const patch: Record<string, unknown> = {};
    if (input.label !== undefined && input.label.trim()) {
      patch.label = input.label.trim().slice(0, 80);
    }
    if (input.accountId !== undefined) {
      patch.accountId = nextAccountId;
    }
    if (input.priority !== undefined) {
      patch.priority = Math.max(1, Math.round(Number(input.priority)));
    }
    if (input.enabled !== undefined) {
      patch.enabled = Boolean(input.enabled);
      if (Boolean(input.enabled) && !existing.enabled) {
        patch.cooldownUntil = null;
        patch.lastStatus = 'IDLE';
      }
    }

    if (input.secret !== undefined && input.secret.trim()) {
      const secret = input.secret.trim();
      if (secret.length < 4 || /\s/.test(secret)) {
        throw new AppException(ErrorCode.VALIDATION_ERROR, {
          message: 'API Key / Token không hợp lệ.',
        });
      }
      const enc = this.credentialManager.encryptSecret(secret);
      const duplicate = await this.credentials
        .findOne({
          id: { $ne: id },
          providerId: existing.providerId,
          secretFingerprint: enc.secretFingerprint,
          accountId: nextAccountId ?? null,
        })
        .lean()
        .exec();
      if (duplicate) {
        throw new AppException(ErrorCode.VALIDATION_ERROR, {
          message: `API Key bị trùng giá trị với "${duplicate.label}".`,
        });
      }
      patch.encryptedSecret = enc.encryptedSecret;
      patch.secretFingerprint = enc.secretFingerprint;
      patch.maskedSecret = enc.maskedSecret;
      patch.cooldownUntil = null;
      patch.lastStatus = 'IDLE';
      patch.lastError = null;
    }

    const updated = await this.credentials
      .findOneAndUpdate({ id }, { $set: patch }, { returnDocument: 'after' })
      .exec();

    await this.auditLogs.create({
      action: 'AI_CREDENTIAL_UPDATED',
      actorUserId: staffId,
      result: 'SUCCESS',
      targetId: id,
      targetType: 'AI_CREDENTIAL',
      metadata: {
        providerId: existing.providerId,
        secretRotated: Boolean(input.secret?.trim()),
      },
    });

    await this.syncLegacySnapshotBestEffort(staffId);
    return this.toPublicCredential(updated!);
  }

  async deleteCredential(id: string, staffId: string) {
    await this.migration.ensureMigrated();
    const deleted = await this.credentials.findOneAndDelete({ id }).lean().exec();
    if (!deleted) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Không tìm thấy Credential.',
      });
    }
    await this.auditLogs.create({
      action: 'AI_CREDENTIAL_DELETED',
      actorUserId: staffId,
      result: 'SUCCESS',
      targetId: id,
      targetType: 'AI_CREDENTIAL',
      metadata: { providerId: deleted.providerId, label: deleted.label },
    });
    await this.syncLegacySnapshotBestEffort(staffId);
    return { deletedId: id };
  }

  async deleteProviderCredentials(providerId: string, staffId: string) {
    await this.migration.ensureMigrated();
    const res = await this.credentials.deleteMany({ providerId }).exec();
    await this.auditLogs.create({
      action: 'AI_PROVIDER_CREDENTIALS_CLEARED',
      actorUserId: staffId,
      result: 'SUCCESS',
      targetId: providerId,
      targetType: 'AI_CREDENTIAL',
      metadata: { providerId, deletedCount: res.deletedCount ?? 0 },
    });
    await this.syncLegacySnapshotBestEffort(staffId);
    return { providerId, deletedCount: res.deletedCount ?? 0 };
  }

  async reorderCredentials(
    providerId: string,
    orderedIds: string[],
    staffId: string,
  ) {
    await this.migration.ensureMigrated();
    const cleanIds = Array.from(
      new Set(orderedIds.map((item) => item.trim()).filter(Boolean)),
    );
    for (let i = 0; i < cleanIds.length; i += 1) {
      await this.credentials
        .updateOne(
          { id: cleanIds[i], providerId },
          { $set: { priority: i + 1 } },
        )
        .exec();
    }
    await this.syncLegacySnapshotBestEffort(staffId);
    const updated = await this.credentials
      .find({ providerId })
      .sort({ priority: 1, createdAt: 1 })
      .lean()
      .exec();
    return updated.map((c) => this.toPublicCredential(c));
  }

  async testConnection(input: {
    providerId?: string;
    credentialId?: string;
    adapterType?: AiAdapterType;
    baseUrl?: string;
    authType?: AiAuthType;
    customHeaders?: Record<string, string>;
    secret?: string;
    accountId?: string;
    modelId?: string;
    timeoutMs?: number;
  }) {
    await this.migration.ensureMigrated();

    let providerRuntime: AiProviderRuntime;
    let credDoc: AiCredentialEntity | null = null;

    if (input.credentialId) {
      credDoc = await this.credentials
        .findOne({ id: input.credentialId })
        .lean()
        .exec();
      if (!credDoc) {
        throw new AppException(ErrorCode.VALIDATION_ERROR, {
          message: 'Không tìm thấy Credential cần kiểm tra.',
        });
      }
    }

    const resolvedProviderId = input.providerId ?? credDoc?.providerId;
    if (resolvedProviderId) {
      const doc = await this.providers
        .findOne({ id: resolvedProviderId })
        .lean()
        .exec();
      if (!doc) {
        throw new AppException(ErrorCode.VALIDATION_ERROR, {
          message: 'Không tìm thấy AI Provider.',
        });
      }
      providerRuntime = this.gateway.toProviderRuntime(doc);
      if (input.baseUrl) providerRuntime.baseUrl = input.baseUrl.trim();
      if (input.authType) providerRuntime.authType = input.authType;
      if (input.customHeaders) providerRuntime.customHeaders = input.customHeaders;
      if (input.accountId) {
        providerRuntime.providerConfig = {
          ...providerRuntime.providerConfig,
          accountId: input.accountId.trim(),
        };
      }
    } else if (input.adapterType) {
      const preset = AI_PROVIDER_PRESETS.find(
        (p) => p.adapterType === input.adapterType,
      );
      providerRuntime = {
        id: 'inline-test',
        code: input.adapterType,
        name: preset?.name ?? input.adapterType,
        adapterType: input.adapterType,
        baseUrl: input.baseUrl?.trim() || preset?.defaultBaseUrl || '',
        authType: input.authType ?? preset?.authType ?? 'bearer',
        customHeaders: input.customHeaders ?? {},
        defaultModelId: input.modelId?.trim() || preset?.defaultModelId || '',
        priority: 1,
        timeoutMs: input.timeoutMs ?? 10_000,
        maxRetries: 0,
        rateLimitConfig: DEFAULT_RATE_LIMIT_CONFIG,
        billingMode: 'free',
        allowPaidFallback: false,
        enabled: true,
        providerConfig: input.accountId
          ? { accountId: input.accountId.trim() }
          : {},
      };
    } else {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Cần cung cấp providerId, credentialId hoặc adapterType để kiểm tra kết nối.',
      });
    }

    const adapter = this.registry.getAdapter(providerRuntime.adapterType);
    let credentialRuntime: AiCredentialRuntime | undefined;

    if (input.secret?.trim()) {
      credentialRuntime = {
        id: credDoc?.id ?? 'inline-secret',
        providerId: providerRuntime.id,
        label: credDoc?.label ?? 'Kiểm tra trực tiếp',
        secret: input.secret.trim(),
        maskedSecret: 'inline',
        accountId:
          input.accountId?.trim() ||
          credDoc?.accountId?.trim() ||
          providerRuntime.providerConfig?.accountId,
        priority: 1,
        enabled: true,
        source: credDoc ? 'database' : 'env',
        lastStatus: 'IDLE',
        requestCount: 0,
        successCount: 0,
        failedCount: 0,
        cooldownUntilMs: null,
      };
    } else if (credDoc) {
      const secret =
        providerRuntime.authType === 'none'
          ? ''
          : this.credentialManager.decryptSecret(credDoc.encryptedSecret);
      credentialRuntime = {
        id: credDoc.id,
        providerId: credDoc.providerId,
        label: credDoc.label,
        secret,
        maskedSecret: credDoc.maskedSecret,
        accountId:
          input.accountId?.trim() ||
          credDoc.accountId?.trim() ||
          providerRuntime.providerConfig?.accountId,
        priority: credDoc.priority,
        enabled: credDoc.enabled,
        source: 'database',
        lastStatus: credDoc.lastStatus,
        requestCount: credDoc.requestCount ?? 0,
        successCount: credDoc.successCount ?? 0,
        failedCount: credDoc.failedCount ?? 0,
        cooldownUntilMs: null,
      };
    } else {
      const resolved =
        await this.credentialManager.resolveRuntimeCredentialsForProvider(
          providerRuntime,
          'priority',
        );
      credentialRuntime = resolved[0];
    }

    if (!credentialRuntime && providerRuntime.authType !== 'none') {
      return {
        ok: false,
        status: 'INVALID' as const,
        latencyMs: 0,
        modelId: input.modelId?.trim() || providerRuntime.defaultModelId,
        message: `Nhà cung cấp ${providerRuntime.name} chưa có Credential hợp lệ để kiểm tra kết nối.`,
      };
    }

    const modelId = input.modelId?.trim() || providerRuntime.defaultModelId;
    const result = await adapter.testConnection({
      provider: providerRuntime,
      credential: credentialRuntime,
      modelId,
      timeoutMs: input.timeoutMs,
    });

    if (credentialRuntime && credDoc) {
      if (result.ok) {
        await this.credentialManager.recordSuccess(
          providerRuntime,
          credentialRuntime,
          result.usage,
        );
      } else {
        await this.credentialManager.recordFailure(
          providerRuntime,
          credentialRuntime,
          {
            category:
              result.status === 'QUOTA_EXCEEDED'
                ? 'RATE_LIMIT'
                : result.status === 'INVALID'
                  ? 'AUTH_ERROR'
                  : result.status === 'TIMEOUT'
                    ? 'TIMEOUT'
                    : 'PROVIDER_ERROR',
            httpStatus: result.httpStatus,
            message: result.message,
            retryableSameProvider: false,
            fallbackAllowed: true,
            invalidateCredential: result.status === 'INVALID',
            rateLimited: result.status === 'QUOTA_EXCEEDED',
          },
        );
      }
    }

    if (providerRuntime.id !== 'inline-test') {
      await this.providers.updateOne(
        { id: providerRuntime.id },
        {
          $set: {
            lastTestAt: new Date().toISOString(),
            lastTestStatus: result.status,
            lastTestMessage: sanitizeAiSecretText(result.message).slice(0, 260),
          },
        },
      ).exec();

      await this.usageLogs.create({
        id: randomUUID(),
        dateKey: getAiUsageDateKey(),
        taskKey: 'connection_test',
        providerId: providerRuntime.id,
        providerCode: providerRuntime.code,
        providerName: providerRuntime.name,
        modelId: result.modelId,
        credentialId: credentialRuntime?.id ?? null,
        credentialLabel: credentialRuntime?.label ?? null,
        ok: result.ok,
        errorCategory: result.ok
          ? null
          : result.status === 'QUOTA_EXCEEDED'
            ? 'RATE_LIMIT'
            : result.status === 'INVALID'
              ? 'AUTH_ERROR'
              : result.status === 'TIMEOUT'
                ? 'TIMEOUT'
                : 'PROVIDER_ERROR',
        httpStatus: result.httpStatus ?? null,
        latencyMs: result.latencyMs,
        promptTokens: result.usage?.promptTokens ?? 0,
        completionTokens: result.usage?.completionTokens ?? 0,
        totalTokens: result.usage?.totalTokens ?? 0,
        tokenUsageAvailable: Boolean(result.usage?.available),
        errorMessage: result.ok
          ? null
          : sanitizeAiSecretText(result.message).slice(0, 260),
        isTest: true,
      });
    }

    return result;
  }

  async syncProviderModels(
    providerId: string,
    credentialId?: string,
    staffId = 'system',
  ) {
    await this.migration.ensureMigrated();
    const providerDoc = await this.providers
      .findOne({ id: providerId })
      .lean()
      .exec();
    if (!providerDoc) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Không tìm thấy AI Provider.',
      });
    }
    const provider = this.gateway.toProviderRuntime(providerDoc);
    const adapter = this.registry.getAdapter(provider.adapterType);

    let credential: AiCredentialRuntime | undefined;
    if (credentialId) {
      const credDoc = await this.credentials
        .findOne({ id: credentialId, providerId })
        .lean()
        .exec();
      if (credDoc) {
        credential = {
          id: credDoc.id,
          providerId,
          label: credDoc.label,
          secret: this.credentialManager.decryptSecret(credDoc.encryptedSecret),
          maskedSecret: credDoc.maskedSecret,
          accountId: credDoc.accountId?.trim() || provider.providerConfig?.accountId,
          priority: credDoc.priority,
          enabled: credDoc.enabled,
          source: 'database',
          lastStatus: credDoc.lastStatus,
          requestCount: credDoc.requestCount ?? 0,
          successCount: credDoc.successCount ?? 0,
          failedCount: credDoc.failedCount ?? 0,
          cooldownUntilMs: null,
        };
      }
    } else {
      const creds =
        await this.credentialManager.resolveRuntimeCredentialsForProvider(
          provider,
          'priority',
        );
      credential = creds[0];
    }

    const discovered = await adapter.listModels({
      provider,
      credential,
      timeoutMs: 10_000,
    });

    let inserted = 0;
    for (let i = 0; i < discovered.length; i += 1) {
      const item = discovered[i];
      const existing = await this.models
        .findOne({ providerId, modelId: item.modelId })
        .lean()
        .exec();
      if (existing) continue;
      await this.models.create({
        id: randomUUID(),
        providerId,
        modelId: item.modelId,
        name: item.name,
        modelType: item.modelType,
        contextWindow: item.contextWindow,
        maxOutputTokens: item.maxOutputTokens,
        defaultTemperature: 0.3,
        capabilities: item.capabilities,
        enabled: true,
        isDefault: item.modelId === provider.defaultModelId,
        priority: i + 10,
        source: 'synced',
        billingTier: provider.billingMode === 'paid' ? 'paid' : 'free',
      });
      inserted += 1;
    }

    if (inserted > 0) {
      await this.auditLogs.create({
        action: 'AI_MODELS_SYNCED',
        actorUserId: staffId,
        result: 'SUCCESS',
        targetId: providerId,
        targetType: 'AI_MODEL',
        metadata: { providerId, discoveredCount: discovered.length, inserted },
      });
    }

    const models = await this.models
      .find({ providerId })
      .sort({ priority: 1, modelId: 1 })
      .lean()
      .exec();

    return {
      providerId,
      discoveredCount: discovered.length,
      inserted,
      models,
    };
  }

  async upsertModel(
    input: {
      id?: string;
      providerId: string;
      modelId: string;
      name?: string;
      modelType?: AiModelType;
      contextWindow?: number;
      maxOutputTokens?: number;
      defaultTemperature?: number;
      capabilities?: Partial<AiModelCapabilities>;
      enabled?: boolean;
      isDefault?: boolean;
      priority?: number;
      billingTier?: 'free' | 'paid';
    },
    staffId: string,
  ) {
    await this.migration.ensureMigrated();
    const provider = await this.providers
      .findOne({ id: input.providerId })
      .lean()
      .exec();
    if (!provider) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Không tìm thấy AI Provider.',
      });
    }
    const modelId = String(input.modelId ?? '').trim();
    if (!modelId) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Model ID không được để trống.',
      });
    }

    const payload = {
      providerId: input.providerId,
      modelId,
      name: (input.name?.trim() || modelId).slice(0, 100),
      modelType: input.modelType ?? 'chat',
      contextWindow: Math.max(512, Math.round(Number(input.contextWindow ?? 128_000))),
      maxOutputTokens: Math.max(
        64,
        Math.round(Number(input.maxOutputTokens ?? 4_096)),
      ),
      defaultTemperature: Math.min(
        2,
        Math.max(0, Number(input.defaultTemperature ?? 0.3)),
      ),
      capabilities: {
        streaming: input.capabilities?.streaming ?? true,
        vision: input.capabilities?.vision ?? false,
        toolCalling: input.capabilities?.toolCalling ?? true,
        structuredOutput: input.capabilities?.structuredOutput ?? true,
        embeddings: input.capabilities?.embeddings ?? false,
      },
      enabled: input.enabled !== false,
      isDefault: Boolean(input.isDefault),
      priority: Math.max(1, Math.round(Number(input.priority ?? 10))),
      billingTier: input.billingTier ?? (provider.billingMode === 'paid' ? 'paid' : 'free'),
    };

    if (payload.isDefault) {
      await this.models.updateMany(
        { providerId: input.providerId },
        { $set: { isDefault: false } },
      ).exec();
      await this.providers.updateOne(
        { id: input.providerId },
        { $set: { defaultModelId: modelId } },
      ).exec();
    }

    const filter = input.id
      ? { id: input.id }
      : { providerId: input.providerId, modelId };
    const saved = await this.models
      .findOneAndUpdate(
        filter,
        {
          $set: payload,
          $setOnInsert: { id: input.id || randomUUID(), source: 'manual' },
        },
        { upsert: true, returnDocument: 'after' },
      )
      .exec();

    await this.auditLogs.create({
      action: 'AI_MODEL_UPSERTED',
      actorUserId: staffId,
      result: 'SUCCESS',
      targetId: saved.id,
      targetType: 'AI_MODEL',
      metadata: { providerId: input.providerId, modelId },
    });

    return saved.toJSON();
  }

  async deleteModel(id: string, staffId: string) {
    await this.migration.ensureMigrated();
    const removed = await this.models.findOneAndDelete({ id }).lean().exec();
    if (!removed) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Không tìm thấy Model.',
      });
    }
    await this.auditLogs.create({
      action: 'AI_MODEL_DELETED',
      actorUserId: staffId,
      result: 'SUCCESS',
      targetId: id,
      targetType: 'AI_MODEL',
      metadata: { providerId: removed.providerId, modelId: removed.modelId },
    });
    return { deletedId: id };
  }

  async updateRoutingRule(
    taskKey: AiTaskKey,
    input: {
      enabled?: boolean;
      primaryProviderId?: string;
      primaryModelId?: string;
      fallbackTargets?: AiFallbackTarget[];
      rotationStrategy?: AiCredentialRotationStrategy;
      temperature?: number;
      maxTokens?: number;
      maxOutputChars?: number;
      timeoutMs?: number;
      maxRetries?: number;
      allowPaidFallback?: boolean;
      systemPrompt?: string;
      requiredCapabilities?: Partial<AiModelCapabilities>;
    },
    staffId: string,
  ) {
    await this.migration.ensureMigrated();
    const existing = await this.routingRules.findOne({ taskKey }).exec();
    if (!existing) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: `Không tìm thấy cấu hình định tuyến cho nghiệp vụ "${taskKey}".`,
      });
    }

    const primaryProviderId =
      input.primaryProviderId ?? existing.primaryProviderId;
    const primaryProvider = await this.providers
      .findOne({ id: primaryProviderId })
      .lean()
      .exec();
    if (!primaryProvider) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Primary Provider không tồn tại.',
      });
    }

    const temperature =
      input.temperature === undefined
        ? existing.temperature
        : Math.min(2, Math.max(0, Number(input.temperature)));
    const maxTokens =
      input.maxTokens === undefined
        ? existing.maxTokens
        : Math.min(16_384, Math.max(64, Math.round(Number(input.maxTokens))));
    const maxOutputChars =
      input.maxOutputChars === undefined
        ? existing.maxOutputChars
        : Math.min(4_000, Math.max(100, Math.round(Number(input.maxOutputChars))));
    const timeoutMs =
      input.timeoutMs === undefined
        ? existing.timeoutMs
        : Math.min(60_000, Math.max(2_000, Math.round(Number(input.timeoutMs))));
    const maxRetries =
      input.maxRetries === undefined
        ? existing.maxRetries
        : Math.min(5, Math.max(0, Math.round(Number(input.maxRetries))));

    const systemPrompt =
      input.systemPrompt === undefined
        ? existing.systemPrompt
        : input.systemPrompt.trim() || existing.defaultSystemPrompt;

    const fallbacks = (input.fallbackTargets ?? existing.fallbackTargets ?? [])
      .filter((item) => item?.providerId && item?.modelId)
      .filter(
        (item) =>
          !(
            item.providerId === primaryProviderId &&
            item.modelId === (input.primaryModelId ?? existing.primaryModelId)
          ),
      );

    const updated = await this.routingRules
      .findOneAndUpdate(
        { taskKey },
        {
          $set: {
            enabled: input.enabled ?? existing.enabled,
            primaryProviderId,
            primaryModelId:
              input.primaryModelId?.trim() ||
              primaryProvider.defaultModelId ||
              existing.primaryModelId,
            fallbackTargets: fallbacks,
            rotationStrategy:
              input.rotationStrategy ?? existing.rotationStrategy,
            temperature,
            maxTokens,
            maxOutputChars,
            timeoutMs,
            maxRetries,
            allowPaidFallback:
              input.allowPaidFallback ?? existing.allowPaidFallback,
            systemPrompt,
            requiredCapabilities:
              input.requiredCapabilities ?? existing.requiredCapabilities,
            updatedBy: staffId,
          },
        },
        { returnDocument: 'after' },
      )
      .exec();

    await this.auditLogs.create({
      action: 'AI_ROUTING_UPDATED',
      actorUserId: staffId,
      result: 'SUCCESS',
      targetId: taskKey,
      targetType: 'AI_ROUTING',
      metadata: {
        primaryProviderId,
        fallbackCount: fallbacks.length,
        allowPaidFallback:
          input.allowPaidFallback ?? existing.allowPaidFallback,
      },
    });

    await this.syncLegacySnapshotBestEffort(staffId);
    return updated?.toJSON();
  }

  async previewRoutingRule(
    taskKey: AiTaskKey,
    overrides?: {
      systemPrompt?: string;
      temperature?: number;
      maxTokens?: number;
      timeoutMs?: number;
    },
  ) {
    await this.migration.ensureMigrated();
    const res = await this.gateway.execute({
      taskKey,
      systemPrompt: overrides?.systemPrompt,
      temperature: overrides?.temperature,
      maxTokens: overrides?.maxTokens,
      timeoutMs: overrides?.timeoutMs,
      isTest: true,
      messages: [
        {
          role: 'user',
          content: [
            'Dữ liệu hồ sơ mẫu (ẩn danh):',
            '- Xác suất vỡ nợ dự báo: 14.2% | Mức rủi ro: Trung bình',
            '- Khoản vay: 30.0 triệu VND | Kỳ hạn: 12 tháng | Lãi suất: 16.5%/năm | Mục đích: Mở rộng kinh doanh',
            '- Thu nhập tháng: 18.0 triệu VND | Tỷ lệ trả nợ trên thu nhập tháng: 15.2%',
            '- Điểm tín dụng nội bộ: 645 (Tốt) | Nhóm nợ: 1 | Xác thực danh tính: Đã xác thực',
          ].join('\n'),
        },
      ],
    });
    return res;
  }

  async exportCredentialsBackup(staffId: string) {
    await this.migration.ensureMigrated();
    const [providerDocs, credDocs] = await Promise.all([
      this.providers.find({}).lean().exec(),
      this.credentials.find({}).sort({ providerId: 1, priority: 1 }).lean().exec(),
    ]);
    const providerMap = new Map(providerDocs.map((p) => [p.id, p]));
    const keys: Array<{
      id: string;
      providerId: string;
      providerCode: string;
      providerName: string;
      priority: number;
      label: string;
      accountId: string | null;
      apiKey: string;
      enabled: boolean;
      createdAt: string;
    }> = [];

    for (const c of credDocs) {
      const p = providerMap.get(c.providerId);
      if (!p) continue;
      let secret = '';
      if (c.encryptedSecret) {
        try {
          secret = this.credentialManager.decryptSecret(c.encryptedSecret);
        } catch {
          continue;
        }
      }
      keys.push({
        id: c.id,
        providerId: c.providerId,
        providerCode: p.code,
        providerName: p.name,
        priority: c.priority,
        label: c.label,
        accountId: c.accountId ?? null,
        apiKey: secret,
        enabled: c.enabled,
        createdAt: c.createdAt ? new Date(c.createdAt).toISOString() : '',
      });
    }

    await this.auditLogs.create({
      action: 'AI_CREDENTIALS_EXPORTED',
      actorUserId: staffId,
      result: 'SUCCESS',
      targetId: 'ai-config',
      targetType: 'SETTINGS',
      metadata: { count: keys.length },
    });

    return {
      exportedAt: new Date().toISOString(),
      keys,
    };
  }

  /**
   * Keeps legacy `system_settings(section: 'ai-assistant')` synchronized best-effort
   * so existing rollback and legacy readers continue reflecting live Gemini keys.
   */
  private async syncLegacySnapshotBestEffort(staffId: string): Promise<void> {
    try {
      const [geminiProvider, geminiCreds, loanRule, existing] = await Promise.all([
        this.providers.findOne({ id: 'gemini' }).lean().exec(),
        this.credentials
          .find({ providerId: 'gemini' })
          .sort({ priority: 1 })
          .lean()
          .exec(),
        this.routingRules.findOne({ taskKey: 'loan_recommendation' }).lean().exec(),
        this.systemSettings.findOne({ section: 'ai-assistant' }).lean().exec(),
      ]);
      if (!geminiProvider && geminiCreds.length === 0) return;

      const prevValue = (existing?.value ?? {}) as Record<string, unknown>;
      await this.systemSettings.updateOne(
        { section: 'ai-assistant' },
        {
          $set: {
            value: {
              ...prevValue,
              enabled: geminiProvider?.enabled ?? true,
              model: geminiProvider?.defaultModelId ?? prevValue.model ?? 'gemini-3.5-flash-lite',
              timeoutMs: geminiProvider?.timeoutMs ?? prevValue.timeoutMs ?? 12_000,
              ...(loanRule
                ? {
                    systemPrompt: loanRule.systemPrompt,
                    temperature: loanRule.temperature,
                    maxOutputChars: loanRule.maxOutputChars,
                    maxOutputTokens: loanRule.maxTokens,
                  }
                : {}),
              apiKeys: geminiCreds.map((c) => ({
                id: c.id,
                label: c.label,
                encryptedKey: c.encryptedSecret,
                ...(c.secretFingerprint ? { keyFingerprint: c.secretFingerprint } : {}),
                maskedKey: c.maskedSecret,
                enabled: c.enabled,
                createdAt: c.createdAt ? new Date(c.createdAt).toISOString() : new Date().toISOString(),
                usageDate: c.todayDate || getAiUsageDateKey(),
                todayRequests: c.todayRequests ?? 0,
                todayTokens: c.todayTokens ?? 0,
                totalRequests: c.requestCount ?? 0,
                totalTokens: c.totalTokens ?? 0,
              })),
            },
            updatedBy: staffId,
          },
        },
        { upsert: true },
      ).exec();
    } catch {
      // Never break main save if legacy snapshot sync fails
    }
  }
}
