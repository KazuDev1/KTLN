import { getApiBaseUrl, requiresHttpsApi } from '@/services/api/api-base-url';

export function trustedBrowserUrl(value: string, purpose: 'smart-ca' | 'document'): string {
  try {
    const url = new URL(value);
    const configuredOrigin = purpose === 'smart-ca'
      ? process.env.EXPO_PUBLIC_SMART_CA_ORIGIN
      : process.env.EXPO_PUBLIC_DOCUMENT_ORIGIN;
    const trustedOrigin = new URL(configuredOrigin || getApiBaseUrl()).origin;

    if (
      url.origin === trustedOrigin && !url.username && !url.password &&
      (url.protocol === 'https:' || (url.protocol === 'http:' && !requiresHttpsApi()))
    ) {
      // Keep the original encoding for presigned document URLs.
      return value;
    }
  } catch {
    // Invalid URLs and origin configuration both fail closed.
  }
  throw new Error('Địa chỉ mở trong trình duyệt không hợp lệ.');
}
