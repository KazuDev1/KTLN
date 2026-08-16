import {
  AlertCircle,
  CheckCircle2,
  Clock3,
  Info,
  ShieldAlert,
  WifiOff,
} from "lucide-react";
import { toast } from "sonner";

interface ToastPayload {
  description?: string;
  title: string;
}

export interface LoginToastMessages {
  forbiddenDescription: string;
  forbiddenTitle: string;
  invalidDescription: string;
  invalidTitle: string;
  networkDescription: string;
  networkTitle: string;
  sessionExpiredDescription: string;
  sessionExpiredTitle: string;
}

function showToast(
  variant: "error" | "info" | "success" | "warning",
  { description, title }: ToastPayload,
) {
  const iconClassName =
    variant === "success"
      ? "h-4 w-4 text-success"
      : variant === "warning"
        ? "h-4 w-4 text-warning"
        : variant === "info"
          ? "h-4 w-4 text-info"
          : "h-4 w-4 text-destructive";

  const icon =
    variant === "success" ? (
      <CheckCircle2 className={iconClassName} />
    ) : variant === "warning" ? (
      <ShieldAlert className={iconClassName} />
    ) : variant === "info" ? (
      <Info className={iconClassName} />
    ) : (
      <AlertCircle className={iconClassName} />
    );

  return toast(title, {
    description,
    icon,
  });
}

export const appToast = {
  error: (payload: ToastPayload) => showToast("error", payload),
  info: (payload: ToastPayload) => showToast("info", payload),
  network: (payload: ToastPayload) =>
    toast(payload.title, {
      description: payload.description,
      icon: <WifiOff className="h-4 w-4 text-info" />,
    }),
  sessionExpired: (payload: ToastPayload) =>
    toast(payload.title, {
      description: payload.description,
      icon: <Clock3 className="h-4 w-4 text-warning" />,
    }),
  success: (payload: ToastPayload) => showToast("success", payload),
  warning: (payload: ToastPayload) => showToast("warning", payload),
};

export function showLoginErrorToast(
  message: string,
  messages: LoginToastMessages,
) {
  const normalizedMessage = message.toLowerCase();

  if (
    normalizedMessage.includes("connect") ||
    normalizedMessage.includes("connection") ||
    normalizedMessage.includes("kết nối") ||
    normalizedMessage.includes("network") ||
    normalizedMessage.includes("api") ||
    normalizedMessage.includes("server")
  ) {
    appToast.network({
      description: messages.networkDescription,
      title: messages.networkTitle,
    });
    return;
  }

  if (
    normalizedMessage.includes("access") ||
    normalizedMessage.includes("forbidden") ||
    normalizedMessage.includes("permission") ||
    normalizedMessage.includes("quyền")
  ) {
    appToast.warning({
      description: messages.forbiddenDescription,
      title: messages.forbiddenTitle,
    });
    return;
  }

  if (
    normalizedMessage.includes("expired") ||
    normalizedMessage.includes("hết hạn")
  ) {
    appToast.sessionExpired({
      description: messages.sessionExpiredDescription,
      title: messages.sessionExpiredTitle,
    });
    return;
  }

  appToast.error({
    description: messages.invalidDescription,
    title: messages.invalidTitle,
  });
}
