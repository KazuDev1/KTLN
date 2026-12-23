import { useAuthStore } from '@/features/auth/stores/auth.store';
import { getApiBaseUrl } from '@/services/api/api-base-url';
import { buildRequestKey, createInFlightGuard, isMutatingMethod, isNoReplayPath } from '@/services/api/no-replay';
import { secureTokenStorage } from '@/services/storage/secure-token-storage';
import { trackOtaOperation } from '@/services/updates/ota-activity';

type ApiEnvelope<T> = {
  data?: T;
  error?: { code?: string } | string;
  success?: boolean;
};

type RefreshResponse = {
  accessToken: string;
  refreshToken: string;
};

let refreshInFlight: { revision: number; result: Promise<string | null> } | null = null;
const financialMutationGuard = createInFlightGuard();

function isFormDataBody(body: BodyInit | null | undefined): body is FormData {
  if (!body || typeof FormData === 'undefined') return false;
  const candidate = body as unknown as {
    _parts?: unknown;
    append?: unknown;
    getParts?: unknown;
  };
  // React Native FormData can fail instanceof checks after Fast Refresh.
  return body instanceof FormData ||
    typeof candidate.getParts === 'function' ||
    Array.isArray(candidate._parts) ||
    (typeof candidate.append === 'function' && Object.prototype.toString.call(body) === '[object FormData]');
}

async function refreshAccessToken(refreshToken: string, revision: number): Promise<string | null> {

  const response = await fetch(`${getApiBaseUrl()}/api/v1/auth/refresh`, {
    body: JSON.stringify({ refreshToken }),
    headers: { 'Content-Type': 'application/json' },
    method: 'POST',
  });
  const envelope = (await response.json().catch(() => ({}))) as ApiEnvelope<RefreshResponse>;
  const data = (envelope.data ?? envelope) as RefreshResponse;
  if (response.status === 401 || response.status === 403) return null;
  if (!response.ok || envelope.success === false || !data.accessToken || !data.refreshToken) {
    throw new Error('TOKEN_REFRESH_FAILED');
  }

  const updated = await secureTokenStorage.updateTokens(data.accessToken, data.refreshToken, revision);
  return updated ? data.accessToken : null;
}

function sharedRefresh(refreshToken: string, revision: number): Promise<string | null> {
  if (refreshInFlight?.revision === revision) return refreshInFlight.result;

  const result = refreshAccessToken(refreshToken, revision).finally(() => {
    if (refreshInFlight?.result === result) refreshInFlight = null;
  });
  refreshInFlight = { revision, result };
  return result;
}

/**
 * Executes an authenticated API request. A 401 triggers exactly one shared
 * refresh-token rotation, then retries the original request with the new bearer.
 */
export async function authenticatedRequest(
  path: string,
  init: RequestInit = {},
): Promise<Response> {
  const execute = () =>
    trackOtaOperation(async () => {
      const send = async (accessToken: string | null) => {
        const formData = isFormDataBody(init.body);
        const url = `${getApiBaseUrl()}${path}`;
        const response = await fetch(url, {
          ...init,
          headers: {
            Accept: 'application/json',
            ...(init.body && !formData ? { 'Content-Type': 'application/json' } : {}),
            ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
            ...init.headers,
          },
        });

        return response;
      };

      const revision = secureTokenStorage.getSessionRevision();
      const session = await secureTokenStorage.getSession();
      const isCurrent = () => revision === secureTokenStorage.getSessionRevision();
      if (!isCurrent()) throw new Error('AUTH_SESSION_CHANGED');

      const firstResponse = await send(session?.accessToken ?? null);
      if (!isCurrent()) throw new Error('AUTH_SESSION_CHANGED');
      if (firstResponse.status !== 401 || !session) return firstResponse;
      const envelope = await firstResponse.clone().json().catch(() => null) as ApiEnvelope<unknown> | null;
      const code = typeof envelope?.error === 'string' ? envelope.error : envelope?.error?.code;
      if (code && code !== 'AUTH_TOKEN_INVALID') return firstResponse;

      const latest = await secureTokenStorage.getSession();
      if (!isCurrent()) throw new Error('AUTH_SESSION_CHANGED');
      const refreshedAccessToken = latest && latest.accessToken !== session.accessToken
        ? latest.accessToken
        : await sharedRefresh(session.refreshToken, revision);

      if (!isCurrent()) throw new Error('AUTH_SESSION_CHANGED');
      if (!refreshedAccessToken) {
        const clearing = secureTokenStorage.clearSession();
        useAuthStore.getState().clearSession();
        await clearing;
        return firstResponse;
      }

      const response = await send(refreshedAccessToken);
      if (!isCurrent()) throw new Error('AUTH_SESSION_CHANGED');
      return response;
    });

  if (isMutatingMethod(init.method) && isNoReplayPath(path)) {
    return financialMutationGuard.run(buildRequestKey(init.method, path, init.body), execute);
  }
  return execute();
}
