export type TurnstileWidgetMode = 'managed' | 'non-interactive' | 'invisible';
export type TurnstileTheme = 'auto' | 'light' | 'dark';
export type TurnstileSize = 'normal' | 'compact' | 'flexible';
export type TurnstileLanguage = 'auto' | 'vi' | 'en';
export type TurnstileFailurePolicy = 'fail_closed' | 'fail_open_on_outage';
export type TurnstileActionKey =
  'login' | 'register' | 'forgotPassword' | 'sendOtp';

export interface TurnstileEnabledActions {
  login: boolean;
  register: boolean;
  forgotPassword: boolean;
  sendOtp: boolean;
}

export interface StoredTurnstileConfig {
  enabled: boolean;
  siteKey: string;
  encryptedSecretKey: string;
  maskedSecretKey: string;
  widgetMode: TurnstileWidgetMode;
  theme: TurnstileTheme;
  size: TurnstileSize;
  language: TurnstileLanguage;
  failurePolicy: TurnstileFailurePolicy;
  verificationTimeoutMs: number;
  enabledActions: TurnstileEnabledActions;
}

export interface PublicTurnstileConfig {
  enabled: boolean;
  siteKey: string;
  widgetMode: TurnstileWidgetMode;
  theme: TurnstileTheme;
  size: TurnstileSize;
  language: TurnstileLanguage;
  failurePolicy: TurnstileFailurePolicy;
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

export interface UpdateTurnstileConfigInput {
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

export interface TurnstileVerifyResult {
  ok: boolean;
  bypassed?: boolean;
  latencyMs: number;
  hostname?: string;
  action?: string;
  challengeTs?: string;
  errorCodes?: string[];
  message: string;
}

export const TURNSTILE_SITEVERIFY_URL =
  'https://challenges.cloudflare.com/turnstile/v0/siteverify';

export const TURNSTILE_MAX_TOKEN_AGE_SECONDS = 300;
export const DEFAULT_TURNSTILE_TIMEOUT_MS = 6_000;

export const CLOUDFLARE_TEST_SITE_KEYS = new Set([
  '1x00000000000000000000AA',
  '2x00000000000000000000AB',
  '1x00000000000000000000BB',
  '2x00000000000000000000BB',
  '3x00000000000000000000FF',
]);

export const CLOUDFLARE_TEST_SECRET_KEYS = new Set([
  '1x0000000000000000000000000000000AA',
  '2x0000000000000000000000000000000AA',
  '3x0000000000000000000000000000000AA',
]);

export const DEFAULT_STORED_TURNSTILE_CONFIG: StoredTurnstileConfig = {
  enabled: false,
  siteKey: '',
  encryptedSecretKey: '',
  maskedSecretKey: '',
  widgetMode: 'managed',
  theme: 'auto',
  size: 'flexible',
  language: 'auto',
  failurePolicy: 'fail_open_on_outage',
  verificationTimeoutMs: DEFAULT_TURNSTILE_TIMEOUT_MS,
  enabledActions: {
    login: true,
    register: true,
    forgotPassword: true,
    sendOtp: true,
  },
};

export function maskTurnstileSecret(secret: string): string {
  const trimmed = secret.trim();
  if (!trimmed) return '';
  if (trimmed.length <= 10) return '****';
  return `${trimmed.slice(0, 6)}...${trimmed.slice(-4)}`;
}

export function isCloudflareTestSiteKey(siteKey?: string | null): boolean {
  return Boolean(siteKey && CLOUDFLARE_TEST_SITE_KEYS.has(siteKey.trim()));
}

export function isCloudflareTestSecretKey(secretKey?: string | null): boolean {
  return Boolean(
    secretKey && CLOUDFLARE_TEST_SECRET_KEYS.has(secretKey.trim()),
  );
}

export function mapTurnstileErrorCodesToMessage(codes: string[]): string {
  if (codes.includes('timeout-or-duplicate')) {
    return 'Token Cloudflare Turnstile đã hết hạn (quá 300s) hoặc đã được sử dụng. Vui lòng xác minh lại.';
  }
  if (
    codes.includes('invalid-input-secret') ||
    codes.includes('missing-input-secret')
  ) {
    return 'Secret Key Cloudflare Turnstile không hợp lệ trên máy chủ.';
  }
  if (
    codes.includes('invalid-input-response') ||
    codes.includes('missing-input-response')
  ) {
    return 'Token Cloudflare Turnstile không hợp lệ hoặc bị thiếu.';
  }
  if (codes.includes('bad-request')) {
    return 'Yêu cầu xác minh Cloudflare Turnstile không đúng định dạng.';
  }
  if (codes.includes('internal-error')) {
    return 'Dịch vụ Cloudflare Turnstile đang gặp sự cố tạm thời. Vui lòng thử lại.';
  }
  return 'Xác minh bảo mật Cloudflare Turnstile thất bại. Vui lòng thử lại.';
}
