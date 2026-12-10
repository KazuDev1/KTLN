export type AuthUiErrorCode =
  | "api_unavailable"
  | "forbidden"
  | "inactive"
  | "invalid_credentials"
  | "network"
  | "server"
  | "session_expired"
  | "turnstile_failed"
  | "turnstile_required";

const fallbackMessages: Record<AuthUiErrorCode, string> = {
  api_unavailable:
    "Chưa cấu hình máy chủ API. Vui lòng kiểm tra NEXT_PUBLIC_API_BASE_URL.",
  forbidden: "Tài khoản này không được phép truy cập Admin Portal.",
  inactive: "Tài khoản của bạn hiện không thể đăng nhập.",
  invalid_credentials: "Email hoặc mật khẩu không chính xác.",
  network: "Không thể kết nối máy chủ. Vui lòng kiểm tra kết nối hoặc thử lại sau.",
  server: "Máy chủ đang gặp sự cố. Vui lòng thử lại sau.",
  session_expired: "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.",
  turnstile_failed:
    "Xác minh bảo mật Cloudflare Turnstile không hợp lệ hoặc đã hết hạn. Vui lòng thử lại.",
  turnstile_required:
    "Vui lòng hoàn tất xác minh Cloudflare Turnstile trước khi đăng nhập.",
};

export function mapAuthError(error: unknown): {
  code: AuthUiErrorCode;
  message: string;
} {
  if (error instanceof Error && error.message.includes("NEXT_PUBLIC_API_BASE_URL")) {
    return {
      code: "api_unavailable",
      message: fallbackMessages.api_unavailable,
    };
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
  ) {
    const serverMessage =
      "message" in error && typeof error.message === "string"
        ? error.message
        : undefined;
    if (error.code === "TURNSTILE_REQUIRED") {
      return {
        code: "turnstile_required",
        message: serverMessage || fallbackMessages.turnstile_required,
      };
    }
    if (error.code === "TURNSTILE_VERIFICATION_FAILED") {
      return {
        code: "turnstile_failed",
        message: serverMessage || fallbackMessages.turnstile_failed,
      };
    }
  }

  if (
    typeof error === "object" &&
    error !== null &&
    "status" in error &&
    typeof error.status === "number"
  ) {
    if (error.status === 401) {
      return {
        code: "invalid_credentials",
        message: fallbackMessages.invalid_credentials,
      };
    }

    if (error.status === 403) {
      return {
        code: "forbidden",
        message: fallbackMessages.forbidden,
      };
    }

    if (error.status >= 500) {
      return {
        code: "server",
        message: fallbackMessages.server,
      };
    }
  }

  return {
    code: "network",
    message: fallbackMessages.network,
  };
}
