import {
  type ApiError,
  type ApiTransportOptions,
  transportRequest,
} from "./api-transport";
import { refreshStaffSession } from "@/features/auth/services/refresh-manager";
import {
  clearAuthSession,
  getAuthSession,
} from "@/features/auth/services/auth-session";

export type { ApiError, ApiTransportOptions } from "./api-transport";
export { getApiBaseUrl } from "./api-transport";

export interface ApiRequestOptions extends ApiTransportOptions {
  /** Internal escape hatch for the single retry performed after refresh. */
  retryAuth?: boolean;
}

function isStaffAuthEndpoint(path: string) {
  return /^\/api\/v1\/staff\/auth\/(login|refresh|logout)(?:\/|$)/.test(path);
}

async function requestWithToken<T>(
  path: string,
  options: ApiRequestOptions,
  accessToken?: string,
  parseResponse?: (response: Response) => Promise<T>,
) {
  const transportOptions = { ...options };
  delete transportOptions.retryAuth;
  const headers = new Headers(transportOptions.headers);

  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  } else {
    headers.delete("Authorization");
  }

  return transportRequest<T>(path, {
    ...transportOptions,
    headers,
  }, parseResponse);
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
  parseResponse?: (response: Response) => Promise<T>,
): Promise<T> {
  const storedAccessToken = getAuthSession()?.accessToken;
  const accessToken = storedAccessToken ?? options.accessToken;

  try {
    return await requestWithToken<T>(path, options, accessToken, parseResponse);
  } catch (caughtError) {
    const error = caughtError as ApiError;
    const shouldRefresh =
      error.status === 401 &&
      !options.retryAuth &&
      !isStaffAuthEndpoint(path);

    if (!shouldRefresh) {
      throw caughtError;
    }

    const refreshedSession = await refreshStaffSession();
    if (!refreshedSession) {
      throw caughtError;
    }

    try {
      return await requestWithToken<T>(
        path,
        { ...options, retryAuth: true },
        refreshedSession.accessToken,
        parseResponse,
      );
    } catch (retryError) {
      if ((retryError as ApiError).status === 401) {
        clearAuthSession();
      }
      throw retryError;
    }
  }
}
