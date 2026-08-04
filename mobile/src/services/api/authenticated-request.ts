import { secureTokenStorage } from '@/services/storage/secure-token-storage';

type ApiEnvelope<T> = {
  data?: T;
  error?: { code?: string } | string;
  success?: boolean;
};

type RefreshResponse = {
  accessToken: string;
  refreshToken: string;
};

let refreshInFlight: Promise<string | null> | null = null;

function apiBaseUrl(): string {
  const value = process.env.EXPO_PUBLIC_API_BASE_URL?.replace(/\/$/, '');
  if (!value) throw new Error('API_BASE_URL_MISSING');
  return value;
}

async function refreshAccessToken(): Promise<string | null> {
  const refreshToken = await secureTokenStorage.getRefreshToken();
  if (!refreshToken) return null;

  const response = await fetch(`${apiBaseUrl()}/api/v1/auth/refresh`, {
    body: JSON.stringify({ refreshToken }),
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  });
  const envelope = (await response.json().catch(() => ({}))) as ApiEnvelope<RefreshResponse>;
  const data = (envelope.data ?? envelope) as RefreshResponse;
  if (!response.ok || envelope.success === false || !data.accessToken || !data.refreshToken) {
    return null;
  }

  await secureTokenStorage.updateTokens(data.accessToken, data.refreshToken);
  return data.accessToken;
}

async function sharedRefresh(): Promise<string | null> {
  if (!refreshInFlight) {
    refreshInFlight = refreshAccessToken().finally(() => {
      refreshInFlight = null;
    });
  }
  return refreshInFlight;
}

/**
 * Executes an authenticated P2P API request. A 401 triggers exactly one shared
 * refresh-token rotation, then retries the original request with the new bearer.
 */
export async function authenticatedRequest(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const send = async (accessToken: string | null) => {
    const isFormData =
      typeof FormData !== 'undefined' && init.body instanceof FormData;
    return fetch(`${apiBaseUrl()}${path}`, {
      ...init,
      headers: {
        Accept: 'application/json',
        ...(init.body && !isFormData ? { 'Content-Type': 'application/json' } : {}),
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        ...init.headers,
      },
    });
  };

  const firstResponse = await send(await secureTokenStorage.getAccessToken());
  if (firstResponse.status !== 401) return firstResponse;

  const refreshedAccessToken = await sharedRefresh();
  if (!refreshedAccessToken) {
    await secureTokenStorage.clearSession();
    return firstResponse;
  }

  return send(refreshedAccessToken);
}
