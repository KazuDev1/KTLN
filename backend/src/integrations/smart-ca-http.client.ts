import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';

export type SmartCaHttpErrorKind =
  'HTTP' | 'INVALID_RESPONSE' | 'NETWORK' | 'TIMEOUT';

/** Sanitized provider failure. It intentionally never retains tokens or bodies. */
export class SmartCaHttpError extends Error {
  constructor(
    readonly kind: SmartCaHttpErrorKind,
    readonly httpStatus?: number,
    readonly providerCode?: number | string,
    readonly providerCodeDesc?: string,
  ) {
    super(`SmartCA request failed (${kind})`);
    this.name = 'SmartCaHttpError';
  }
}

export interface SmartCaRequestOptions {
  correlationId?: string;
  timeoutMs?: number;
}

@Injectable()
export class SmartCaHttpClient {
  constructor(private readonly config: ConfigService) {}

  postForm<T>(
    url: string,
    values: Record<string, string>,
    options: SmartCaRequestOptions = {},
  ): Promise<T> {
    return this.request<T>(
      url,
      {
        body: new URLSearchParams(values).toString(),
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
        },
        method: 'POST',
      },
      options,
    );
  }

  postJson<T>(
    path: string,
    body: unknown,
    accessToken: string,
    options: SmartCaRequestOptions = {},
  ): Promise<T> {
    const baseUrl = this.required('integrations.smartCaResourceBaseUrl');
    return this.request<T>(
      `${baseUrl.replace(/\/$/, '')}/${path.replace(/^\//, '')}`,
      {
        body: JSON.stringify(body),
        headers: {
          Authorization: `Bearer ${accessToken}`,
          'Content-Type': 'application/json; charset=utf-8',
        },
        method: 'POST',
      },
      options,
    );
  }

  private async request<T>(
    url: string,
    init: RequestInit,
    options: SmartCaRequestOptions,
  ): Promise<T> {
    const controller = new AbortController();
    const timeoutMs =
      options.timeoutMs ??
      this.config.get<number>('integrations.smartCaRequestTimeoutMs', 15_000);
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    const headers = new Headers(init.headers);
    if (options.correlationId) {
      headers.set('X-Correlation-ID', options.correlationId);
    }

    try {
      const response = await fetch(url, {
        ...init,
        headers,
        signal: controller.signal,
      });
      const payload = await this.readJson(response);
      if (!response.ok) {
        throw new SmartCaHttpError(
          'HTTP',
          response.status,
          this.providerCode(payload),
          this.providerCodeDesc(payload),
        );
      }
      return payload as T;
    } catch (error) {
      if (error instanceof SmartCaHttpError) throw error;
      if (error instanceof Error && error.name === 'AbortError') {
        throw new SmartCaHttpError('TIMEOUT');
      }
      throw new SmartCaHttpError('NETWORK');
    } finally {
      clearTimeout(timer);
    }
  }

  private async readJson(response: Response): Promise<unknown> {
    try {
      return await response.json();
    } catch {
      throw new SmartCaHttpError('INVALID_RESPONSE', response.status);
    }
  }

  private providerCode(payload: unknown): number | string | undefined {
    if (!this.isRecord(payload)) return undefined;
    const value = payload.code ?? payload.error;
    return typeof value === 'number' || typeof value === 'string'
      ? value
      : undefined;
  }

  private providerCodeDesc(payload: unknown): string | undefined {
    if (!this.isRecord(payload)) return undefined;
    const value = payload.codeDesc ?? payload.error_description;
    return typeof value === 'string' ? value : undefined;
  }

  private isRecord(value: unknown): value is Record<string, unknown> {
    return Boolean(value) && typeof value === 'object' && !Array.isArray(value);
  }

  private required(key: string): string {
    const value = this.config.get<string>(key);
    if (!value) throw new SmartCaHttpError('INVALID_RESPONSE');
    return value;
  }
}
