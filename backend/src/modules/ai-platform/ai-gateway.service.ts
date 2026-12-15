import { Injectable, Logger } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { randomUUID } from 'crypto';
import { Model } from 'mongoose';
import {
  DEFAULT_RATE_LIMIT_CONFIG,
  getAiUsageDateKey,
  sanitizeAiSecretText,
  type AiCredentialRuntime,
  type AiModelCapabilities,
  type AiModelRuntime,
  type AiNormalizedError,
  type AiNormalizedErrorCategory,
  type AiNormalizedMessage,
  type AiNormalizedUsage,
  type AiProviderRuntime,
  type AiTaskKey,
  type AiToolCall,
  type AiToolDefinition,
} from './ai-platform.types';
import { ProviderRegistryService } from './adapters/provider-registry.service';
import { AiAdapterRequestException } from './adapters/gemini-provider.adapter';
import { AiConfigMigrationService } from './ai-config-migration.service';
import { CredentialManagerService } from './credential-manager.service';
import { AiModelEntity } from './schemas/ai-model.schema';
import { AiProviderEntity } from './schemas/ai-provider.schema';
import { AiRoutingRuleEntity } from './schemas/ai-routing-rule.schema';
import { AiUsageLogEntity } from './schemas/ai-usage-log.schema';

export interface AiGatewayExecuteInput {
  signal?: AbortSignal;
  onDelta?: (text: string) => void;
  taskKey: AiTaskKey;
  messages: AiNormalizedMessage[];
  systemPrompt?: string;
  tools?: AiToolDefinition[];
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
  requiredCapabilities?: Partial<AiModelCapabilities>;
  overrideTarget?: { providerId: string; modelId?: string };
  isTest?: boolean;
}

export interface AiGatewayExecuteResult {
  ok: boolean;
  text: string | null;
  providerId: string;
  providerCode: string;
  providerName: string;
  modelId: string;
  credentialId?: string;
  credentialLabel?: string;
  latencyMs: number;
  usage?: AiNormalizedUsage;
  toolCalls?: AiToolCall[];
  rawParts?: unknown[];
  errorCategory?: AiNormalizedErrorCategory;
  message?: string;
}

export interface AiGatewayExecuteToolLoopInput extends Omit<
  AiGatewayExecuteInput,
  'tools'
> {
  tools: AiToolDefinition[];
  executeTool: (toolCall: AiToolCall) => Promise<unknown>;
  maxToolRounds?: number;
}

export interface AiGatewayExecuteToolLoopResult extends AiGatewayExecuteResult {
  executedTools: string[];
  toolRounds: number;
}

interface CandidateTarget {
  provider: AiProviderRuntime;
  modelId: string;
  modelMeta?: AiModelRuntime;
  isFallback: boolean;
}

@Injectable()
export class AiGatewayService {
  private readonly logger = new Logger(AiGatewayService.name);

  constructor(
    @InjectModel(AiProviderEntity.name)
    private readonly providers: Model<AiProviderEntity>,
    @InjectModel(AiModelEntity.name)
    private readonly models: Model<AiModelEntity>,
    @InjectModel(AiRoutingRuleEntity.name)
    private readonly routingRules: Model<AiRoutingRuleEntity>,
    @InjectModel(AiUsageLogEntity.name)
    private readonly usageLogs: Model<AiUsageLogEntity>,
    private readonly registry: ProviderRegistryService,
    private readonly credentialManager: CredentialManagerService,
    private readonly migration: AiConfigMigrationService,
  ) {}

  toProviderRuntime(doc: AiProviderEntity): AiProviderRuntime {
    return {
      id: doc.id,
      code: doc.code,
      name: doc.name,
      adapterType: doc.adapterType,
      baseUrl: doc.baseUrl,
      authType: doc.authType,
      customHeaders: doc.customHeaders ?? {},
      defaultModelId: doc.defaultModelId,
      priority: doc.priority ?? 1,
      timeoutMs: doc.timeoutMs ?? 12_000,
      maxRetries: doc.maxRetries ?? 1,
      rateLimitConfig: {
        ...DEFAULT_RATE_LIMIT_CONFIG,
        ...(doc.rateLimitConfig ?? {}),
      },
      billingMode: doc.billingMode ?? 'free',
      allowPaidFallback: Boolean(doc.allowPaidFallback),
      enabled: Boolean(doc.enabled),
      providerConfig: doc.providerConfig ?? {},
    };
  }

  private toModelRuntime(doc: AiModelEntity): AiModelRuntime {
    return {
      id: doc.id,
      providerId: doc.providerId,
      modelId: doc.modelId,
      name: doc.name,
      modelType: doc.modelType,
      contextWindow: doc.contextWindow,
      maxOutputTokens: doc.maxOutputTokens,
      defaultTemperature: doc.defaultTemperature,
      capabilities: {
        streaming: Boolean(doc.capabilities?.streaming ?? true),
        vision: Boolean(doc.capabilities?.vision ?? false),
        toolCalling: Boolean(doc.capabilities?.toolCalling ?? false),
        structuredOutput: Boolean(doc.capabilities?.structuredOutput ?? true),
        embeddings: Boolean(doc.capabilities?.embeddings ?? false),
      },
      enabled: Boolean(doc.enabled),
      isDefault: Boolean(doc.isDefault),
      priority: doc.priority ?? 1,
      source: doc.source ?? 'manual',
      billingTier: doc.billingTier ?? 'free',
    };
  }

  private satisfiesCapabilities(
    required: Partial<AiModelCapabilities> | undefined,
    actual: AiModelCapabilities,
  ): boolean {
    if (!required) return true;
    for (const [key, need] of Object.entries(required) as Array<
      [keyof AiModelCapabilities, boolean | undefined]
    >) {
      if (need === true && !actual[key]) {
        return false;
      }
    }
    return true;
  }

  async resolveRoutingRule(
    taskKey: AiTaskKey,
  ): Promise<AiRoutingRuleEntity | null> {
    await this.migration.ensureMigrated();
    const specific = await this.routingRules.findOne({ taskKey }).lean().exec();
    if (specific) return specific;
    if (taskKey !== 'general') {
      return this.routingRules.findOne({ taskKey: 'general' }).lean().exec();
    }
    return null;
  }

  async hasAvailableProviderForTask(taskKey: AiTaskKey): Promise<boolean> {
    const rule = await this.resolveRoutingRule(taskKey);
    if (rule && !rule.enabled) return false;

    const allProviders = await this.providers
      .find({ enabled: true })
      .sort({ priority: 1 })
      .lean()
      .exec();
    if (allProviders.length === 0) return false;

    const candidateProviderIds = rule
      ? [
          rule.primaryProviderId,
          ...(rule.fallbackTargets ?? []).map((t) => t.providerId),
        ]
      : allProviders.map((p) => p.id);

    const providerMap = new Map(allProviders.map((p) => [p.id, p]));
    for (const providerId of candidateProviderIds) {
      const providerDoc = providerMap.get(providerId);
      if (!providerDoc) continue;
      const runtimeProvider = this.toProviderRuntime(providerDoc);
      const creds =
        await this.credentialManager.resolveRuntimeCredentialsForProvider(
          runtimeProvider,
          rule?.rotationStrategy ?? 'priority',
        );
      if (creds.length > 0) return true;
    }
    return false;
  }

  private async logInvocation(params: {
    taskKey:
      AiGatewayExecuteInput['taskKey'] | 'connection_test' | 'prompt_preview';
    provider: AiProviderRuntime;
    modelId: string;
    credential?: AiCredentialRuntime;
    ok: boolean;
    errorCategory?: AiNormalizedErrorCategory;
    httpStatus?: number;
    latencyMs: number;
    usage?: AiNormalizedUsage;
    errorMessage?: string;
    isTest?: boolean;
  }): Promise<void> {
    try {
      await this.usageLogs.create({
        id: randomUUID(),
        dateKey: getAiUsageDateKey(),
        taskKey: params.taskKey,
        providerId: params.provider.id,
        providerCode: params.provider.code,
        providerName: params.provider.name,
        modelId: params.modelId,
        credentialId: params.credential?.id ?? null,
        credentialLabel: params.credential?.label ?? null,
        ok: params.ok,
        errorCategory: params.errorCategory ?? null,
        httpStatus: params.httpStatus ?? null,
        latencyMs: Math.max(1, Math.round(params.latencyMs)),
        promptTokens: params.usage?.promptTokens ?? 0,
        completionTokens: params.usage?.completionTokens ?? 0,
        totalTokens: params.usage?.totalTokens ?? 0,
        tokenUsageAvailable: Boolean(params.usage?.available),
        errorMessage: params.errorMessage
          ? sanitizeAiSecretText(params.errorMessage).slice(0, 280)
          : null,
        isTest: Boolean(params.isTest),
      });
    } catch {
      // Usage log persistence must never fail business inference
    }
  }

  async execute(input: AiGatewayExecuteInput): Promise<AiGatewayExecuteResult> {
    const rule = await this.resolveRoutingRule(input.taskKey);
    if (rule && !rule.enabled && !input.overrideTarget) {
      return {
        ok: false,
        text: null,
        providerId: rule.primaryProviderId,
        providerCode: '',
        providerName: '',
        modelId: rule.primaryModelId,
        latencyMs: 0,
        errorCategory: 'UNKNOWN',
        message: 'Nghiệp vụ AI này hiện đang tắt trong Cấu hình định tuyến.',
      };
    }

    const [providerDocs, modelDocs] = await Promise.all([
      this.providers
        .find({ enabled: true })
        .sort({ priority: 1 })
        .lean()
        .exec(),
      this.models.find({}).lean().exec(),
    ]);

    const providerMap = new Map(
      providerDocs.map((doc) => [doc.id, this.toProviderRuntime(doc)]),
    );
    const modelMap = new Map<string, AiModelRuntime>();
    for (const mDoc of modelDocs) {
      const meta = this.toModelRuntime(mDoc);
      modelMap.set(`${meta.providerId}::${meta.modelId}`, meta);
    }

    const rawTargets: Array<{
      providerId: string;
      modelId?: string;
      isFallback: boolean;
    }> = input.overrideTarget
      ? [{ ...input.overrideTarget, isFallback: false }]
      : rule
        ? [
            {
              providerId: rule.primaryProviderId,
              modelId: rule.primaryModelId,
              isFallback: false,
            },
            ...(rule.fallbackTargets ?? []).map((t) => ({
              providerId: t.providerId,
              modelId: t.modelId,
              isFallback: true,
            })),
          ]
        : providerDocs.map((p, idx) => ({
            providerId: p.id,
            modelId: p.defaultModelId,
            isFallback: idx > 0,
          }));

    const requiredCaps: Partial<AiModelCapabilities> = {
      ...(rule?.requiredCapabilities ?? {}),
      ...(input.requiredCapabilities ?? {}),
    };
    const allowPaidFallback = Boolean(rule?.allowPaidFallback);
    const seenPairs = new Set<string>();
    const candidates: CandidateTarget[] = [];
    const skipReasons: string[] = [];

    for (const raw of rawTargets) {
      const provider = providerMap.get(raw.providerId);
      if (!provider) continue;
      const modelId = raw.modelId?.trim() || provider.defaultModelId;
      if (!modelId) continue;
      const pairKey = `${provider.id}::${modelId}`;
      if (seenPairs.has(pairKey)) continue;
      seenPairs.add(pairKey);

      const modelMeta = modelMap.get(pairKey);
      if (modelMeta && !modelMeta.enabled) {
        skipReasons.push(`Model "${modelId}" trên ${provider.name} đang tắt.`);
        continue;
      }

      if (raw.isFallback) {
        const isPaid =
          provider.billingMode === 'paid' || modelMeta?.billingTier === 'paid';
        if (isPaid && !allowPaidFallback && !provider.allowPaidFallback) {
          skipReasons.push(
            `Bỏ qua fallback "${provider.name}" vì là nhà cung cấp trả phí chưa được phép tự chuyển.`,
          );
          continue;
        }
      }

      const adapter = this.registry.getAdapter(provider.adapterType);
      const effectiveCaps = modelMeta?.capabilities ?? adapter.capabilities;
      if (!this.satisfiesCapabilities(requiredCaps, effectiveCaps)) {
        skipReasons.push(
          `Bỏ qua "${provider.name} (${modelId})" vì không đáp ứng capability yêu cầu.`,
        );
        continue;
      }

      candidates.push({
        provider,
        modelId,
        modelMeta,
        isFallback: raw.isFallback,
      });
    }

    if (candidates.length === 0) {
      return {
        ok: false,
        text: null,
        providerId: rule?.primaryProviderId ?? '',
        providerCode: '',
        providerName: '',
        modelId: rule?.primaryModelId ?? '',
        latencyMs: 0,
        errorCategory: 'CAPABILITY_MISMATCH',
        message:
          skipReasons[0] ||
          'Chưa có AI Provider đang bật hoặc model phù hợp để xử lý yêu cầu.',
      };
    }

    const strategy = rule?.rotationStrategy ?? 'priority';
    const systemPrompt = input.systemPrompt ?? rule?.systemPrompt;
    const temperature =
      input.temperature ??
      rule?.temperature ??
      candidates[0].modelMeta?.defaultTemperature ??
      0.3;
    const maxTokens =
      input.maxTokens ??
      rule?.maxTokens ??
      candidates[0].modelMeta?.maxOutputTokens ??
      512;
    const startedAt = Date.now();

    let lastError: AiNormalizedError | null = null;
    let lastProvider = candidates[0].provider;
    let lastModelId = candidates[0].modelId;

    for (const candidate of candidates) {
      const { provider, modelId } = candidate;
      lastProvider = provider;
      lastModelId = modelId;
      const adapter = this.registry.getAdapter(provider.adapterType);
      const credentials =
        await this.credentialManager.resolveRuntimeCredentialsForProvider(
          provider,
          strategy,
        );

      if (credentials.length === 0) {
        skipReasons.push(
          `${provider.name}: không có Credential hoạt động hoặc đang tạm nghỉ cooldown.`,
        );
        continue;
      }

      const timeoutMs =
        input.timeoutMs ?? rule?.timeoutMs ?? provider.timeoutMs;
      const maxTransientRetries = Math.min(
        2,
        Math.max(0, rule?.maxRetries ?? provider.maxRetries ?? 1),
      );

      for (const credential of credentials) {
        // Re-check pool cooldown in case a sibling credential with same Account ID just tripped 429
        if (
          this.credentialManager.isCredentialCoolingDown(provider, credential)
        ) {
          continue;
        }

        let attempt = 0;
        let stopProviderForInvalidModel = false;
        let stopAllForInvalidRequest = false;

        while (attempt <= maxTransientRetries) {
          input.signal?.throwIfAborted();
          attempt += 1;
          const callStarted = Date.now();
          try {
            const effectiveCaps =
              candidate.modelMeta?.capabilities ?? adapter.capabilities;
            input.onDelta?.('');
            const response = await adapter.generate({
              signal: input.signal,
              onDelta: effectiveCaps.streaming ? input.onDelta : undefined,
              provider,
              credential,
              modelId,
              systemPrompt,
              messages: input.messages,
              ...(input.tools &&
              input.tools.length > 0 &&
              effectiveCaps.toolCalling
                ? { tools: input.tools }
                : {}),
              temperature,
              maxTokens,
              timeoutMs,
            });

            const hasToolCalls =
              Array.isArray(response.toolCalls) &&
              response.toolCalls.length > 0;
            if (!response.text.trim() && !hasToolCalls) {
              const emptyErr: AiNormalizedError = {
                category: 'PROVIDER_ERROR',
                message: `${provider.name} trả về nội dung trống.`,
                retryableSameProvider: true,
                fallbackAllowed: true,
                invalidateCredential: false,
                rateLimited: false,
              };
              throw new AiAdapterRequestException(emptyErr);
            }

            const callLatency = Math.max(1, Date.now() - callStarted);
            await this.credentialManager.recordSuccess(
              provider,
              credential,
              response.usage,
            );
            await this.logInvocation({
              taskKey: input.taskKey,
              provider,
              modelId,
              credential,
              ok: true,
              httpStatus: 200,
              latencyMs: callLatency,
              usage: response.usage,
              isTest: input.isTest,
            });

            return {
              ok: true,
              text: response.text,
              providerId: provider.id,
              providerCode: provider.code,
              providerName: provider.name,
              modelId: response.modelId || modelId,
              credentialId: credential.id,
              credentialLabel: credential.label,
              latencyMs: Math.max(1, Date.now() - startedAt),
              usage: response.usage,
              ...(hasToolCalls
                ? {
                    toolCalls: response.toolCalls,
                    ...(response.rawParts
                      ? { rawParts: response.rawParts }
                      : {}),
                  }
                : {}),
            };
          } catch (error) {
            input.signal?.throwIfAborted();
            const callLatency = Math.max(1, Date.now() - callStarted);
            const norm =
              error instanceof AiAdapterRequestException
                ? error.normalizedError
                : adapter.normalizeError(error);
            lastError = norm;

            const canRetrySameCred =
              attempt <= maxTransientRetries &&
              (norm.category === 'TIMEOUT' ||
                norm.category === 'NETWORK_ERROR' ||
                norm.category === 'PROVIDER_ERROR');

            if (canRetrySameCred) {
              await new Promise((r) => setTimeout(r, 200 * attempt));
              continue;
            }

            await this.credentialManager.recordFailure(
              provider,
              credential,
              norm,
            );
            await this.logInvocation({
              taskKey: input.taskKey,
              provider,
              modelId,
              credential,
              ok: false,
              errorCategory: norm.category,
              httpStatus: norm.httpStatus,
              latencyMs: callLatency,
              errorMessage: norm.message,
              isTest: input.isTest,
            });

            this.logger.warn(
              `[AI Gateway] ${provider.code}/${modelId} cred "${credential.label}" failed (${norm.category}): ${sanitizeAiSecretText(norm.message)}`,
            );

            if (norm.category === 'INVALID_REQUEST') {
              stopAllForInvalidRequest = true;
            } else if (norm.category === 'INVALID_MODEL') {
              stopProviderForInvalidModel = true;
            }
            break;
          }
        }

        if (stopAllForInvalidRequest) {
          return {
            ok: false,
            text: null,
            providerId: provider.id,
            providerCode: provider.code,
            providerName: provider.name,
            modelId,
            latencyMs: Math.max(1, Date.now() - startedAt),
            errorCategory: lastError?.category ?? 'INVALID_REQUEST',
            message:
              lastError?.message ??
              'Yêu cầu không hợp lệ khi gọi nhà cung cấp AI.',
          };
        }
        if (stopProviderForInvalidModel) {
          break;
        }
      }
    }

    return {
      ok: false,
      text: null,
      providerId: lastProvider.id,
      providerCode: lastProvider.code,
      providerName: lastProvider.name,
      modelId: lastModelId,
      latencyMs: Math.max(1, Date.now() - startedAt),
      errorCategory: lastError?.category ?? 'RATE_LIMIT',
      message:
        lastError?.message ||
        skipReasons[0] ||
        'Không có AI provider khả dụng hoặc tất cả credential đang tạm nghỉ.',
    };
  }

  async executeToolLoop(
    input: AiGatewayExecuteToolLoopInput,
  ): Promise<AiGatewayExecuteToolLoopResult> {
    const startedAt = Date.now();
    const maxRounds = Math.min(6, Math.max(1, input.maxToolRounds ?? 4));
    const conversation: AiNormalizedMessage[] = [...input.messages];
    const executedTools: string[] = [];

    let promptTokens = 0;
    let completionTokens = 0;
    let totalTokens = 0;
    let usageAvailable = false;
    let lastResult: AiGatewayExecuteResult | null = null;
    let toolRounds = 0;

    const accumulateUsage = (res: AiGatewayExecuteResult) => {
      if (!res.usage) return;
      promptTokens += res.usage.promptTokens;
      completionTokens += res.usage.completionTokens;
      totalTokens += res.usage.totalTokens;
      if (res.usage.available) usageAvailable = true;
    };

    const summarizeResult = (
      res: AiGatewayExecuteResult,
    ): AiGatewayExecuteToolLoopResult => ({
      ...res,
      latencyMs: Math.max(1, Date.now() - startedAt),
      ...(usageAvailable || totalTokens > 0
        ? {
            usage: {
              promptTokens,
              completionTokens,
              totalTokens,
              available: usageAvailable,
            },
          }
        : {}),
      executedTools,
      toolRounds,
    });

    for (let round = 0; round < maxRounds; round += 1) {
      let res = await this.execute({
        ...input,
        messages: conversation,
        tools: input.tools,
        requiredCapabilities: {
          ...input.requiredCapabilities,
          toolCalling: true,
        },
      });

      // Fallback cleanly to plain text inference if configured models do not support toolCalling
      if (
        !res.ok &&
        round === 0 &&
        (res.errorCategory === 'CAPABILITY_MISMATCH' ||
          res.errorCategory === 'INVALID_REQUEST')
      ) {
        res = await this.execute({
          ...input,
          messages: conversation,
          tools: undefined,
          requiredCapabilities: input.requiredCapabilities,
        });
        accumulateUsage(res);
        return summarizeResult(res);
      }

      lastResult = res;
      if (!res.ok) {
        return summarizeResult(res);
      }
      accumulateUsage(res);

      if (!res.toolCalls || res.toolCalls.length === 0) {
        return summarizeResult(res);
      }

      toolRounds += 1;
      conversation.push({
        role: 'assistant',
        content: res.text ?? '',
        toolCalls: res.toolCalls,
        ...(res.rawParts ? { rawParts: res.rawParts } : {}),
      });

      for (const tc of res.toolCalls) {
        input.signal?.throwIfAborted();
        executedTools.push(tc.name);
        let toolOutput: unknown;
        try {
          toolOutput = await input.executeTool(tc);
        } catch (err) {
          toolOutput = {
            error: true,
            message:
              err instanceof Error && err.message
                ? err.message
                : 'Không thể thực thi công cụ tra cứu.',
          };
        }
        conversation.push({
          role: 'tool',
          toolCallId: tc.id,
          toolName: tc.name,
          content: JSON.stringify(toolOutput),
        });
      }
    }

    // Final synthesis round without tools if toolCalls persisted through maxRounds
    const finalRes = await this.execute({
      ...input,
      messages: conversation,
      tools: undefined,
    });
    if (finalRes.ok) {
      accumulateUsage(finalRes);
      return summarizeResult(finalRes);
    }

    if (lastResult) {
      return summarizeResult({
        ...lastResult,
        ok: Boolean(lastResult.text?.trim()),
        text:
          lastResult.text?.trim() ||
          finalRes.message ||
          'Đã tra cứu dữ liệu nhưng không tổng hợp được câu trả lời cuối.',
      });
    }

    return summarizeResult(finalRes);
  }
}
