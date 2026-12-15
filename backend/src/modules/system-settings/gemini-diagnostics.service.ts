import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { decryptAes256Gcm } from '@common/utils/aes-256-gcm';
import { getEncryptionKey } from '@common/utils/encryption-key';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { GeminiNormalizationService } from './gemini-normalization.service';
import {
  DEFAULT_GEMINI_MAX_OUTPUT_CHARS,
  DEFAULT_GEMINI_MAX_OUTPUT_TOKENS,
  DEFAULT_GEMINI_SYSTEM_PROMPT,
  DEFAULT_GEMINI_TEMPERATURE,
  extractGeminiUsage,
  extractGoogleErrorMessage,
  resolveGeminiCandidateUrls,
  sanitizeGeminiRecommendationText,
  type GeminiKeyFailureReason,
  type PreviewGeminiPromptInput,
  type PreviewGeminiPromptResult,
  type RuntimeAiAssistantConfig,
  type RuntimeGeminiKey,
  type StoredAiAssistantSettings,
  type TestGeminiKeyInput,
  type TestGeminiKeyResult,
} from './gemini-settings';
import { GeminiUsageService } from './gemini-usage.service';
import { SystemSetting } from './schemas/system-setting.schema';
@Injectable()
export class GeminiDiagnosticsService {
  private readonly logger = new Logger(GeminiDiagnosticsService.name);
  constructor(
    @InjectModel(SystemSetting.name)
    private readonly settings: Model<SystemSetting>,
    private readonly config: ConfigService,
    private readonly geminiUsage: GeminiUsageService,
    private readonly normalization: GeminiNormalizationService,
  ) {}
  async getRuntimeConfig(): Promise<RuntimeAiAssistantConfig> {
    const record = await this.settings
      .findOne({ section: 'ai-assistant' })
      .exec();
    const stored = this.normalization.readStoredFromRecord(record?.value);

    const keys: RuntimeGeminiKey[] = [];
    const seenPlainKeys = new Set<string>();

    if (stored.apiKeys.some((item) => item.enabled)) {
      let encryptionKey: string | null = null;
      try {
        encryptionKey = getEncryptionKey(this.config);
      } catch {
        this.logger.warn({
          event: 'ai.key_unavailable',
          provider: 'Gemini',
          code: 'KEY_DECRYPTION_FAILED',
        });
      }

      if (encryptionKey) {
        for (const item of stored.apiKeys) {
          if (!item.enabled) continue;
          try {
            const decrypted = decryptAes256Gcm(
              item.encryptedKey,
              encryptionKey,
            ).trim();
            if (!decrypted || seenPlainKeys.has(decrypted)) continue;
            seenPlainKeys.add(decrypted);
            keys.push({
              id: item.id,
              label: item.label,
              apiKey: decrypted,
              source: 'database',
            });
          } catch {
            this.logger.warn({
              event: 'ai.key_unavailable',
              provider: 'Gemini',
              code: 'KEY_DECRYPTION_FAILED',
            });
            this.geminiUsage.recordFailure(
              item.id,
              'INVALID',
              'Không thể giải mã API key đã lưu',
            );
          }
        }
      }
    }

    const envKey = this.normalization.getEnvFallbackKey();
    if (envKey && !seenPlainKeys.has(envKey)) {
      keys.push({
        id: 'env-fallback',
        label: 'Biến môi trường (.env)',
        apiKey: envKey,
        source: 'env',
      });
    }

    return {
      enabled: stored.enabled,
      model: stored.model,
      timeoutMs: stored.timeoutMs,
      systemPrompt: stored.systemPrompt,
      temperature: stored.temperature,
      maxOutputChars: stored.maxOutputChars,
      maxOutputTokens: stored.maxOutputTokens,
      keys,
    };
  }

  private async resolveKeyForAction(input: {
    keyId?: string;
    apiKey?: string;
  }): Promise<{
    resolvedPlainKey: string;
    requestedKeyId?: string;
    stored: StoredAiAssistantSettings;
  }> {
    const record = await this.settings
      .findOne({ section: 'ai-assistant' })
      .exec();
    const stored = this.normalization.readStoredFromRecord(record?.value);

    const providedKey =
      typeof input.apiKey === 'string' ? input.apiKey.trim() : '';
    const requestedKeyId =
      typeof input.keyId === 'string' && input.keyId.trim()
        ? input.keyId.trim()
        : undefined;

    let resolvedPlainKey = providedKey;
    if (!resolvedPlainKey && requestedKeyId) {
      if (requestedKeyId === 'env-fallback') {
        resolvedPlainKey = this.normalization.getEnvFallbackKey() ?? '';
      } else {
        const storedItem = stored.apiKeys.find(
          (item) => item.id === requestedKeyId,
        );
        if (storedItem) {
          try {
            resolvedPlainKey = decryptAes256Gcm(
              storedItem.encryptedKey,
              getEncryptionKey(this.config),
            ).trim();
          } catch {
            throw new AppException(ErrorCode.VALIDATION_ERROR, {
              message: 'Không thể giải mã API key để kiểm tra.',
            });
          }
        }
      }
    }

    if (!resolvedPlainKey) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Vui lòng nhập hoặc chọn một API key hợp lệ để kiểm tra.',
      });
    }
    if (resolvedPlainKey.length < 10 || /\s/.test(resolvedPlainKey)) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message:
          'API key không hợp lệ (tối thiểu 10 ký tự và không chứa khoảng trắng).',
      });
    }

    return { resolvedPlainKey, requestedKeyId, stored };
  }

  private async fetchAvailableStudioModels(
    apiKey: string,
    timeoutMs: number,
  ): Promise<string[]> {
    const controller = new AbortController();
    const timer = setTimeout(
      () => controller.abort(),
      Math.max(2_000, timeoutMs),
    );
    try {
      const response = await fetch(
        'https://generativelanguage.googleapis.com/v1beta/models?pageSize=100',
        {
          method: 'GET',
          headers: {
            'x-goog-api-key': apiKey,
          },
          signal: controller.signal,
        },
      );
      if (!response.ok) {
        return [];
      }
      const payload = (await response.json()) as {
        models?: Array<{
          name?: string;
          supportedGenerationMethods?: string[];
        }>;
      };
      const excludedPattern =
        /(embedding|imagen|veo|tts|audio|robotics|computer-use|image-preview|deep-research|omni|preview|exp|2\.0|1\.5)/i;
      const models = (payload.models ?? [])
        .filter(
          (item) =>
            typeof item?.name === 'string' &&
            item.name.startsWith('models/gemini-') &&
            (!Array.isArray(item.supportedGenerationMethods) ||
              item.supportedGenerationMethods.includes('generateContent')),
        )
        .map((item) => String(item.name).replace(/^models\//, ''))
        .filter((name) => !excludedPattern.test(name));

      const unique = Array.from(new Set(models));
      unique.sort((a, b) => {
        const aFlash = /flash/i.test(a) ? 0 : 1;
        const bFlash = /flash/i.test(b) ? 0 : 1;
        if (aFlash !== bFlash) return aFlash - bFlash;
        return b.localeCompare(a);
      });
      return unique.slice(0, 3);
    } catch {
      return [];
    } finally {
      clearTimeout(timer);
    }
  }

  async listAvailableModels(input: {
    keyId?: string;
    apiKey?: string;
  }): Promise<{ models: string[] }> {
    const { resolvedPlainKey, stored } = await this.resolveKeyForAction(input);
    const models = await this.fetchAvailableStudioModels(
      resolvedPlainKey,
      Math.min(stored.timeoutMs, 8_000),
    );
    return { models };
  }

  async testApiKey(input: TestGeminiKeyInput): Promise<TestGeminiKeyResult> {
    const { resolvedPlainKey, requestedKeyId, stored } =
      await this.resolveKeyForAction(input);

    const model = this.normalization.normalizeModel(input.model, stored.model);
    const timeoutMs = Math.min(
      30_000,
      this.normalization.normalizeTimeout(
        input.timeoutMs,
        Math.min(stored.timeoutMs, 10_000),
      ),
    );

    const candidateUrls = resolveGeminiCandidateUrls(resolvedPlainKey, model);
    const startedAt = Date.now();

    for (let i = 0; i < candidateUrls.length; i += 1) {
      const url = candidateUrls[i];
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), timeoutMs);

      try {
        const response = await fetch(url, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            'x-goog-api-key': resolvedPlainKey,
          },
          body: JSON.stringify({
            contents: [
              { role: 'user', parts: [{ text: 'Trả lời đúng 1 từ: OK' }] },
            ],
            generationConfig: {
              temperature: 0,
              maxOutputTokens: 32,
            },
          }),
          signal: controller.signal,
        });

        const latencyMs = Math.max(1, Date.now() - startedAt);

        if (response.ok) {
          const payload: unknown =
            typeof response.json === 'function'
              ? await response.json().catch(() => null)
              : null;
          const usage = extractGeminiUsage(payload);
          this.geminiUsage.recordSuccess(
            requestedKeyId ?? '__unsaved__',
            usage,
            model,
          );
          return {
            ok: true,
            status: 'OK',
            httpStatus: response.status,
            latencyMs,
            model,
            usage,
            message: `Kết nối Gemini (${model}) thành công trong ${latencyMs}ms${usage.totalTokens > 0 ? ` (${usage.totalTokens} token)` : ''}.`,
          };
        }

        const bodyText =
          typeof response.text === 'function'
            ? await response.text().catch(() => '')
            : '';
        const googleDetail = extractGoogleErrorMessage(bodyText);

        if (response.status === 429) {
          const message = googleDetail
            ? `Key đã chạm giới hạn quota / tốc độ (HTTP 429: ${googleDetail})`
            : 'Key đã chạm giới hạn quota / tốc độ (HTTP 429).';
          if (requestedKeyId) {
            this.geminiUsage.recordFailure(
              requestedKeyId,
              'QUOTA_EXCEEDED',
              message,
            );
          }
          return {
            ok: false,
            status: 'QUOTA_EXCEEDED',
            httpStatus: 429,
            latencyMs,
            model,
            message,
          };
        }

        if (response.status === 401 || response.status === 403) {
          if (i + 1 < candidateUrls.length) {
            continue;
          }
          const message = googleDetail
            ? `API key không hợp lệ hoặc không có quyền truy cập Gemini (HTTP ${response.status}: ${googleDetail})`
            : `API key không hợp lệ hoặc không có quyền truy cập Gemini (HTTP ${response.status}).`;
          if (requestedKeyId) {
            this.geminiUsage.recordFailure(requestedKeyId, 'INVALID', message);
          }
          return {
            ok: false,
            status: 'INVALID',
            httpStatus: response.status,
            latencyMs,
            model,
            message,
          };
        }

        if (
          response.status === 400 &&
          /API_KEY_INVALID|API key not valid|UNAUTHENTICATED|invalid api key/i.test(
            bodyText,
          )
        ) {
          const message = googleDetail
            ? `API key không hợp lệ (HTTP 400: ${googleDetail})`
            : 'API key không hợp lệ (HTTP 400).';
          if (requestedKeyId) {
            this.geminiUsage.recordFailure(requestedKeyId, 'INVALID', message);
          }
          return {
            ok: false,
            status: 'INVALID',
            httpStatus: 400,
            latencyMs,
            model,
            message,
          };
        }

        if (response.status === 404) {
          const availableModels = await this.fetchAvailableStudioModels(
            resolvedPlainKey,
            Math.min(timeoutMs, 6_000),
          );
          const message =
            availableModels.length > 0
              ? `Model "${model}" không khả dụng với key này (HTTP 404). Hãy chọn model key hỗ trợ: ${availableModels.slice(0, 4).join(', ')}.`
              : googleDetail
                ? `Gemini trả về mã lỗi HTTP 404: ${googleDetail}`
                : `Model "${model}" không khả dụng hoặc chưa bật Gemini API (HTTP 404).`;
          if (requestedKeyId) {
            this.geminiUsage.recordFailure(requestedKeyId, 'ERROR', message);
          }
          return {
            ok: false,
            status: 'ERROR',
            httpStatus: 404,
            availableModels,
            latencyMs,
            model,
            message,
          };
        }

        const message = googleDetail
          ? `Gemini trả về mã lỗi HTTP ${response.status}: ${googleDetail}`
          : `Gemini trả về mã lỗi HTTP ${response.status}.`;
        if (requestedKeyId) {
          this.geminiUsage.recordFailure(requestedKeyId, 'ERROR', message);
        }
        return {
          ok: false,
          status: 'ERROR',
          httpStatus: response.status,
          latencyMs,
          model,
          message,
        };
      } catch (error) {
        if (i + 1 < candidateUrls.length) {
          continue;
        }
        const latencyMs = Math.max(1, Date.now() - startedAt);
        const isTimeout = error instanceof Error && error.name === 'AbortError';
        const status: GeminiKeyFailureReason = isTimeout ? 'TIMEOUT' : 'ERROR';
        const message = isTimeout
          ? `Hết thời gian chờ phản hồi từ Gemini (${timeoutMs}ms).`
          : 'Không thể kết nối đến máy chủ Gemini.';
        if (requestedKeyId) {
          this.geminiUsage.recordFailure(requestedKeyId, status, message);
        }
        return {
          ok: false,
          status,
          latencyMs,
          model,
          message,
        };
      } finally {
        clearTimeout(timer);
      }
    }

    return {
      ok: false,
      status: 'ERROR',
      latencyMs: Math.max(1, Date.now() - startedAt),
      model,
      message: 'Không thể kết nối đến máy chủ Gemini.',
    };
  }

  async previewPrompt(
    input: PreviewGeminiPromptInput,
  ): Promise<PreviewGeminiPromptResult> {
    const runtime = await this.getRuntimeConfig();
    const model = this.normalization.normalizeModel(input.model, runtime.model);
    const timeoutMs = this.normalization.normalizeTimeout(
      input.timeoutMs,
      runtime.timeoutMs,
    );
    const systemPrompt = this.normalization.normalizeSystemPrompt(
      input.systemPrompt,
      runtime.systemPrompt ?? DEFAULT_GEMINI_SYSTEM_PROMPT,
    );
    const temperature = this.normalization.normalizeTemperature(
      input.temperature,
      runtime.temperature ?? DEFAULT_GEMINI_TEMPERATURE,
    );
    const maxOutputChars = this.normalization.normalizeMaxOutputChars(
      input.maxOutputChars,
      runtime.maxOutputChars ?? DEFAULT_GEMINI_MAX_OUTPUT_CHARS,
    );
    const maxOutputTokens = this.normalization.normalizeMaxOutputTokens(
      input.maxOutputTokens,
      runtime.maxOutputTokens ?? DEFAULT_GEMINI_MAX_OUTPUT_TOKENS,
    );

    const readyKeys = runtime.keys.filter(
      (key) => !this.geminiUsage.isInCooldown(key.id),
    );
    if (readyKeys.length === 0) {
      return {
        ok: false,
        text: null,
        model,
        latencyMs: 0,
        message:
          runtime.keys.length === 0
            ? 'Chưa có API key nào đang bật để chạy thử mẫu.'
            : 'Tất cả API key đều đang tạm nghỉ do hết quota hoặc lỗi; vui lòng thử lại sau.',
      };
    }

    const sampleUserPrompt = [
      'Dữ liệu hồ sơ mẫu (ẩn danh):',
      '- Xác suất vỡ nợ dự báo: 14.2% | Mức rủi ro: Trung bình',
      '- Khoản vay: 30.0 triệu VND | Kỳ hạn: 12 tháng | Lãi suất: 16.5%/năm | Mục đích: Mở rộng kinh doanh',
      '- Thu nhập tháng: 18.0 triệu VND | Tỷ lệ khoản vay trên thu nhập năm: 13.9%',
      '- Nghĩa vụ trả nợ ước tính khoản này: 2.73 triệu VND/tháng | Tỷ lệ trả nợ trên thu nhập tháng: 15.2%',
      '- Tuổi: 31 | Thâm niên làm việc: 4 năm | Nhà ở: Thuê nhà | Lịch sử tín dụng: 5 năm',
      '- Điểm tín dụng nội bộ: 645 (Tốt) | Nhóm nợ: 1 | Hạn mức theo hạng: trần mỗi khoản 60 triệu, tổng hạn mức 120 triệu',
      '- Lịch sử vay trên PERA: đang mở/gọi vốn 0 khoản (dư nợ hiện tại 0.0 triệu); đã tất toán 1 khoản; đã thanh toán 6 kỳ nợ',
      '- Xác minh hồ sơ: Xác thực danh tính (eKYC): Đã xác thực | Tài liệu chứng minh đã nộp: 2 tệp (2 tài liệu PDF)',
    ].join('\n');

    const startedAt = Date.now();
    let lastError = 'Không thể tạo khuyến nghị mẫu lúc này.';

    for (const key of readyKeys) {
      const urls = resolveGeminiCandidateUrls(key.apiKey, model);
      for (let i = 0; i < urls.length; i += 1) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);
        try {
          const response = await fetch(urls[i], {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': key.apiKey,
            },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemPrompt }] },
              contents: [{ role: 'user', parts: [{ text: sampleUserPrompt }] }],
              generationConfig: {
                temperature,
                maxOutputTokens,
              },
            }),
            signal: controller.signal,
          });

          if (response.status === 429) {
            this.geminiUsage.recordFailure(
              key.id,
              'QUOTA_EXCEEDED',
              'HTTP 429 - Vượt giới hạn quota',
            );
            lastError = 'Key đang bật chạm giới hạn quota (HTTP 429).';
            break;
          }

          if (
            (response.status === 401 || response.status === 403) &&
            i + 1 < urls.length
          ) {
            continue;
          }

          if (!response.ok) {
            const bodyText =
              typeof response.text === 'function'
                ? await response.text().catch(() => '')
                : '';
            const detail = extractGoogleErrorMessage(bodyText);
            lastError = detail
              ? `HTTP ${response.status}: ${detail}`
              : `HTTP ${response.status}`;
            this.geminiUsage.recordFailure(key.id, 'ERROR', lastError);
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
            lastError = 'Gemini trả về nội dung trống.';
            break;
          }

          this.geminiUsage.recordSuccess(key.id, usage, model);
          return {
            ok: true,
            text: cleaned,
            model,
            keyLabel: key.label,
            latencyMs: Math.max(1, Date.now() - startedAt),
            usage,
            message: 'Tạo khuyến nghị mẫu thành công.',
          };
        } catch (error) {
          if (i + 1 < urls.length) continue;
          const isTimeout =
            error instanceof Error && error.name === 'AbortError';
          lastError = isTimeout
            ? `Hết thời gian chờ (${timeoutMs}ms)`
            : 'Lỗi kết nối Gemini.';
          this.geminiUsage.recordFailure(
            key.id,
            isTimeout ? 'TIMEOUT' : 'ERROR',
            lastError,
          );
        } finally {
          clearTimeout(timer);
        }
      }
    }

    return {
      ok: false,
      text: null,
      model,
      latencyMs: Math.max(1, Date.now() - startedAt),
      message: lastError,
    };
  }
}
