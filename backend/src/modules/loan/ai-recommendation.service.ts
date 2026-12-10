import { Injectable, Logger, Optional } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { AiGatewayService } from '@modules/ai-platform/ai-gateway.service';
import {
  AiAssistantSettingsService,
  DEFAULT_GEMINI_MAX_OUTPUT_CHARS,
  DEFAULT_GEMINI_MAX_OUTPUT_TOKENS,
  DEFAULT_GEMINI_MODEL,
  DEFAULT_GEMINI_SYSTEM_PROMPT,
  DEFAULT_GEMINI_TEMPERATURE,
  extractGeminiUsage,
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
  supportingDocumentSummary?: string | null;
  estimatedMonthlyPaymentVnd?: number | null;
  monthlyDtiPercent?: number | null;
  activeLoanCount?: number | null;
  existingOutstandingPrincipalVnd?: number | null;
  completedLoanCount?: number | null;
  overdueOrDefaultedLoanCount?: number | null;
  rejectedLoanCount?: number | null;
  completedRepaymentCount?: number | null;
  totalBorrowingLimitVnd?: number | null;
  maxPerLoanLimitVnd?: number | null;
  ekycVerified?: boolean | null;
}

export interface AiRecommendationGenerationResult {
  text: string | null;
  source: 'ai' | 'gemini' | 'fallback';
  reason?:
    | 'NOT_CONFIGURED'
    | 'DISABLED'
    | 'QUOTA_EXCEEDED'
    | 'TIMEOUT'
    | 'ERROR';
  providerCode?: string;
  providerName?: string;
  model?: string;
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
    @Optional() private readonly aiGateway?: AiGatewayService,
  ) {}

  isConfigured(): boolean {
    return Boolean(this.apiKey());
  }

  async hasConfiguredKeys(): Promise<boolean> {
    if (this.aiGateway) {
      return this.aiGateway.hasAvailableProviderForTask('loan_recommendation');
    }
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
    if (this.aiGateway) {
      const rule = await this.aiGateway.resolveRoutingRule('loan_recommendation');
      if (rule && !rule.enabled) {
        return { text: null, source: 'fallback', reason: 'DISABLED' };
      }
      const ready = await this.aiGateway.hasAvailableProviderForTask(
        'loan_recommendation',
      );
      if (!ready) {
        return { text: null, source: 'fallback', reason: 'NOT_CONFIGURED' };
      }
      const dataPrompt = this.buildDataPrompt(ctx);
      const res = await this.aiGateway.execute({
        taskKey: 'loan_recommendation',
        messages: [{ role: 'user', content: dataPrompt }],
      });
      if (!res.ok || !res.text) {
        const mappedReason =
          res.errorCategory === 'RATE_LIMIT'
            ? 'QUOTA_EXCEEDED'
            : res.errorCategory === 'TIMEOUT'
              ? 'TIMEOUT'
              : 'ERROR';
        return {
          text: null,
          source: 'fallback',
          reason: mappedReason,
          providerCode: res.providerCode,
          providerName: res.providerName,
          model: res.modelId,
        };
      }
      const cleaned = sanitizeGeminiRecommendationText(
        res.text,
        rule?.maxOutputChars ?? DEFAULT_GEMINI_MAX_OUTPUT_CHARS,
      );
      if (!cleaned) {
        return {
          text: null,
          source: 'fallback',
          reason: 'ERROR',
          providerCode: res.providerCode,
          providerName: res.providerName,
          model: res.modelId,
        };
      }
      return {
        text: cleaned,
        source: res.providerCode === 'gemini' ? 'gemini' : 'ai',
        providerCode: res.providerCode,
        providerName: res.providerName,
        model: res.modelId,
        keyId: res.credentialId,
        keyLabel: res.credentialLabel,
      };
    }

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
            usageMetadata?: unknown;
          };
          const usage = extractGeminiUsage(payload);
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

          this.aiSettings?.recordSuccess(key.id, usage);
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

  buildDataPrompt(ctx: AiRecommendationContext): string {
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

    const lines = [
      'Dữ liệu hồ sơ (ẩn danh):',
      `- Xác suất vỡ nợ dự báo: ${pdPercent}% | Mức rủi ro: ${riskVi}`,
      `- Khoản vay: ${amountMillion} triệu VND | Kỳ hạn: ${ctx.termMonths} tháng | Lãi suất: ${ctx.annualInterestRate ?? 'N/A'}%/năm | Mục đích: ${ctx.purpose ?? 'Không rõ'}`,
      `- Thu nhập tháng: ${incomeMillion} triệu VND | Tỷ lệ khoản vay trên thu nhập năm: ${ratioPercent}%`,
    ];

    if (
      ctx.estimatedMonthlyPaymentVnd != null &&
      Number.isFinite(ctx.estimatedMonthlyPaymentVnd)
    ) {
      const emiMillion = (ctx.estimatedMonthlyPaymentVnd / 1_000_000).toFixed(2);
      const dtiPart =
        ctx.monthlyDtiPercent != null && Number.isFinite(ctx.monthlyDtiPercent)
          ? ` | Tỷ lệ trả nợ trên thu nhập tháng: ${ctx.monthlyDtiPercent.toFixed(1)}%`
          : '';
      lines.push(
        `- Nghĩa vụ trả nợ ước tính khoản này: ${emiMillion} triệu VND/tháng${dtiPart}`,
      );
    }

    lines.push(
      `- Tuổi: ${ctx.age} | Thâm niên làm việc: ${ctx.employmentLengthYears} năm | Nhà ở: ${homeVi} | Lịch sử tín dụng: ${ctx.creditHistoryLengthYears} năm`,
    );

    const creditLimitParts: string[] = [];
    if (ctx.maxPerLoanLimitVnd != null) {
      creditLimitParts.push(
        `trần/khoản ${(ctx.maxPerLoanLimitVnd / 1_000_000).toFixed(0)} triệu`,
      );
    }
    if (ctx.totalBorrowingLimitVnd != null) {
      creditLimitParts.push(
        `tổng hạn mức ${(ctx.totalBorrowingLimitVnd / 1_000_000).toFixed(0)} triệu`,
      );
    }
    const creditLimitSuffix =
      creditLimitParts.length > 0
        ? ` | Hạn mức theo hạng: ${creditLimitParts.join(', ')}`
        : '';
    lines.push(
      `- Điểm tín dụng nội bộ: ${ctx.internalCreditScore ?? 'Chưa có'} (${ratingVi}) | Nhóm nợ: ${ctx.debtGroup ?? 1}${creditLimitSuffix}`,
    );

    const historyParts: string[] = [];
    if (ctx.activeLoanCount != null) {
      const debtMillion = (
        Number(ctx.existingOutstandingPrincipalVnd ?? 0) / 1_000_000
      ).toFixed(1);
      historyParts.push(
        `đang mở/gọi vốn ${ctx.activeLoanCount} khoản (dư nợ hiện tại ${debtMillion} triệu)`,
      );
    }
    if (ctx.completedLoanCount != null) {
      historyParts.push(`đã tất toán ${ctx.completedLoanCount} khoản`);
    }
    if ((ctx.overdueOrDefaultedLoanCount ?? 0) > 0) {
      historyParts.push(
        `từng quá hạn/nợ xấu ${ctx.overdueOrDefaultedLoanCount} khoản`,
      );
    }
    if ((ctx.rejectedLoanCount ?? 0) > 0) {
      historyParts.push(`từng bị từ chối ${ctx.rejectedLoanCount} lần`);
    }
    if (ctx.completedRepaymentCount != null) {
      historyParts.push(`đã thanh toán ${ctx.completedRepaymentCount} kỳ nợ`);
    }
    if (historyParts.length > 0) {
      lines.push(`- Lịch sử vay trên PERA: ${historyParts.join('; ')}`);
    }

    const ekycPart =
      ctx.ekycVerified == null
        ? ''
        : `Xác thực danh tính (eKYC): ${ctx.ekycVerified ? 'Đã xác thực' : 'Chưa xác thực'} | `;
    const docSummaryPart = ctx.supportingDocumentSummary
      ? ` (${ctx.supportingDocumentSummary})`
      : '';
    lines.push(
      `- Xác minh hồ sơ: ${ekycPart}Tài liệu chứng minh đã nộp: ${ctx.supportingDocumentCount} tệp${docSummaryPart}`,
    );

    return lines.join('\n');
  }
}
