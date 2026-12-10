import { Injectable, Logger, Optional } from '@nestjs/common';
import { InjectConnection } from '@nestjs/mongoose';
import type { Connection } from 'mongoose';
import { ErrorCode } from '@common/constants/error-code.constant';
import { Permission } from '@common/constants/permission.constant';
import { Role } from '@common/constants/role.constant';
import { AppException } from '@common/exceptions/app.exception';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { AiConfigService } from '@modules/ai-platform/ai-config.service';
import { AiGatewayService } from '@modules/ai-platform/ai-gateway.service';
import type { AiNormalizedMessage } from '@modules/ai-platform/ai-platform.types';
import {
  AiAssistantSettingsService,
  DEFAULT_GEMINI_MODEL,
  extractGeminiUsage,
  extractGoogleErrorMessage,
  resolveGeminiCandidateUrls,
  type GeminiTokenUsage,
} from './ai-assistant-settings.service';

export interface AiChatTurnInput {
  role: 'user' | 'assistant';
  text: string;
}

export interface AiChatPageContext {
  pathname?: string;
  title?: string;
}

export interface AiChatRequestInput {
  messages: AiChatTurnInput[];
  pageContext?: AiChatPageContext;
}

export interface AiChatResult {
  ok: boolean;
  reply: string | null;
  model: string;
  providerCode?: string;
  providerName?: string;
  keyLabel?: string;
  latencyMs: number;
  message?: string;
  usage?: GeminiTokenUsage;
}

interface GeminiContentTurn {
  role: 'user' | 'model';
  parts: Array<{ text: string }>;
}

const MAX_CHAT_TURNS = 14;
const MAX_CHAT_OUTPUT_TOKENS = 1024;

@Injectable()
export class AiAssistantChatService {
  private readonly logger = new Logger(AiAssistantChatService.name);

  constructor(
    private readonly aiSettings: AiAssistantSettingsService,
    @Optional() @InjectConnection() private readonly connection?: Connection,
    @Optional() private readonly aiGateway?: AiGatewayService,
    @Optional() private readonly aiConfig?: AiConfigService,
  ) {}

  private normalizeConversation(messages: AiChatTurnInput[]): GeminiContentTurn[] {
    const cleaned = messages
      .filter(
        (item) =>
          item &&
          (item.role === 'user' || item.role === 'assistant') &&
          typeof item.text === 'string' &&
          item.text.trim().length > 0,
      )
      .slice(-MAX_CHAT_TURNS)
      .map((item) => ({
        role: (item.role === 'assistant' ? 'model' : 'user') as 'user' | 'model',
        text: item.text.trim().slice(0, 2000),
      }));

    while (cleaned.length > 0 && cleaned[0].role !== 'user') {
      cleaned.shift();
    }

    if (cleaned.length === 0 || cleaned[cleaned.length - 1].role !== 'user') {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Tin nhắn trò chuyện phải kết thúc bằng câu hỏi của người dùng.',
      });
    }

    const merged: GeminiContentTurn[] = [];
    for (const turn of cleaned) {
      const prev = merged[merged.length - 1];
      if (prev && prev.role === turn.role) {
        prev.parts[0].text = `${prev.parts[0].text}\n\n${turn.text}`;
      } else {
        merged.push({ role: turn.role, parts: [{ text: turn.text }] });
      }
    }
    return merged;
  }

  private async buildSystemInstruction(
    user: AuthenticatedUser,
    pageContext?: AiChatPageContext,
  ): Promise<string> {
    const lines: string[] = [
      'Bạn là Trợ lý AI vận hành của Cổng quản trị nền tảng cho vay ngang hàng PERA P2P Lending.',
      'Nhiệm vụ: Giải đáp nhanh cho cán bộ/quản trị viên về quy trình phê duyệt khoản vay, chấm điểm tín dụng nội bộ (PD, DTI, nhóm nợ), gọi vốn, giải ngân, tất toán sớm, quá hạn, eKYC, ký số SmartCA, đối soát Fineract & Blockchain, cũng như cấu hình hệ thống.',
      'Quy tắc trả lời:',
      '- Luôn trả lời bằng tiếng Việt rõ ràng, thân thiện, súc tích và đi thẳng vào trọng tâm.',
      '- Chỉ nêu số liệu hệ thống đúng như phần "Ngữ cảnh thời gian thực" bên dưới (không tự bịa số liệu nếu không được cung cấp).',
      '- Bạn chỉ là trợ lý tư vấn/giải đáp, không trực tiếp sửa dữ liệu thay người dùng.',
    ];

    if (pageContext?.pathname?.trim() || pageContext?.title?.trim()) {
      const route = pageContext.pathname?.trim() ?? '';
      const title = pageContext.title?.trim() ?? '';
      lines.push(
        `Vị trí màn hình hiện tại: ${[title, route].filter(Boolean).join(' · ')}.`,
      );
    }

    const isAdmin =
      user.role === Role.ADMIN ||
      (Array.isArray(user.roles) && user.roles.includes(Role.ADMIN));
    const permissions = new Set(user.permissions ?? []);
    const liveLines: string[] = [];

    const db = this.connection?.db;
    if (db && (isAdmin || permissions.has(Permission.FINANCIAL_DATA_READ))) {
      try {
        const [statusGroups, pendingReviewCount, investmentCount, contractCount] =
          await Promise.all([
            db
              .collection('loans')
              .aggregate<{ _id: string; count: number }>([
                { $group: { _id: '$status', count: { $sum: 1 } } },
              ])
              .toArray(),
            db.collection('loans').countDocuments({
              status: 'APPLICATION',
              applicationStep: 'REVIEW',
            }),
            db.collection('investments').countDocuments({}),
            db.collection('contracts').countDocuments({}),
          ]);
        const countsByStatus = new Map(
          statusGroups.map((item) => [String(item._id), Number(item.count || 0)]),
        );
        const totalLoans = statusGroups.reduce(
          (sum, item) => sum + Number(item.count || 0),
          0,
        );
        liveLines.push(
          `- Khoản vay toàn hệ thống: tổng ${totalLoans} (chờ phê duyệt bước REVIEW: ${pendingReviewCount}, đang gọi vốn FUNDING: ${countsByStatus.get('FUNDING') ?? 0}, đủ vốn FUNDED: ${countsByStatus.get('FUNDED') ?? 0}, đang hiệu lực ACTIVE: ${countsByStatus.get('ACTIVE') ?? 0}, quá hạn OVERDUE: ${countsByStatus.get('OVERDUE') ?? 0}, hoàn tất COMPLETED: ${countsByStatus.get('COMPLETED') ?? 0}).`,
        );
        liveLines.push(
          `- Tổng lệnh đầu tư: ${investmentCount}; tổng hợp đồng: ${contractCount}.`,
        );
      } catch {
        // Keep chat resilient even if aggregate stats fail temporarily.
      }
    }

    if (db && (isAdmin || permissions.has(Permission.USER_READ))) {
      try {
        const pendingEkycCount = await db
          .collection('ekyc_profiles')
          .countDocuments({ status: 'SUBMITTED' });
        liveLines.push(`- Hồ sơ eKYC đang chờ duyệt: ${pendingEkycCount}.`);
      } catch {
        // Ignore transient eKYC count read errors.
      }
    }

    if (isAdmin || permissions.has(Permission.SYSTEM_CONFIG_MANAGE)) {
      try {
        if (this.aiConfig) {
          const dashboard = await this.aiConfig.getFullDashboard();
          const enabledProviders = dashboard.providers.filter((p) => p.enabled);
          const enabledCreds = dashboard.credentials.filter((c) => c.enabled);
          const providerSummary = enabledProviders
            .map((p) => `${p.name} (${p.defaultModelId})`)
            .join(', ');
          liveLines.push(
            `- Nền tảng AI Multi-Provider: ${enabledProviders.length}/${dashboard.providers.length} nhà cung cấp đang bật${providerSummary ? ` [${providerSummary}]` : ''}, ${enabledCreds.length}/${dashboard.credentials.length} credential đang bật, đã ghi nhận ${dashboard.usage.summary.totalRequests} lượt (${dashboard.usage.summary.totalTokens.toLocaleString('vi-VN')} token).`,
          );
        } else {
          const publicSettings = await this.aiSettings.getPublicSettings();
          const val = publicSettings.value;
          const enabledKeys = val.apiKeys.filter((item) => item.enabled).length;
          liveLines.push(
            `- Trợ lý AI: model ${val.model}, ${enabledKeys}/${val.apiKeys.length} API key đang bật, đã tiêu thụ ${val.usageSummary.totalTokens.toLocaleString('vi-VN')} token (${val.usageSummary.totalRequests} lượt; hôm nay ${val.usageSummary.todayTokens.toLocaleString('vi-VN')} token).`,
          );
        }
      } catch {
        // Ignore transient AI settings read error.
      }
    }

    if (liveLines.length > 0) {
      lines.push('Ngữ cảnh thời gian thực (tổng hợp ẩn danh từ hệ thống PERA):');
      lines.push(...liveLines);
    }

    return lines.join('\n');
  }

  async chat(
    user: AuthenticatedUser,
    input: AiChatRequestInput,
  ): Promise<AiChatResult> {
    const contents = this.normalizeConversation(input.messages);

    if (this.aiGateway) {
      const systemInstruction = await this.buildSystemInstruction(
        user,
        input.pageContext,
      );
      const normalizedMessages: AiNormalizedMessage[] = contents.map((turn) => ({
        role: turn.role === 'model' ? 'assistant' : 'user',
        content: turn.parts.map((p) => p.text).join('\n'),
      }));
      const res = await this.aiGateway.execute({
        taskKey: 'staff_chatbot',
        systemPrompt: systemInstruction,
        messages: normalizedMessages,
      });
      return {
        ok: res.ok,
        reply: res.text,
        model: res.modelId,
        providerCode: res.providerCode,
        providerName: res.providerName,
        keyLabel: res.credentialLabel,
        latencyMs: res.latencyMs,
        ...(res.message ? { message: res.message } : {}),
        ...(res.usage
          ? {
              usage: {
                promptTokens: res.usage.promptTokens,
                candidatesTokens: res.usage.completionTokens,
                totalTokens: res.usage.totalTokens,
              },
            }
          : {}),
      };
    }

    const runtime = await this.aiSettings.getRuntimeConfig();
    const model = runtime.model || DEFAULT_GEMINI_MODEL;

    if (!runtime.enabled) {
      return {
        ok: false,
        reply: null,
        model,
        latencyMs: 0,
        message: 'Trợ lý AI (Google Gemini) hiện đang tắt trong Cài đặt hệ thống.',
      };
    }

    const readyKeys = runtime.keys.filter(
      (key) => !this.aiSettings.isInCooldown(key.id),
    );
    if (readyKeys.length === 0) {
      return {
        ok: false,
        reply: null,
        model,
        latencyMs: 0,
        message:
          runtime.keys.length === 0
            ? 'Chưa có Google Gemini API key nào đang bật. Vui lòng thêm key ở Cài đặt -> Trợ lý AI (Gemini).'
            : 'Tất cả API key đều đang tạm nghỉ do hết quota hoặc lỗi. Vui lòng thử lại sau ít phút.',
      };
    }

    const systemInstruction = await this.buildSystemInstruction(
      user,
      input.pageContext,
    );
    const timeoutMs = Math.min(30_000, Math.max(3_000, runtime.timeoutMs || 12_000));
    const temperature = Math.min(
      0.8,
      Math.max(0.2, runtime.temperature ?? 0.4),
    );
    const startedAt = Date.now();
    let lastError = 'Không thể kết nối với trợ lý AI Gemini lúc này.';

    for (const key of readyKeys) {
      const candidateUrls = resolveGeminiCandidateUrls(key.apiKey, model);

      for (let i = 0; i < candidateUrls.length; i += 1) {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), timeoutMs);

        try {
          const response = await fetch(candidateUrls[i], {
            method: 'POST',
            headers: {
              'Content-Type': 'application/json',
              'x-goog-api-key': key.apiKey,
            },
            body: JSON.stringify({
              systemInstruction: { parts: [{ text: systemInstruction }] },
              contents,
              generationConfig: {
                temperature,
                maxOutputTokens: MAX_CHAT_OUTPUT_TOKENS,
              },
            }),
            signal: controller.signal,
          });

          if (response.status === 429) {
            this.aiSettings.recordFailure(
              key.id,
              'QUOTA_EXCEEDED',
              'HTTP 429 - Vượt giới hạn quota',
            );
            lastError = 'Các API key hiện đang chạm giới hạn quota (HTTP 429).';
            break;
          }

          if (
            (response.status === 401 || response.status === 403) &&
            i + 1 < candidateUrls.length
          ) {
            continue;
          }

          if (!response.ok) {
            const bodyText =
              typeof response.text === 'function'
                ? await response.text().catch(() => '')
                : '';
            const detail = extractGoogleErrorMessage(bodyText);
            const reason =
              response.status === 401 || response.status === 403
                ? 'INVALID'
                : 'ERROR';
            lastError = detail
              ? `HTTP ${response.status}: ${detail}`
              : `HTTP ${response.status}`;
            this.aiSettings.recordFailure(key.id, reason, lastError);
            break;
          }

          const payload = (await response.json()) as {
            candidates?: Array<{
              content?: { parts?: Array<{ text?: string }> };
            }>;
            usageMetadata?: unknown;
          };
          const usage = extractGeminiUsage(payload);
          const reply = (
            payload.candidates?.[0]?.content?.parts
              ?.map((part) => part.text ?? '')
              .join('') ?? ''
          ).trim();

          if (!reply) {
            lastError = 'Gemini trả về nội dung trống.';
            this.aiSettings.recordFailure(key.id, 'ERROR', lastError);
            break;
          }

          this.aiSettings.recordSuccess(key.id, usage, model);
          return {
            ok: true,
            reply,
            model,
            keyLabel: key.label,
            latencyMs: Math.max(1, Date.now() - startedAt),
            usage,
          };
        } catch (error) {
          if (i + 1 < candidateUrls.length) {
            continue;
          }
          const isTimeout =
            error instanceof Error && error.name === 'AbortError';
          lastError = isTimeout
            ? `Hết thời gian chờ phản hồi từ Gemini (${timeoutMs}ms).`
            : 'Không thể kết nối đến máy chủ Gemini.';
          this.aiSettings.recordFailure(
            key.id,
            isTimeout ? 'TIMEOUT' : 'ERROR',
            lastError,
          );
          this.logger.warn(
            `[Gemini Chat] Key "${key.label}" failed: ${lastError}`,
          );
        } finally {
          clearTimeout(timer);
        }
      }
    }

    return {
      ok: false,
      reply: null,
      model,
      latencyMs: Math.max(1, Date.now() - startedAt),
      message: lastError,
    };
  }
}
