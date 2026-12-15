import {clearChatStorage} from "@/features/ai-chat/ai-chat-storage";
import type { AuthSession } from "@/types/auth";
import { browserTokenStorage } from "./token-storage";

type SessionListener = (session: AuthSession | null) => void;

const listeners = new Set<SessionListener>();
let sessionRevision = 0;

export function getAuthSession() {
  return browserTokenStorage.get();
}

export function getAuthSessionRevision() {
  return sessionRevision;
}

export function isAccessTokenExpired(accessToken: string) {
  try {
    const encodedPayload = accessToken.split(".")[1];
    if (!encodedPayload) return true;

    const normalizedPayload = encodedPayload
      .replace(/-/g, "+")
      .replace(/_/g, "/");
    const paddedPayload = normalizedPayload.padEnd(
      normalizedPayload.length + ((4 - (normalizedPayload.length % 4)) % 4),
      "=",
    );
    const payload = JSON.parse(window.atob(paddedPayload)) as { exp?: unknown };

    return typeof payload.exp !== "number" || payload.exp * 1000 <= Date.now();
  } catch {
    return true;
  }
}

export function setAuthSession(session: AuthSession, remember: boolean) {
  browserTokenStorage.set(session, remember);
  publishAuthSession(session);
}

export function publishAuthSession(session: AuthSession | null) {
  sessionRevision += 1;
  notify(session);
}

export function clearAuthSession() {
  clearChatStorage();
  browserTokenStorage.clear();
  publishAuthSession(null);
}

export function subscribeAuthSession(listener: SessionListener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function notify(session: AuthSession | null) {
  listeners.forEach((listener) => listener(session));
}
