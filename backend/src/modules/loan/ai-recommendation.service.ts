import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  AiAssistantSettingsService,
  DEFAULT_GEMINI_MAX_OUTPUT_CHARS,
  DEFAULT_GEMINI_MAX_OUTPUT_TOKENS,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GEMINI_SYSTEM_PROMPT,
  DEFAULT_GEMINI_TEMPERATURE,
  resolveGeminiCandidateUrls,
  sanitizeGeminiRecommendationText,
  type RuntimeAiAssistantConfig,
} from '@modules/system-settings/ai-assistant-settings.service';

export interface AiRecommendationContext {
  probabilityOfDefault: number;
  riskLevel: 'LOW' | 'MEDIUM' | 'HIGH';
  modelScore?: number | null;
  loanAmountVnd: number;
  termMonths: number;
  annualInterestRate: number | null;
  purpose: string | null;
  monthlyIncomeVnd: number;
  loanPercentIncome: number;
  age: number;
  employmentLengthYears: number;
  homeOwnership: string;
  creditHistoryLengthYears: number;
  internalCreditScore?: number | null;
  creditRating?: string | null;
  debtGroup?: number | null;
  supportingDocumentCount: number;
}

export interface AiRecommendationGenerationResult {
  text: string | null;
  source: 'gemini' | 'fallback';
  reason?:
    | 'NOT_CONFIGURED'
    | 'DISABLED'
    | 'QUOTA_EXCEEDED'
    | 'TIMEOUT'
    | 'ERROR';
  keyId?: string;
  keyLabel?: string;
}

const HOME_OWNERSHIP_LABELS: Record<string, string> = {
  OWN: 'Sở hữu nhà',
  MORTGAGE: 'Đang thế chấp',
  RENT: 'Thuê nhà',
  OTHER: 'Khác',
};

const RATING_LABELS: Record<string, string> = {
  POOR: 'Kém',
  BELOW_AVERAGE: 'Dưới trung bình',
  FAIR: 'Trung bình khá',
  AVERAGE: 'Trung bình',
  GOOD: 'Tốt',
  VERY_GOOD: 'Rất tốt',
  EXCELLENT: 'Xuất sắc',
};

const DEFAULT_TEMPLATE_PREFIXES = [
  'low predicted default risk',
  'moderate predicted default risk',
  'high predicted default risk',
  'continue standard staff review',
  'continue the standard staff review',
  'perform enhanced staff review',
  'rủi ro vỡ nợ dự báo thấp',
  'rủi ro dự báo ở mức trung bình',
  'rủi ro dự báo cao',
];

@Injectable()
export class AiRecommendationService {
  private readonly logger = new Logger(AiRecommendationService.name);

  constructor(
    private readonly config: ConfigService,
    @Optional() private readonly aiSettings?: AiAssistantSettingsService,
  ) {}

  isConfigured(): boolean {
    return Boolean(this.apiKey());
  }

  async hasConfiguredKeys(): Promise<boolean> {
    if (this.aiSettings) {
      const runtime = await this.aiSettings.getRuntimeConfig();
      return runtime.enabled && runtime.keys.length > 0;
    }
    return this.isConfigured();
  }

  isDefaultTemplateRecommendation(value?: string | null): boolean {
    const normalized = value?.trim().toLowerCase() ?? '';
    if (!normalized) return true;
    if (['approve', 'review', 'reject', 'manual_review'].includes(normalized)) {
      return true;
    }
    return DEFAULT_TEMPLATE_PREFIXES.some((prefix) =>
      normalized.startsWith(prefix),
    );
  }

  async generateRecommendation(
    ctx: AiRecommendationContext,
  ): Promise<AiRecommendationGenerationResult> {
    const runtime: RuntimeAiAssistantConfig = this.aiSettings
      ? await this.aiSettings.getRuntimeConfig()
      : {
          enabled: true,
          model:
            this.config.get<string>('integrations.geminiModel')?.trim() ||
            DEFAULT_GEMINI_MODEL,
          timeoutMs: Math.max(
            2_000,
            Number(
              this.config.get<number>('integrations.geminiTimeoutMs') ?? 12_000,
            ),
          ),
          systemPrompt: DEFAULT_GEMINI_SYSTEM_PROMPT,
          temperature: DEFAULT_GEMINI_TEMPERATURE,
          maxOutputChars: DEFAULT_GEMINI_MAX_OUTPUT_CHARS,
          maxOutputTokens: DEFAULT_GEMINI_MAX_OUTPUT_TOKENS,
          keys: this.apiKey()
            ? [
                {
                  id: 'env-fallback',
                  label: 'Biến môi trường (.env)',
                  apiKey: this.apiKey()!,
                  source: 'env',
                },
              ]
            : [],
        };

    if (!runtime.enabled) {
      return { text: null, source: 'fallback', reason: 'DISABLED' };
    }

    if (runtime.keys.length === 0) {
      return { text: null, source: 'fallback', reason: 'NOT_CONFIGURED' };
    }

    const readyKeys = this.aiSettings
      ? runtime.keys.filter((key) => !this.aiSettings!.isInCooldown(key.id))
      : runtime.keys;

    if (readyKeys.length === 0) {
      const hasQuotaCooldown = runtime.keys.some(
        (key) => this.aiSettings?.getRuntimeStatus(key.id) === 'QUOTA_EXCEEDED',
      );
      return {
        text: null,
        source: 'fallback',
        reason: hasQuotaCooldown ? 'QUOTA_EXCEEDED' : 'ERROR',
      };
    }

    const model = runtime.model.trim() || DEFAULT_GEMINI_MODEL;
    const timeoutMs = Math.max(2_000, Number(runtime.timeoutMs) || 12_000);
    const systemPrompt =
      runtime.systemPrompt?.trim() || DEFAULT_GEMINI_SYSTEM_PROMPT;
    const temperature =
      typeof runtime.temperature === 'number' && Number.isFinite(runtime.temperature)
        ? runtime.temperature
        : DEFAULT_GEMINI_TEMPERATURE;
    const maxOutputChars =
      typeof runtime.maxOutputChars === 'number' &&
      Number.isFinite(runtime.maxOutputChars)
        ? runtime.maxOutputChars
        : DEFAULT_GEMINI_MAX_OUTPUT_CHARS;
    const maxOutputTokens =
      typeof runtime.maxOutputTokens === 'number' &&
      Number.isFinite(runtime.maxOutputTokens)
        ? runtime.maxOutputTokens
        : DEFAULT_GEMINI_MAX_OUTPUT_TOKENS;
    const dataPrompt = this.buildDataPrompt(ctx);

    let quotaHits = 0;
    let lastReason: 'QUOTA_EXCEEDED' | 'TIMEOUT' | 'ERROR' = 'ERROR';

    for (const key of readyKeys) {
      const candidateUrls = resolveGeminiCandidateUrls(key.apiKey, model);

      for (let urlIndex = 0; urlIndex < candidateUrls.length; urlIndex += 1) {
        const url = candidateUrls[urlIndex];
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);

        try {
          const response = await fetch(url, {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': key.apiKey,
            },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents: [{ role: 'user', parts: [{ text: dataPrompt }] }],
              generationConfig: {
                temperature,
                maxOutputTokens,
              },
            }),
            signal: controller.signal,
          });

          if (response.status === 429) {
            this.aiSettings?.recordFailure(
              key.id,
              'QUOTA_EXCEEDED',
              'HTTP 429 - Vượt giới hạn quota',
            );
            quotaHits += 1;
            lastReason = 'QUOTA_EXCEEDED';
            this.logger.warn(
              `[Gemini] Key "${key.label}" hit rate limit / quota (HTTP 429); trying fallback key if available.`,
            );
            break;
          }

          if (
            (response.status === 401 || response.status === 403) &&
            urlIndex + 1 < candidateUrls.length
          ) {
            continue;
          }

          if (!response.ok) {
            const bodyText =
              typeof response.text === 'function'
                ? await response.text().catch(() => '')
                : '';
            const isInvalidKey =
              response.status === 401 ||
              response.status === 403 ||
              (response.status === 400 &&
                /API_KEY_INVALID|API key not valid|UNAUTHENTICATED|invalid api key/i.test(
                  bodyText,
                ));

            this.aiSettings?.recordFailure(
              key.id,
              isInvalidKey ? 'INVALID' : 'ERROR',
              isInvalidKey
                ? `API key không hợp lệ (HTTP ${response.status})`
                : `HTTP ${response.status}`,
            );
            lastReason = 'ERROR';
            this.logger.warn(
              isInvalidKey
                ? `[Gemini] Key "${key.label}" rejected as invalid/unauthorized (HTTP ${response.status}); trying fallback key if available.`
                : `[Gemini] Key "${key.label}" failed with HTTP ${response.status}; trying fallback key if available.`,
            );
            break;
          }

          const payload = (await response.json()) as {
            candidates?: Array<{
              content?: { parts?: Array<{ text?: string }> };
            }>;
          };
          const rawText =
            payload.candidates?.[0]?.content?.parts
              ?.map((part) => part.text ?? '')
              .join(' ') ?? '';
          const cleaned = sanitizeGeminiRecommendationText(
            rawText,
            maxOutputChars,
          );
          if (!cleaned) {
            this.aiSettings?.recordFailure(
              key.id,
              'ERROR',
              'Gemini trả về nội dung trống',
            );
            lastReason = 'ERROR';
            break;
          }

          this.aiSettings?.recordSuccess(key.id);
          return {
            text: cleaned,
            source: 'gemini',
            keyId: key.id,
            keyLabel: key.label,
          };
        } catch (error) {
          if (urlIndex + 1 < candidateUrls.length) {
            continue;
          }
          const isTimeout =
            error instanceof Error && error.name === 'AbortError';
          const message = isTimeout
            ? `Hết thời gian chờ sau ${timeoutMs}ms`
            : error instanceof Error
              ? error.message
              : 'Lỗi kết nối Gemini';
          this.aiSettings?.recordFailure(
            key.id,
            isTimeout ? 'TIMEOUT' : 'ERROR',
            message,
          );
          lastReason = isTimeout ? 'TIMEOUT' : 'ERROR';
          this.logger.warn(
            isTimeout
              ? `[Gemini] Key "${key.label}" timed out after ${timeoutMs}ms; trying fallback key if available.`
              : `[Gemini] Key "${key.label}" failed: ${message}; trying fallback key if available.`,
          );
        } finally {
          clearTimeout(timer);
        }
      }
    }

    return {
      text: null,
      source: 'fallback',
      reason: quotaHits === readyKeys.length ? 'QUOTA_EXCEEDED' : lastReason,
    };
  }

  private apiKey(): string | undefined {
    const fromConfig =
      this.config.get<string>('integrations.geminiApiKey')?.trim() ?? '';
    const fromEnv = process.env.GEMINI_API_KEY?.trim() ?? '';
    return fromConfig || fromEnv || undefined;
  }

  private buildDataPrompt(ctx: AiRecommendationContext): string {
    const pdPercent = (ctx.probabilityOfDefault * 100).toFixed(1);
    const ratioPercent = (ctx.loanPercentIncome * 100).toFixed(1);
    const amountMillion = (ctx.loanAmountVnd / 1_000_000).toFixed(1);
    const incomeMillion = (ctx.monthlyIncomeVnd / 1_000_000).toFixed(1);
    const riskVi =
      ctx.riskLevel === 'LOW'
        ? 'Thấp'
        : ctx.riskLevel === 'MEDIUM'
          ? 'Trung bình'
          : 'Cao';
    const homeVi = HOME_OWNERSHIP_LABELS[ctx.homeOwnership] ?? ctx.homeOwnership;
    const ratingVi = ctx.creditRating
      ? (RATING_LABELS[ctx.creditRating] ?? ctx.creditRating)
      : 'Chưa xếp hạng';

    return [
      'Dữ liệu hồ sơ (ẩn danh):',
      `- Xác suất vỡ nợ XGBoost (PD): ${pdPercent}% | Mức rủi ro: ${riskVi}`,
      `- Khoản vay: ${amountMillion} triệu VND | Kỳ hạn: ${ctx.termMonths} tháng | Lãi suất: ${ctx.annualInterestRate ?? 'N/A'}%/năm | Mục đích: ${ctx.purpose ?? 'Không rõ'}`,
      `- Thu nhập tháng: ${incomeMillion} triệu VND | Tỷ lệ khoản vay / thu nhập năm: ${ratioPercent}%`,
      `- Tuổi: ${ctx.age} | Thâm niên làm việc: ${ctx.employmentLengthYears} năm | Nhà ở: ${homeVi} | Lịch sử tín dụng: ${ctx.creditHistoryLengthYears} năm`,
      `- Điểm tín dụng nội bộ: ${ctx.internalCreditScore ?? 'Chưa có'} (${ratingVi}) | Nhóm nợ: ${ctx.debtGroup ?? 1}`,
      `- Số tài liệu chứng minh đã nộp: ${ctx.supportingDocumentCount} tệp`,
    ].join('\n');
  }
}
