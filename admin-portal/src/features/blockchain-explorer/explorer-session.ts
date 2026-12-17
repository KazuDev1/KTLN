import { transportRequest } from "@/services/api-transport";

export type ExplorerSession = {
  accessToken: string;
  refreshToken: string;
  userName?: string | null;
  userPhone?: string | null;
};

type RefreshResponse = {
  accessToken: string;
  refreshToken: string;
  user?: {
    fullName?: string | null;
    phoneNumber?: string | null;
  } | null;
};

const STORAGE_KEY = "pera.blockchain-explorer.session.v1";
const REMEMBERED_PHONE_KEY = "pera.blockchain-explorer.remembered-phone.v1";
const inFlightRefreshes = new Map<string, Promise<ExplorerSession>>();

export function readExplorerSession(): ExplorerSession | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.sessionStorage.getItem(STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as unknown;
    if (!parsed || typeof parsed !== "object") {
      window.sessionStorage.removeItem(STORAGE_KEY);
      return null;
    }
    const candidate = parsed as Record<string, unknown>;
    if (
      typeof candidate.accessToken !== "string" ||
      candidate.accessToken.length === 0 ||
      typeof candidate.refreshToken !== "string" ||
      candidate.refreshToken.length === 0
    ) {
      window.sessionStorage.removeItem(STORAGE_KEY);
      return null;
    }
    return {
      accessToken: candidate.accessToken,
      refreshToken: candidate.refreshToken,
      userName:
        typeof candidate.userName === "string" ? candidate.userName : null,
      userPhone:
        typeof candidate.userPhone === "string" ? candidate.userPhone : null,
    };
  } catch {
    try {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } catch {
      // Ignore storage access errors in restricted browser contexts.
    }
    return null;
  }
}

export function saveExplorerSession(session: ExplorerSession | null): void {
  if (typeof window === "undefined") return;
  try {
    if (!session) {
      window.sessionStorage.removeItem(STORAGE_KEY);
    } else {
      window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    }
  } catch {
    // Ignore storage quota/security errors so explorer stays usable.
  }
}

export function readRememberedPhone(): string {
  if (typeof window === "undefined") return "";
  try {
    const raw = window.localStorage.getItem(REMEMBERED_PHONE_KEY);
    if (!raw) return "";
    const trimmed = raw.trim();
    if (!trimmed || trimmed.length > 32) {
      window.localStorage.removeItem(REMEMBERED_PHONE_KEY);
      return "";
    }
    return trimmed;
  } catch {
    return "";
  }
}

export function saveRememberedPhone(phone: string | null): void {
  if (typeof window === "undefined") return;
  try {
    const trimmed = (phone ?? "").trim();
    if (!trimmed) {
      window.localStorage.removeItem(REMEMBERED_PHONE_KEY);
    } else {
      window.localStorage.setItem(REMEMBERED_PHONE_KEY, trimmed);
    }
  } catch {
    // Ignore storage quota/security errors so explorer stays usable.
  }
}

export function refreshExplorerSession(
  refreshToken: string,
  previous?: ExplorerSession | null,
): Promise<ExplorerSession> {
  const existing = inFlightRefreshes.get(refreshToken);
  if (existing) return existing;

  const pending = transportRequest<RefreshResponse>("/api/v1/auth/refresh", {
    method: "POST",
    credentials: "omit",
    body: JSON.stringify({ refreshToken }),
  })
    .then((result) => {
      if (
        !result ||
        typeof result.accessToken !== "string" ||
        result.accessToken.length === 0 ||
        typeof result.refreshToken !== "string" ||
        result.refreshToken.length === 0
      ) {
        throw new Error("Invalid refresh response");
      }
      return {
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
        userName: result.user?.fullName ?? previous?.userName ?? null,
        userPhone: result.user?.phoneNumber ?? previous?.userPhone ?? null,
      };
    })
    .finally(() => {
      inFlightRefreshes.delete(refreshToken);
    });

  inFlightRefreshes.set(refreshToken, pending);
  return pending;
}
