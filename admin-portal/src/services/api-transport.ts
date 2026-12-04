import type { ApiEnvelope, ApiErrorEnvelope } from "@/types/auth";

export interface ApiError {
  code?: string;
  message: string;
  status: number;
}

export interface ApiTransportOptions extends RequestInit {
  accessToken?: string;
}

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;

export function getApiBaseUrl() {
  if (!apiBaseUrl) {
    throw new Error("NEXT_PUBLIC_API_BASE_URL is not configured");
  }

  return apiBaseUrl.replace(/\/$/, "");
}

export async function transportRequest<T>(
  path: string,
  options: ApiTransportOptions = {},
  parseResponse?: (response: Response) => Promise<T>,
): Promise<T> {
  const { accessToken, ...requestOptions } = options;
  const headers = new Headers(requestOptions.headers);

  headers.set("Content-Type", "application/json");

  if (accessToken) {
    headers.set("Authorization", `Bearer ${accessToken}`);
  }
  if (/^\/api\/v1\/staff\/auth\/(refresh|logout)(?:\/|$)/.test(path)) {
    headers.set("X-P2P-CSRF", "1");
  }

  let response: Response;

  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, {
      ...requestOptions,
      credentials: requestOptions.credentials ?? "include",
      headers,
    });
  } catch {
    throw {
      message: "Network request failed",
      status: 0,
    } satisfies ApiError;
  }

  if (!response.ok) {
    const errorBody = (await response.json().catch(() => null)) as
      | ApiErrorEnvelope
      | null;
    const errorMessage = errorBody?.error?.message;

    throw {
      code: errorBody?.error?.code,
      message:
        typeof errorMessage === "string"
          ? errorMessage
          : Array.isArray(errorMessage)
            ? errorMessage.join(", ")
            : response.statusText || "Request failed",
      status: response.status,
    } satisfies ApiError;
  }

  if (parseResponse) return parseResponse(response);
  const body = (await response.json()) as ApiEnvelope<T>;

  return body.data;
}
