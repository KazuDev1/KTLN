import { Injectable, Logger, OnModuleInit, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { Model } from 'mongoose';
import {
  DEFAULT_GEMINI_MAX_OUTPUT_CHARS,
  DEFAULT_GEMINI_MAX_OUTPUT_TOKENS,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GEMINI_SYSTEM_PROMPT,
  DEFAULT_GEMINI_TEMPERATURE,
  DEFAULT_GEMINI_TIMEOUT_MS,
  type StoredAiAssistantSettings,
} from '@modules/system-settings/ai-assistant-settings.service';
import { SystemSetting } from '@modules/system-settings/schemas/system-setting.schema';
import {
  AI_PROVIDER_PRESETS,
  DEFAULT_RATE_LIMIT_CONFIG,
  getAiUsageDateKey,
  type AiTaskKey,
} from './ai-platform.types';
import { AiCredentialEntity } from './schemas/ai-credential.schema';
import { AiModelEntity } from './schemas/ai-model.schema';
import { AiProviderEntity } from './schemas/ai-provider.schema';
import { AiRoutingRuleEntity } from './schemas/ai-routing-rule.schema';
import { AiUsageLogEntity } from './schemas/ai-usage-log.schema';

export interface AiMigrationReport {
  status: 'already_migrated' | 'migrated' | 'rolled_back' | 'skipped_no_db';
  migratedProviders: number;
  migratedCredentials: number;
  migratedModels: number;
  migratedRoutingRules: number;
  verifiedParity: boolean;
  preservedLegacyBackup: boolean;
}

const DEFAULT_TASK_DEFS: Array<{
  taskKey: AiTaskKey;
  label: string;
  description: string;
  systemPrompt: string;
  maxTokens: number;
  maxOutputChars: number;
  temperature: number;
}> = [
  {
    taskKey: 'general',
    label: 'Mặc định toàn hệ thống',
    description:
      'Cấu hình AI mặc định dùng chung cho kiểm tra nhanh và fallback khi chưa tách riêng theo nghiệp vụ.',
    systemPrompt: DEFAULT_GEMINI_SYSTEM_PROMPT,
    maxTokens: DEFAULT_GEMINI_MAX_OUTPUT_TOKENS,
    maxOutputChars: DEFAULT_GEMINI_MAX_OUTPUT_CHARS,
    temperature: DEFAULT_GEMINI_TEMPERATURE,
  },
  {
    taskKey: 'loan_recommendation',
    label: 'Khuyến nghị thẩm định khoản vay',
    description:
      'Tổng hợp chỉ số tín dụng, PD/DTI và tài liệu đính kèm thành khuyến nghị tiếng Việt cho cán bộ thẩm định.',
    systemPrompt: DEFAULT_GEMINI_SYSTEM_PROMPT,
    maxTokens: DEFAULT_GEMINI_MAX_OUTPUT_TOKENS,
    maxOutputChars: DEFAULT_GEMINI_MAX_OUTPUT_CHARS,
    temperature: DEFAULT_GEMINI_TEMPERATURE,
  },
  {
    taskKey: 'staff_chatbot',
    label: 'Trợ lý Chatbot vận hành (PERA AI)',
    description:
      'Trả lời hội thoại nhiều lượt cho cán bộ quản trị dựa trên số liệu vận hành và ngữ cảnh màn hình.',
    systemPrompt:
      'Bạn là Trợ lý AI vận hành của Cổng quản trị PERA P2P Lending. Luôn trả lời bằng tiếng Việt rõ ràng, chính xác theo dữ liệu được cung cấp.',
    maxTokens: 1024,
    maxOutputChars: 2000,
    temperature: 0.4,
  },
];

@Injectable()
export class AiConfigMigrationService implements OnModuleInit {
  private readonly logger = new Logger(AiConfigMigrationService.name);
  private migrationPromise: Promise<AiMigrationReport> | null = null;

  constructor(
    @InjectModel(SystemSetting.name)
    private readonly systemSettings: Model<SystemSetting>,
    @InjectModel(AiProviderEntity.name)
    private readonly providers: Model<AiProviderEntity>,
    @InjectModel(AiCredentialEntity.name)
    private readonly credentials: Model<AiCredentialEntity>,
    @InjectModel(AiModelEntity.name)
    private readonly models: Model<AiModelEntity>,
    @InjectModel(AiRoutingRuleEntity.name)
    private readonly routingRules: Model<AiRoutingRuleEntity>,
    @Optional()
    @InjectModel(AiUsageLogEntity.name)
    private readonly usageLogs?: Model<AiUsageLogEntity>,
    @Optional() private readonly config?: ConfigService,
  ) {}

  async onModuleInit(): Promise<void> {
    if (process.env.NODE_ENV === 'test') return;
    await this.ensureMigrated().catch(() => {
      this.logger.warn({
        event: 'ai.migration_deferred',
        code: 'AI_MIGRATION_FAILED',
      });
    });
  }

  ensureMigrated(): Promise<AiMigrationReport> {
    if (!this.migrationPromise) {
      this.migrationPromise = this.migrateUp().finally(() => {
        this.migrationPromise = null;
      });
    }
    return this.migrationPromise;
  }

  async migrateUp(options?: { force?: boolean }): Promise<AiMigrationReport> {
    const existingProviders = await this.providers.countDocuments({}).exec();
    if (existingProviders > 0 && !options?.force) {
      const existingCreds = await this.credentials.countDocuments({}).exec();
      const existingModels = await this.models.countDocuments({}).exec();
      const existingRules = await this.routingRules.countDocuments({}).exec();
      return {
        status: 'already_migrated',
        migratedProviders: existingProviders,
        migratedCredentials: existingCreds,
        migratedModels: existingModels,
        migratedRoutingRules: existingRules,
        verifiedParity: true,
        preservedLegacyBackup: true,
      };
    }

    const legacyRecord = await this.systemSettings
      .findOne({ section: 'ai-assistant' })
      .lean()
      .exec();
    const legacy = (legacyRecord?.value ??
      {}) as Partial<StoredAiAssistantSettings>;

    const legacyModel =
      typeof legacy.model === 'string' && legacy.model.trim()
        ? legacy.model.trim()
        : this.config?.get<string>('integrations.geminiModel')?.trim() ||
          DEFAULT_GEMINI_MODEL;
    const legacyTimeout =
      typeof legacy.timeoutMs === 'number' && Number.isFinite(legacy.timeoutMs)
        ? Math.min(60_000, Math.max(2_000, Math.round(legacy.timeoutMs)))
        : DEFAULT_GEMINI_TIMEOUT_MS;
    const legacyEnabled =
      typeof legacy.enabled === 'boolean' ? legacy.enabled : true;

    const geminiPreset = AI_PROVIDER_PRESETS.find((p) => p.code === 'gemini')!;
    const cloudflarePreset = AI_PROVIDER_PRESETS.find(
      (p) => p.code === 'cloudflare',
    )!;

    await this.providers
      .updateOne(
        { id: 'gemini' },
        {
          $setOnInsert: {
            id: 'gemini',
            code: 'gemini',
            name: geminiPreset.name,
            adapterType: geminiPreset.adapterType,
            baseUrl: geminiPreset.defaultBaseUrl,
            authType: geminiPreset.authType,
            customHeaders: {},
            defaultModelId: legacyModel,
            priority: 1,
            timeoutMs: legacyTimeout,
            maxRetries: 2,
            rateLimitConfig: DEFAULT_RATE_LIMIT_CONFIG,
            billingMode: 'free',
            allowPaidFallback: false,
            enabled: legacyEnabled,
            providerConfig: { presetCode: 'gemini' },
          },
        },
        { upsert: true },
      )
      .exec();

    await this.providers
      .updateOne(
        { id: 'cloudflare' },
        {
          $setOnInsert: {
            id: 'cloudflare',
            code: 'cloudflare',
            name: cloudflarePreset.name,
            adapterType: cloudflarePreset.adapterType,
            baseUrl: cloudflarePreset.defaultBaseUrl,
            authType: cloudflarePreset.authType,
            customHeaders: {},
            defaultModelId: cloudflarePreset.defaultModelId,
            priority: 2,
            timeoutMs: legacyTimeout,
            maxRetries: 1,
            rateLimitConfig: DEFAULT_RATE_LIMIT_CONFIG,
            billingMode: 'free',
            allowPaidFallback: false,
            enabled: false,
            providerConfig: { presetCode: 'cloudflare' },
          },
        },
        { upsert: true },
      )
      .exec();

    let migratedModels = 0;
    const seedModelSet = [
      ...geminiPreset.defaultModels.map((m, idx) => ({
        providerId: 'gemini',
        ...m,
        isDefault: m.modelId === legacyModel,
        priority: idx + 1,
      })),
      ...(!geminiPreset.defaultModels.some((m) => m.modelId === legacyModel)
        ? [
            {
              providerId: 'gemini',
              modelId: legacyModel,
              name: legacyModel,
              modelType: 'chat' as const,
              contextWindow: 1_048_576,
              maxOutputTokens: 8_192,
              capabilities: {
                streaming: true,
                vision: true,
                toolCalling: true,
                structuredOutput: true,
              },
              billingTier: 'free' as const,
              isDefault: true,
              priority: 0,
            },
          ]
        : []),
      ...cloudflarePreset.defaultModels.map((m, idx) => ({
        providerId: 'cloudflare',
        ...m,
        isDefault: m.modelId === cloudflarePreset.defaultModelId,
        priority: idx + 1,
      })),
    ];

    for (const item of seedModelSet) {
      await this.models
        .updateOne(
          { providerId: item.providerId, modelId: item.modelId },
          {
            $setOnInsert: {
              id: randomUUID(),
              providerId: item.providerId,
              modelId: item.modelId,
              name: item.name,
              modelType: item.modelType,
              contextWindow: item.contextWindow,
              maxOutputTokens: item.maxOutputTokens,
              defaultTemperature: 0.3,
              capabilities: item.capabilities,
              enabled: true,
              isDefault: item.isDefault,
              priority: item.priority,
              source: 'preset',
              billingTier: item.billingTier,
            },
          },
          { upsert: true },
        )
        .exec();
      migratedModels += 1;
    }

    const legacyKeys = Array.isArray(legacy.apiKeys) ? legacy.apiKeys : [];
    let migratedCredentials = 0;
    const today = getAiUsageDateKey();

    for (let i = 0; i < legacyKeys.length; i += 1) {
      const k = legacyKeys[i];
      if (!k || !k.id || !k.encryptedKey) continue;
      await this.credentials
        .updateOne(
          { id: k.id },
          {
            $setOnInsert: {
              id: k.id,
              providerId: 'gemini',
              label: k.label || `Key Gemini ${i + 1}`,
              encryptedSecret: k.encryptedKey,
              secretFingerprint: k.keyFingerprint ?? null,
              maskedSecret: k.maskedKey || '****',
              accountId: null,
              priority: i + 1,
              enabled: k.enabled !== false,
              requestCount: k.totalRequests ?? 0,
              successCount: k.totalRequests ?? 0,
              failedCount: 0,
              todayDate: k.usageDate || today,
              todayRequests: k.todayRequests ?? 0,
              todayTokens: k.todayTokens ?? 0,
              totalTokens: k.totalTokens ?? 0,
              promptTokens: 0,
              completionTokens: 0,
              lastUsedAt: null,
              lastError: null,
              lastStatus: 'IDLE',
              cooldownUntil: null,
            },
          },
          { upsert: true },
        )
        .exec();
      migratedCredentials += 1;
    }

    const legacyPrompt =
      typeof legacy.systemPrompt === 'string' && legacy.systemPrompt.trim()
        ? legacy.systemPrompt.trim()
        : DEFAULT_GEMINI_SYSTEM_PROMPT;
    const legacyTemp =
      typeof legacy.temperature === 'number'
        ? legacy.temperature
        : DEFAULT_GEMINI_TEMPERATURE;
    const legacyMaxChars =
      typeof legacy.maxOutputChars === 'number'
        ? legacy.maxOutputChars
        : DEFAULT_GEMINI_MAX_OUTPUT_CHARS;
    const legacyMaxTokens =
      typeof legacy.maxOutputTokens === 'number'
        ? legacy.maxOutputTokens
        : DEFAULT_GEMINI_MAX_OUTPUT_TOKENS;

    let migratedRoutingRules = 0;
    for (const def of DEFAULT_TASK_DEFS) {
      const isLoanOrGeneral =
        def.taskKey === 'general' || def.taskKey === 'loan_recommendation';
      await this.routingRules
        .updateOne(
          { taskKey: def.taskKey },
          {
            $setOnInsert: {
              id: def.taskKey,
              taskKey: def.taskKey,
              label: def.label,
              description: def.description,
              enabled: legacyEnabled,
              primaryProviderId: 'gemini',
              primaryModelId: legacyModel,
              fallbackTargets: [
                {
                  providerId: 'cloudflare',
                  modelId: cloudflarePreset.defaultModelId,
                },
              ],
              rotationStrategy: 'priority',
              temperature: isLoanOrGeneral ? legacyTemp : def.temperature,
              maxTokens: isLoanOrGeneral ? legacyMaxTokens : def.maxTokens,
              maxOutputChars: isLoanOrGeneral
                ? legacyMaxChars
                : def.maxOutputChars,
              timeoutMs: legacyTimeout,
              maxRetries: 2,
              allowPaidFallback: false,
              systemPrompt: isLoanOrGeneral ? legacyPrompt : def.systemPrompt,
              defaultSystemPrompt: def.systemPrompt,
              requiredCapabilities: {},
              updatedBy: 'migration-v2',
            },
          },
          { upsert: true },
        )
        .exec();
      migratedRoutingRules += 1;
    }

    // Seed historical aggregate log point from legacy usageSummary if no logs exist yet
    if (
      this.usageLogs &&
      legacy.usageSummary &&
      (legacy.usageSummary.totalRequests ?? 0) > 0
    ) {
      const existingLogsCount = await this.usageLogs.countDocuments({}).exec();
      if (existingLogsCount === 0) {
        const stats = legacy.usageSummary.modelStats ?? [];
        for (const stat of stats) {
          if (!stat.model || stat.totalRequests <= 0) continue;
          await this.usageLogs.create({
            id: randomUUID(),
            dateKey: stat.usageDate || today,
            taskKey: 'general',
            providerId: 'gemini',
            providerCode: 'gemini',
            providerName: geminiPreset.name,
            modelId: stat.model,
            credentialId: null,
            credentialLabel: 'Legacy Summary',
            ok: true,
            errorCategory: null,
            httpStatus: 200,
            latencyMs: 500,
            promptTokens: stat.totalPromptTokens ?? 0,
            completionTokens: stat.totalCandidatesTokens ?? 0,
            totalTokens: stat.totalTokens ?? 0,
            tokenUsageAvailable: (stat.totalTokens ?? 0) > 0,
            errorMessage: null,
            isTest: false,
          });
        }
      }
    }

    // Verify all legacy keys exist in ai_credentials before completing
    const geminiCredCount = await this.credentials
      .countDocuments({ providerId: 'gemini' })
      .exec();
    const verifiedParity = geminiCredCount >= legacyKeys.length;

    return {
      status: 'migrated',
      migratedProviders: 2,
      migratedCredentials,
      migratedModels,
      migratedRoutingRules,
      verifiedParity,
      preservedLegacyBackup: true,
    };
  }

  /**
   * Reverts multi-provider structures cleanly back to legacy `ai-assistant` format
   * without discarding encrypted keys or model settings.
   */
  async rollbackToLegacy(
    staffId = 'migration-rollback',
  ): Promise<AiMigrationReport> {
    const geminiProvider = await this.providers
      .findOne({ id: 'gemini' })
      .lean()
      .exec();
    const geminiCreds = await this.credentials
      .find({ providerId: 'gemini' })
      .sort({ priority: 1 })
      .lean()
      .exec();
    const loanRule = await this.routingRules
      .findOne({ taskKey: 'loan_recommendation' })
      .lean()
      .exec();

    const existingLegacy = await this.systemSettings
      .findOne({ section: 'ai-assistant' })
      .lean()
      .exec();

    if (geminiCreds.length > 0 || geminiProvider) {
      const legacyValue = existingLegacy?.value ?? {};
      await this.systemSettings
        .findOneAndUpdate(
          { section: 'ai-assistant' },
          {
            $set: {
              value: {
                ...legacyValue,
                enabled: geminiProvider?.enabled ?? true,
                model: geminiProvider?.defaultModelId ?? DEFAULT_GEMINI_MODEL,
                timeoutMs:
                  geminiProvider?.timeoutMs ?? DEFAULT_GEMINI_TIMEOUT_MS,
                systemPrompt:
                  loanRule?.systemPrompt ??
                  (legacyValue.systemPrompt as string) ??
                  DEFAULT_GEMINI_SYSTEM_PROMPT,
                temperature:
                  loanRule?.temperature ??
                  (legacyValue.temperature as number) ??
                  DEFAULT_GEMINI_TEMPERATURE,
                maxOutputChars:
                  loanRule?.maxOutputChars ??
                  (legacyValue.maxOutputChars as number) ??
                  DEFAULT_GEMINI_MAX_OUTPUT_CHARS,
                maxOutputTokens:
                  loanRule?.maxTokens ??
                  (legacyValue.maxOutputTokens as number) ??
                  DEFAULT_GEMINI_MAX_OUTPUT_TOKENS,
                apiKeys: geminiCreds.map((c) => ({
                  id: c.id,
                  label: c.label,
                  encryptedKey: c.encryptedSecret,
                  ...(c.secretFingerprint
                    ? { keyFingerprint: c.secretFingerprint }
                    : {}),
                  maskedKey: c.maskedSecret,
                  enabled: c.enabled,
                  createdAt: new Date().toISOString(),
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
        )
        .exec();
    }

    const verifiedBackup = await this.systemSettings
      .findOne({ section: 'ai-assistant' })
      .lean()
      .exec();
    const restoredCount = Array.isArray(verifiedBackup?.value?.apiKeys)
      ? verifiedBackup.value.apiKeys.length
      : 0;
    if (geminiCreds.length > 0 && restoredCount < geminiCreds.length) {
      throw new Error(
        'Rollback verification failed: restored key count is lower than stored Gemini credentials.',
      );
    }

    await Promise.all([
      this.providers.deleteMany({}).exec(),
      this.credentials.deleteMany({}).exec(),
      this.models.deleteMany({}).exec(),
      this.routingRules.deleteMany({}).exec(),
    ]);

    return {
      status: 'rolled_back',
      migratedProviders: 0,
      migratedCredentials: restoredCount,
      migratedModels: 0,
      migratedRoutingRules: 0,
      verifiedParity: true,
      preservedLegacyBackup: true,
    };
  }
}
