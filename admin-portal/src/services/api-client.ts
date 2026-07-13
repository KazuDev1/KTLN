import type { ApiEnvelope, ApiErrorEnvelope } from "@/types/auth";

export interface ApiError {
  code?: string;
  message: string;
  status: number;
}

export interface ApiRequestOptions extends RequestInit {
  accessToken?: string;
}

const apiBaseUrl = process.env.NEXT_PUBLIC_API_BASE_URL;

export function getApiBaseUrl() {
  if (!apiBaseUrl) {
    throw new Error("NEXT_PUBLIC_API_BASE_URL is not configured");
  }

  return apiBaseUrl.replace(/\/$/, "");
}

export async function apiRequest<T>(
  path: string,
  options: ApiRequestOptions = {},
): Promise<T> {
  const headers = new Headers(options.headers);

  headers.set("Content-Type", "application/json");

  if (options.accessToken) {
    headers.set("Authorization", `Bearer ${options.accessToken}`);
  }

  let response: Response;

  try {
    response = await fetch(`${getApiBaseUrl()}${path}`, {
      ...options,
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

    throw {
      code: errorBody?.error.code,
      message:
        typeof errorBody?.error.message === "string"
          ? errorBody.error.message
          : response.statusText || "Request failed",
      status: response.status,
    } satisfies ApiError;
  }

  const body = (await response.json()) as ApiEnvelope<T>;

  return body.data;
}
