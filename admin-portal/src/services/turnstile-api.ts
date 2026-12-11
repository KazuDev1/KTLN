import { transportRequest } from "@/services/api-transport";

export type TurnstileWidgetMode = "managed" | "non-interactive" | "invisible";
export type TurnstileTheme = "auto" | "light" | "dark";
export type TurnstileSize = "normal" | "compact" | "flexible";
export type TurnstileLanguage = "auto" | "vi" | "en";
export type TurnstileFailurePolicy = "fail_closed" | "fail_open_on_outage";

export interface TurnstileEnabledActions {
  login: boolean;
  register: boolean;
  forgotPassword: boolean;
  sendOtp: boolean;
}

export interface PublicTurnstileConfig {
  enabled: boolean;
  siteKey: string;
  widgetMode: TurnstileWidgetMode;
  theme: TurnstileTheme;
  size: TurnstileSize;
  language: TurnstileLanguage;
  failurePolicy?: TurnstileFailurePolicy;
  enabledActions: TurnstileEnabledActions;
}

export interface AdminTurnstileConfig extends PublicTurnstileConfig {
  hasSecretKey: boolean;
  maskedSecretKey: string;
  verificationTimeoutMs: number;
  isTestKeys: boolean;
  environment: string;
  updatedAt: string | null;
  updatedBy: string | null;
}

export interface UpdateTurnstileConfigPayload {
  enabled?: boolean;
  siteKey?: string;
  secretKey?: string;
  widgetMode?: TurnstileWidgetMode;
  theme?: TurnstileTheme;
  size?: TurnstileSize;
  language?: TurnstileLanguage;
  failurePolicy?: TurnstileFailurePolicy;
  verificationTimeoutMs?: number;
  enabledActions?: Partial<TurnstileEnabledActions>;
}

export interface TurnstileTestResult {
  ok: boolean;
  bypassed?: boolean;
  latencyMs: number;
  hostname?: string;
  action?: string;
  challengeTs?: string;
  errorCodes?: string[];
  message: string;
}

export const CLOUDFLARE_TURNSTILE_TEST_SITE_KEY = "1x00000000000000000000AA";
export const CLOUDFLARE_TURNSTILE_TEST_SECRET_KEY =
  "1x0000000000000000000000000000000AA";

export function getPublicTurnstileConfig() {
  return transportRequest<PublicTurnstileConfig>(
    "/api/v1/security/turnstile/config",
    { method: "GET", cache: "no-store" },
  );
}

export function getAdminTurnstileSettings(accessToken: string) {
  return transportRequest<AdminTurnstileConfig>(
    "/api/v1/staff/security/turnstile/settings",
    { accessToken, method: "GET", cache: "no-store" },
  );
}

export function updateAdminTurnstileSettings(
  accessToken: string,
  payload: UpdateTurnstileConfigPayload,
) {
  return transportRequest<AdminTurnstileConfig>(
    "/api/v1/staff/security/turnstile/settings",
    {
      accessToken,
      method: "PUT",
      body: JSON.stringify(payload),
    },
  );
}

export function testAdminTurnstileSettings(
  accessToken: string,
  payload: {
    siteKey?: string;
    secretKey?: string;
    token?: string;
    timeoutMs?: number;
  },
) {
  return transportRequest<TurnstileTestResult>(
    "/api/v1/staff/security/turnstile/test",
    {
      accessToken,
      method: "POST",
      body: JSON.stringify(payload),
    },
  );
}
