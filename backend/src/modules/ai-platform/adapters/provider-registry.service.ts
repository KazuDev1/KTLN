import { Injectable } from '@nestjs/common';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import type { AiAdapterType, AiProviderAdapter } from '../ai-platform.types';
import { CloudflareProviderAdapter } from './cloudflare-provider.adapter';
import { GeminiProviderAdapter } from './gemini-provider.adapter';
import { OpenAiCompatibleProviderAdapter } from './openai-compatible-provider.adapter';

@Injectable()
export class ProviderRegistryService {
  private readonly adapters = new Map<AiAdapterType, AiProviderAdapter>();

  constructor(
    gemini: GeminiProviderAdapter,
    cloudflare: CloudflareProviderAdapter,
    openAiCompatible: OpenAiCompatibleProviderAdapter,
  ) {
    this.register(gemini);
    this.register(cloudflare);
    this.register(openAiCompatible);
  }

  register(adapter: AiProviderAdapter): void {
    this.adapters.set(adapter.adapterType, adapter);
  }

  getAdapter(adapterType: AiAdapterType): AiProviderAdapter {
    const adapter = this.adapters.get(adapterType);
    if (!adapter) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: `Loại adapter AI "${adapterType}" chưa được đăng ký trong hệ thống.`,
      });
    }
    return adapter;
  }

  listSupportedTypes(): AiAdapterType[] {
    return Array.from(this.adapters.keys());
  }
}
