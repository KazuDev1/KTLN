import {
  sanitizeAiSecretText,
  type AiNormalizedError,
  type AiNormalizedErrorCategory,
} from '../ai-platform.types';

export async function fetchWithTimeout(
  url: string,
  init: RequestInit,
  timeoutMs: number,
): Promise<Response> {
  const safeTimeout = Math.min(60_000, Math.max(1_000, Math.round(timeoutMs)));
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), safeTimeout);
  try {
    return await fetch(url, {
      ...init,
      signal: init.signal
        ? AbortSignal.any([init.signal, controller.signal])
        : controller.signal,
    });
  } finally {
    clearTimeout(timer);
  }
}

export async function safeReadText(response: Response): Promise<string> {
  if (typeof response.text !== 'function') return '';
  return response.text().catch(() => '');
}

export async function* readSseDataPayloads(
  response: Response,
): AsyncIterable<string> {
  const body = response.body;
  if (!body) return;
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = '';

  try {
    while (true) {
      const { value, done } = await reader.read();
      if (done) break;
      buffer += decoder.decode(value, { stream: true });
      const lines = buffer.split(/\r?\n/);
      buffer = lines.pop() ?? '';
      for (const line of lines) {
        const trimmed = line.trim();
        if (!trimmed.startsWith('data:')) continue;
        const data = trimmed.slice(5).trim();
        if (!data || data === '[DONE]') continue;
        yield data;
      }
    }
    if (buffer.trim().startsWith('data:')) {
      const data = buffer.trim().slice(5).trim();
      if (data && data !== '[DONE]') yield data;
    }
  } finally {
    reader.releaseLock();
  }
}

export function buildNormalizedHttpError(params: {
  httpStatus?: number;
  detail?: string | null;
  providerLabel: string;
  bodyText?: string;
  invalidModelPattern?: RegExp;
  invalidAuthPattern?: RegExp;
}): AiNormalizedError {
  const { httpStatus, detail, providerLabel, bodyText = '' } = params;
  const cleanDetail = detail ? sanitizeAiSecretText(detail) : '';
  const suffix = cleanDetail ? `: ${cleanDetail}` : '';

  if (httpStatus === 429) {
    return {
      category: 'RATE_LIMIT',
      httpStatus: 429,
      message: `${providerLabel} chạm giới hạn quota / tốc độ (HTTP 429${suffix})`,
      retryableSameProvider: true,
      fallbackAllowed: true,
      invalidateCredential: false,
      rateLimited: true,
    };
  }

  if (
    httpStatus === 401 ||
    httpStatus === 403 ||
    (httpStatus === 400 &&
      params.invalidAuthPattern &&
      params.invalidAuthPattern.test(`${cleanDetail} ${bodyText}`))
  ) {
    return {
      category: 'AUTH_ERROR',
      httpStatus,
      message: `Credential không hợp lệ hoặc không có quyền truy cập ${providerLabel} (HTTP ${httpStatus}${suffix})`,
      retryableSameProvider: true,
      fallbackAllowed: true,
      invalidateCredential: true,
      rateLimited: false,
    };
  }

  if (
    httpStatus === 404 ||
    httpStatus === 410 ||
    (httpStatus === 400 &&
      params.invalidModelPattern &&
      params.invalidModelPattern.test(`${cleanDetail} ${bodyText}`))
  ) {
    return {
      category: 'INVALID_MODEL',
      httpStatus,
      message: `Model không tồn tại hoặc đã ngừng hỗ trợ trên ${providerLabel} (HTTP ${httpStatus}${suffix})`,
      retryableSameProvider: false,
      fallbackAllowed: true,
      invalidateCredential: false,
      rateLimited: false,
    };
  }

  if (httpStatus === 400 || httpStatus === 422) {
    return {
      category: 'INVALID_REQUEST',
      httpStatus,
      message: `Yêu cầu gửi tới ${providerLabel} không hợp lệ (HTTP ${httpStatus}${suffix})`,
      retryableSameProvider: false,
      fallbackAllowed: false,
      invalidateCredential: false,
      rateLimited: false,
    };
  }

  if (httpStatus && httpStatus >= 500) {
    return {
      category: 'PROVIDER_ERROR',
      httpStatus,
      message: `Máy chủ ${providerLabel} gặp sự cố (HTTP ${httpStatus}${suffix})`,
      retryableSameProvider: true,
      fallbackAllowed: true,
      invalidateCredential: false,
      rateLimited: false,
    };
  }

  return {
    category: 'UNKNOWN',
    httpStatus,
    message: httpStatus
      ? `${providerLabel} trả về lỗi HTTP ${httpStatus}${suffix}`
      : `${providerLabel} gặp lỗi không xác định${suffix}`,
    retryableSameProvider: true,
    fallbackAllowed: true,
    invalidateCredential: false,
    rateLimited: false,
  };
}

export function buildNormalizedExceptionError(
  error: unknown,
  providerLabel: string,
  timeoutMs?: number,
): AiNormalizedError {
  const isTimeout = error instanceof Error && error.name === 'AbortError';
  const category: AiNormalizedErrorCategory = isTimeout
    ? 'TIMEOUT'
    : 'NETWORK_ERROR';
  const rawMessage =
    error instanceof Error ? sanitizeAiSecretText(error.message) : '';
  return {
    category,
    message: isTimeout
      ? `Hết thời gian chờ phản hồi từ ${providerLabel}${timeoutMs ? ` (${timeoutMs}ms)` : ''}`
      : `Lỗi kết nối mạng tới ${providerLabel}${rawMessage ? `: ${rawMessage}` : ''}`,
    retryableSameProvider: true,
    fallbackAllowed: true,
    invalidateCredential: false,
    rateLimited: false,
  };
}
