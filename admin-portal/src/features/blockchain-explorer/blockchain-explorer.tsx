"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  Blocks,
  Check,
  Copy,
  Eye,
  EyeOff,
  Loader2,
  Search,
  ShieldCheck,
  Unplug,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  TurnstileWidget,
  type TurnstileWidgetStatus,
} from "@/components/security/turnstile-widget";
import { transportRequest, type ApiError } from "@/services/api-transport";
import {
  getPublicTurnstileConfig,
  type PublicTurnstileConfig,
} from "@/services/turnstile-api";
import {
  fetchMyExplorerLoans,
  type ExplorerLoanItem,
} from "./explorer-loans";
import {
  readExplorerSession,
  readRememberedPhone,
  refreshExplorerSession,
  saveExplorerSession,
  saveRememberedPhone,
  type ExplorerSession,
} from "./explorer-session";

type Overview = {
  technology: string;
  networkName: string | null;
  channel: string | null;
  chaincode: string | null;
  transactionCount: number | null;
  ledgerHeight: number | null;
  connection: string;
  observedAt: string;
};

type Evidence = {
  loanId: string;
  storedStatus: string;
  transactionId: string | null;
  eventId: string | null;
  blockNumber: string | null;
  recordedAt: string | null;
  applicationHash: string | null;
  channel: string | null;
  chaincode: string | null;
  verification: string;
  source: string;
  checkedAt: string;
};

type LoginResponse = {
  accessToken: string;
  refreshToken: string;
  user?: {
    fullName?: string | null;
    phoneNumber?: string | null;
  } | null;
};

type Session = ExplorerSession;

type ExplorerEpochRef = { current: { value: number } };
type ExplorerSessionRef = { current: Session | null };

type ExpiredSessionSetters = {
  setSession: (value: Session | null) => void;
  setSessionKey: (value: number) => void;
  setEvidence: (value: Evidence | null) => void;
  setBusy: (value: boolean) => void;
  setMyLoans: (value: ExplorerLoanItem[]) => void;
  setLoansError: (value: "forbidden" | "failed" | null) => void;
  setLoansLoadedForKey: (value: number) => void;
  setTurnstileToken: (value: string | null) => void;
  setMessage: (value: string) => void;
};

async function refreshActiveExplorerSession(
  attempted: Session,
  expectedEpoch: number,
  authEpoch: ExplorerEpochRef,
  sessionRef: ExplorerSessionRef,
  setSession: (value: Session | null) => void,
): Promise<Session | null> {
  if (authEpoch.current.value !== expectedEpoch) return null;
  if (
    sessionRef.current &&
    sessionRef.current.accessToken &&
    sessionRef.current.accessToken !== attempted.accessToken
  ) {
    return sessionRef.current;
  }
  if (typeof refreshExplorerSession !== "function" || !attempted.refreshToken) {
    return null;
  }
  try {
    const refreshed = await refreshExplorerSession(
      attempted.refreshToken,
      attempted,
    );
    if (authEpoch.current.value !== expectedEpoch) return null;
    sessionRef.current = refreshed;
    if (typeof saveExplorerSession === "function") {
      saveExplorerSession(refreshed);
    }
    setSession(refreshed);
    return refreshed;
  } catch {
    return null;
  }
}

function clearExpiredExplorerSession(
  expectedEpoch: number,
  authEpoch: ExplorerEpochRef,
  sessionRef: ExplorerSessionRef,
  setters: ExpiredSessionSetters,
) {
  if (authEpoch.current.value !== expectedEpoch) return;
  authEpoch.current.value++;
  sessionRef.current = null;
  if (typeof saveExplorerSession === "function") {
    saveExplorerSession(null);
  }
  setters.setSession(null);
  setters.setSessionKey(0);
  setters.setEvidence(null);
  setters.setBusy(false);
  setters.setMyLoans([]);
  setters.setLoansError(null);
  setters.setLoansLoadedForKey(0);
  setters.setTurnstileToken(null);
  setters.setMessage("Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại.");
}

const flowSteps = [
  "Gửi hồ sơ đã ký trên PERA",
  "Backend chuẩn hóa và băm SHA-256",
  "Fabric Gateway chuyển lệnh an toàn",
  "Hyperledger Fabric chạy chaincode",
  "Đóng block và ghi vào ledger",
  "Lưu Transaction ID và số block",
  "Đọc lại ledger để đối chiếu xác minh",
];

const verificationLabels: Record<string, string> = {
  LEDGER_MATCH: "Hợp lệ · Đã xác minh trên Hyperledger Fabric",
  LEDGER_NOT_FOUND: "Không tìm thấy bằng chứng trên sổ cái",
  DISABLED: "Chưa bật kết nối Blockchain",
  UNAVAILABLE: "Tạm thời không kết nối được Gateway",
  MISMATCH: "Cảnh báo · Bằng chứng đối chiếu không khớp",
  NOT_CHECKED: "Chưa xác minh được trên sổ cái",
};

const storedLabels: Record<string, string> = {
  CONFIRMED: "Đã ghi nhận",
  PENDING: "Đang chờ ghi",
  FAILED: "Ghi thất bại",
  SKIPPED: "Đã bỏ qua",
  NOT_RECORDED: "Chưa ghi nhận",
};

function formatDate(value: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return "—";
  return new Date(value).toLocaleString("vi-VN");
}

function formatAmount(raw: ExplorerLoanItem["amount"]) {
  if (raw == null) return "—";
  const value =
    typeof raw === "object" && "$numberDecimal" in raw
      ? Number(raw.$numberDecimal)
      : Number(raw);
  if (!Number.isFinite(value)) return "—";
  return `${new Intl.NumberFormat("vi-VN").format(value)} đ`;
}

function request<T>(path: string, accessToken?: string, signal?: AbortSignal) {
  return transportRequest<T>(`/api/v1/blockchain-explorer/${path}`, {
    accessToken,
    signal,
    cache: "no-store",
    credentials: "omit",
  });
}

export function BlockchainExplorer() {
  const [overview, setOverview] = useState<Overview | null>(null);
  const [overviewError, setOverviewError] = useState(false);
  const [session, setSession] = useState<Session | null>(null);
  const [phone, setPhone] = useState("");
  const [rememberPhone, setRememberPhone] = useState(false);
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [query, setQuery] = useState("");
  const [evidence, setEvidence] = useState<Evidence | null>(null);
  const [busy, setBusy] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [copiedField, setCopiedField] = useState<"tx" | "hash" | null>(null);
  const [myLoans, setMyLoans] = useState<ExplorerLoanItem[]>([]);
  const [loansError, setLoansError] = useState<"forbidden" | "failed" | null>(
    null,
  );
  const [loansLoadedForKey, setLoansLoadedForKey] = useState(0);
  const [sessionKey, setSessionKey] = useState(0);
  const [turnstileConfig, setTurnstileConfig] =
    useState<PublicTurnstileConfig | null>(null);
  const [turnstileToken, setTurnstileToken] = useState<string | null>(null);
  const [turnstileStatus, setTurnstileStatus] =
    useState<TurnstileWidgetStatus>("loading");
  const [turnstileResetSignal, setTurnstileResetSignal] = useState(0);
  const sequence = useRef({ value: 0 });
  const authEpoch = useRef({ value: 0 });
  const sessionRef = useRef<Session | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    const requests = sequence.current;
    const epochs = authEpoch.current;
    request<Overview>("overview", undefined, controller.signal)
      .then((result) => {
        if (!controller.signal.aborted) setOverview(result);
      })
      .catch(() => {
        if (!controller.signal.aborted) setOverviewError(true);
      });
    return () => {
      controller.abort();
      requests.value++;
      epochs.value++;
    };
  }, []);

  useEffect(() => {
    if (typeof getPublicTurnstileConfig !== "function") return;
    let cancelled = false;
    getPublicTurnstileConfig()
      .then((cfg) => {
        if (!cancelled) setTurnstileConfig(cfg);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    const canReadSession = typeof readExplorerSession === "function";
    const canReadPhone = typeof readRememberedPhone === "function";
    if (!canReadSession && !canReadPhone) return;
    let cancelled = false;
    const mountEpoch = authEpoch.current.value;
    void Promise.resolve().then(() => {
      if (cancelled) return;
      if (canReadPhone) {
        const savedPhone = readRememberedPhone();
        if (savedPhone) {
          setPhone(savedPhone);
          setRememberPhone(true);
        }
      }
      if (!canReadSession || authEpoch.current.value !== mountEpoch) return;
      const restored = readExplorerSession();
      if (!restored) return;
      const nextEpoch = ++authEpoch.current.value;
      sessionRef.current = restored;
      setSession(restored);
      setSessionKey(nextEpoch);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (!sessionKey || typeof fetchMyExplorerLoans !== "function") return;
    const activeSession = sessionRef.current;
    if (!activeSession) return;

    const controller = new AbortController();
    const epoch = authEpoch.current.value;

    async function loadLoans(currentSession: Session) {
      try {
        let result: { items: ExplorerLoanItem[] };
        try {
          result = await fetchMyExplorerLoans(
            currentSession.accessToken,
            controller.signal,
          );
        } catch (err) {
          if (controller.signal.aborted) return;
          if ((err as ApiError).status === 401) {
            const refreshed = await refreshActiveExplorerSession(
              currentSession,
              epoch,
              authEpoch,
              sessionRef,
              setSession,
            );
            if (controller.signal.aborted) return;
            if (!refreshed) {
              clearExpiredExplorerSession(epoch, authEpoch, sessionRef, {
                setSession,
                setSessionKey,
                setEvidence,
                setBusy,
                setMyLoans,
                setLoansError,
                setLoansLoadedForKey,
                setTurnstileToken,
                setMessage,
              });
              return;
            }
            result = await fetchMyExplorerLoans(
              refreshed.accessToken,
              controller.signal,
            );
          } else {
            throw err;
          }
        }

        if (controller.signal.aborted || authEpoch.current.value !== epoch) {
          return;
        }
        const sorted = [...(result.items ?? [])].sort((a, b) => {
          const aConfirmed = a.blockchainStatus === "CONFIRMED" ? 0 : 1;
          const bConfirmed = b.blockchainStatus === "CONFIRMED" ? 0 : 1;
          return aConfirmed - bConfirmed;
        });
        setMyLoans(sorted);
        setLoansError(null);
      } catch (err) {
        if (controller.signal.aborted || authEpoch.current.value !== epoch) {
          return;
        }
        const status = (err as ApiError).status;
        if (status === 401) {
          clearExpiredExplorerSession(epoch, authEpoch, sessionRef, {
            setSession,
            setSessionKey,
            setEvidence,
            setBusy,
            setMyLoans,
            setLoansError,
            setLoansLoadedForKey,
            setTurnstileToken,
            setMessage,
          });
          return;
        }
        setMyLoans([]);
        setLoansError(status === 403 ? "forbidden" : "failed");
      } finally {
        if (!controller.signal.aborted && authEpoch.current.value === epoch) {
          setLoansLoadedForKey(sessionKey);
        }
      }
    }

    void loadLoans(activeSession);
    return () => controller.abort();
  }, [sessionKey]);

  const turnstileActiveForLogin = Boolean(
    turnstileConfig?.enabled &&
      turnstileConfig.siteKey &&
      turnstileConfig.enabledActions.login,
  );

  const loansLoading = Boolean(
    session &&
      sessionKey > 0 &&
      loansLoadedForKey !== sessionKey &&
      typeof fetchMyExplorerLoans === "function",
  );

  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (
      turnstileActiveForLogin &&
      turnstileStatus !== "error" &&
      !turnstileToken
    ) {
      setMessage("Vui lòng hoàn tất xác minh bảo mật trước khi đăng nhập.");
      return;
    }
    const current = ++sequence.current.value;
    setLoginBusy(true);
    setMessage("");
    try {
      const result = await transportRequest<LoginResponse>(
        "/api/v1/auth/login",
        {
          method: "POST",
          credentials: "omit",
          body: JSON.stringify({
            phoneNumber: phone,
            password,
            ...(turnstileToken ? { turnstileToken } : {}),
          }),
        },
      );
      if (sequence.current.value !== current) return;
      const nextSession: Session = {
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
        userName: result.user?.fullName ?? null,
        userPhone: result.user?.phoneNumber ?? null,
      };
      const nextEpoch = ++authEpoch.current.value;
      sessionRef.current = nextSession;
      if (typeof saveExplorerSession === "function") {
        saveExplorerSession(nextSession);
      }
      setSession(nextSession);
      setSessionKey(nextEpoch);
      const savedPhone = (result.user?.phoneNumber ?? phone).trim();
      if (rememberPhone && savedPhone) {
        if (typeof saveRememberedPhone === "function") {
          saveRememberedPhone(savedPhone);
        }
        setPhone(savedPhone);
      } else {
        if (typeof saveRememberedPhone === "function") {
          saveRememberedPhone(null);
        }
        setPhone("");
      }
      setPassword("");
      setShowPassword(false);
      setTurnstileToken(null);
      setTurnstileResetSignal((n) => n + 1);
    } catch (error) {
      if (sequence.current.value !== current) return;
      const apiError = error as ApiError;
      if (turnstileActiveForLogin && turnstileToken) {
        setTurnstileToken(null);
        setTurnstileResetSignal((n) => n + 1);
      }
      if (
        apiError.code === "TURNSTILE_REQUIRED" ||
        apiError.code === "TURNSTILE_VERIFICATION_FAILED"
      ) {
        if (typeof getPublicTurnstileConfig === "function") {
          getPublicTurnstileConfig()
            .then((cfg) => setTurnstileConfig(cfg))
            .catch(() => undefined);
        }
        setMessage(
          apiError.message ||
            "Vui lòng hoàn tất xác minh bảo mật Cloudflare Turnstile.",
        );
        return;
      }
      setMessage(
        apiError.status === 429
          ? "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau."
          : "Chưa đăng nhập được. Kiểm tra số điện thoại, mật khẩu hoặc kết nối PERA.",
      );
    } finally {
      if (sequence.current.value === current) setLoginBusy(false);
    }
  }

  async function logout() {
    const previous = sessionRef.current ?? session;
    sequence.current.value++;
    authEpoch.current.value++;
    sessionRef.current = null;
    if (typeof saveExplorerSession === "function") {
      saveExplorerSession(null);
    }
    setSession(null);
    setSessionKey(0);
    setEvidence(null);
    setMessage("");
    setBusy(false);
    setQuery("");
    setShowPassword(false);
    setCopiedField(null);
    setMyLoans([]);
    setLoansError(null);
    setLoansLoadedForKey(0);
    setTurnstileToken(null);
    setTurnstileResetSignal((n) => n + 1);
    if (previous)
      await transportRequest("/api/v1/auth/logout", {
        method: "POST",
        credentials: "omit",
        body: JSON.stringify({ refreshToken: previous.refreshToken }),
      }).catch(() => undefined);
  }

  async function verifyQuery(rawQuery: string) {
    const activeSession = sessionRef.current ?? session;
    if (!activeSession) return;
    const current = ++sequence.current.value;
    const epoch = authEpoch.current.value;
    const path = `evidence?q=${encodeURIComponent(rawQuery.trim())}`;
    setBusy(true);
    setEvidence(null);
    setMessage("");
    setCopiedField(null);
    try {
      let result: Evidence;
      try {
        result = await request<Evidence>(path, activeSession.accessToken);
      } catch (error) {
        if (sequence.current.value !== current) return;
        if ((error as ApiError).status === 401) {
          const refreshed = await refreshActiveExplorerSession(
            activeSession,
            epoch,
            authEpoch,
            sessionRef,
            setSession,
          );
          if (sequence.current.value !== current) return;
          if (!refreshed) throw error;
          result = await request<Evidence>(path, refreshed.accessToken);
        } else {
          throw error;
        }
      }
      if (sequence.current.value === current && authEpoch.current.value === epoch) {
        setEvidence(result);
      }
    } catch (error) {
      if (sequence.current.value !== current) return;
      const status = (error as ApiError).status;
      if (status === 401) {
        clearExpiredExplorerSession(epoch, authEpoch, sessionRef, {
          setSession,
          setSessionKey,
          setEvidence,
          setBusy,
          setMyLoans,
          setLoansError,
          setLoansLoadedForKey,
          setTurnstileToken,
          setMessage,
        });
        return;
      }
      setMessage(
        status === 404
          ? "Không tìm thấy giao dịch hoặc hồ sơ trong phạm vi tài khoản của bạn."
          : status === 403
            ? "Tài khoản này không có quyền tra cứu hồ sơ."
            : status === 429
              ? "Bạn đã tra cứu quá nhiều lần. Vui lòng thử lại sau."
              : status === 400
                ? "Mã tra cứu không hợp lệ. Chỉ nhập chữ, số, dấu gạch ngang hoặc gạch dưới."
                : "Chưa thể tra cứu. Vui lòng kiểm tra kết nối và thử lại.",
      );
    } finally {
      if (sequence.current.value === current) setBusy(false);
    }
  }

  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    await verifyQuery(query);
  }

  async function copyText(field: "tx" | "hash", text: string) {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedField(field);
    } catch {
      setMessage("Chưa sao chép được. Bạn có thể bôi đen mã để sao chép.");
    }
  }

  const verified = evidence?.verification === "LEDGER_MATCH";
  const gatewayOnline = overview?.connection === "GATEWAY_REACHABLE";
  const connection = overviewError
    ? "Mất kết nối PERA"
    : !overview
      ? "Đang kiểm tra mạng…"
      : gatewayOnline
        ? "Fabric Gateway sẵn sàng"
        : overview.connection === "DISABLED"
          ? "Blockchain đang tắt"
          : "Gateway tạm mất kết nối";

  return (
    <div lang="vi" className="min-h-screen bg-muted/20 text-foreground">
      {!session ? (
        <main className="mx-auto flex min-h-screen max-w-md items-center justify-center px-5 py-10">
          <section
            aria-labelledby="explorer-login-title"
            className="w-full max-w-sm rounded-2xl border bg-card p-6 shadow-sm"
          >
            <div className="flex items-center gap-3">
              <span className="rounded-xl bg-primary p-2 text-primary-foreground">
                <Blocks className="size-5" />
              </span>
              <div>
                <h1
                  id="explorer-login-title"
                  className="text-lg font-semibold tracking-tight"
                >
                  PERA Explorer
                </h1>
                <p className="text-xs text-muted-foreground">
                  Đăng nhập để tra cứu bằng chứng Blockchain.
                </p>
              </div>
            </div>
            <form onSubmit={login} className="mt-6 space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="explorer-phone"
                  className="block text-sm font-medium"
                >
                  Số điện thoại
                </label>
                <Input
                  id="explorer-phone"
                  name="phoneNumber"
                  type="tel"
                  autoComplete="username"
                  inputMode="tel"
                  spellCheck={false}
                  autoCorrect="off"
                  autoCapitalize="none"
                  enterKeyHint="next"
                  placeholder="Nhập số điện thoại"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                  maxLength={32}
                />
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor="explorer-password"
                  className="block text-sm font-medium"
                >
                  Mật khẩu
                </label>
                <div className="relative">
                  <Input
                    id="explorer-password"
                    name="password"
                    type={showPassword ? "text" : "password"}
                    autoComplete="current-password"
                    enterKeyHint="done"
                    placeholder="Nhập mật khẩu"
                    className="pr-10"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    required
                    maxLength={256}
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword((prev) => !prev)}
                    aria-label={
                      showPassword ? "Ẩn mật khẩu" : "Hiện mật khẩu"
                    }
                    aria-pressed={showPassword}
                    className="absolute right-2.5 top-1/2 -translate-y-1/2 rounded-md p-1 text-muted-foreground transition-colors hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                  >
                    {showPassword ? (
                      <EyeOff className="size-4" />
                    ) : (
                      <Eye className="size-4" />
                    )}
                  </button>
                </div>
              </div>
              <label
                htmlFor="explorer-remember-phone"
                className="flex cursor-pointer select-none items-center gap-2 text-sm text-muted-foreground transition-colors hover:text-foreground"
              >
                <input
                  id="explorer-remember-phone"
                  name="rememberPhone"
                  type="checkbox"
                  checked={rememberPhone}
                  onChange={(e) => {
                    const checked = e.target.checked;
                    setRememberPhone(checked);
                    if (!checked && typeof saveRememberedPhone === "function") {
                      saveRememberedPhone(null);
                    }
                  }}
                  className="size-4 cursor-pointer rounded border-input accent-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
                />
                <span>Ghi nhớ số điện thoại</span>
              </label>
              {turnstileActiveForLogin && turnstileConfig && (
                <TurnstileWidget
                  enabled={turnstileActiveForLogin}
                  siteKey={turnstileConfig.siteKey}
                  theme={turnstileConfig.theme}
                  size={turnstileConfig.size}
                  language={turnstileConfig.language}
                  action="login"
                  resetSignal={turnstileResetSignal}
                  onTokenChange={setTurnstileToken}
                  onStatusChange={setTurnstileStatus}
                />
              )}
              {message && (
                <p
                  role="alert"
                  className="rounded-xl border border-destructive/30 bg-destructive/10 p-3 text-sm text-destructive"
                >
                  {message}
                </p>
              )}
              <Button type="submit" className="w-full" disabled={loginBusy}>
                {loginBusy && (
                  <Loader2 className="mr-2 size-4 animate-spin" />
                )}
                Đăng nhập
              </Button>
            </form>
          </section>
        </main>
      ) : (
        <>
          <header className="sticky top-0 z-10 border-b bg-card/90 backdrop-blur">
            <div className="mx-auto flex max-w-[1720px] flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6 lg:px-10">
              <div className="flex items-center gap-3">
                <a
                  href="/blockchain-explorer"
                  className="flex items-center gap-2.5"
                  aria-label="PERA Blockchain Explorer"
                >
                  <span className="rounded-lg bg-primary p-1.5 text-primary-foreground">
                    <Blocks className="size-4" />
                  </span>
                  <span className="font-semibold tracking-tight">
                    PERA Explorer
                  </span>
                </a>
                <span
                  role="status"
                  className="inline-flex items-center gap-1.5 rounded-full border bg-background px-2.5 py-0.5 text-xs text-muted-foreground"
                >
                  {gatewayOnline ? (
                    <Check className="size-3 text-emerald-600" />
                  ) : (
                    <Unplug className="size-3 text-muted-foreground" />
                  )}
                  {connection}
                </span>
              </div>
              <div className="flex items-center gap-2 text-sm">
                <span className="text-xs text-muted-foreground sm:text-sm">
                  {session.userName || session.userPhone || "Tài khoản PERA"}
                </span>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="transition-colors hover:border-red-600 hover:bg-red-600 hover:text-white"
                  onClick={() => void logout()}
                >
                  Đăng xuất
                </Button>
              </div>
            </div>
          </header>

          <main className="mx-auto max-w-[1720px] px-4 py-5 sm:px-6 lg:px-10">
            <div className="grid gap-6 lg:grid-cols-12 lg:items-start">
              <div className="min-w-0 space-y-6 lg:sticky lg:top-20 lg:col-span-7">
                <section
                  aria-labelledby="explorer-main-title"
                  className="rounded-2xl border bg-card p-5 shadow-sm sm:p-6"
                >
                  <h1
                    id="explorer-main-title"
                    className="text-xl font-semibold tracking-tight sm:text-2xl"
                  >
                    Tra cứu bằng chứng Blockchain
                  </h1>
                  <p className="mt-1 text-sm text-muted-foreground">
                    Nhập mã hồ sơ vay hoặc Transaction ID, hoặc chọn nhanh một
                    hồ sơ trong danh sách.
                  </p>

              <search>
                <form
                  onSubmit={lookup}
                  className="mt-4 flex flex-col gap-2.5 sm:flex-row"
                >
                  <Input
                    aria-label="Mã hồ sơ vay hoặc Transaction ID"
                    className="h-11 flex-1"
                    placeholder="Ví dụ: LN-261215-46KA68 hoặc mã giao dịch..."
                    enterKeyHint="search"
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    required
                    maxLength={128}
                    pattern="[A-Za-z0-9_\-]+"
                  />
                  <Button className="h-11 px-5" type="submit" disabled={busy}>
                    {busy ? (
                      <Loader2 className="mr-2 size-4 animate-spin" />
                    ) : (
                      <Search className="mr-2 size-4" />
                    )}
                    Kiểm tra
                  </Button>
                </form>
              </search>

              {!evidence && !busy && !message && (
                <div className="mt-6 rounded-xl border border-dashed bg-muted/20 px-4 py-8 text-center">
                  <ShieldCheck className="mx-auto size-8 text-muted-foreground/60" />
                  <p className="mt-2.5 text-sm font-medium text-foreground">
                    Chưa có hồ sơ nào được chọn
                  </p>
                  <p className="mt-1 text-xs text-muted-foreground">
                    Chọn một hồ sơ ở danh sách bên cạnh hoặc nhập mã hồ sơ /
                    Transaction ID rồi bấm &ldquo;Kiểm tra&rdquo;.
                  </p>
                </div>
              )}

              {message && (
                <p
                  role="alert"
                  className="mt-4 rounded-xl border border-destructive/30 bg-destructive/10 p-3.5 text-sm text-destructive"
                >
                  {message}
                </p>
              )}

              {busy && (
                <div
                  role="status"
                  className="mt-4 flex items-center gap-2 text-sm text-muted-foreground"
                >
                  <Loader2 className="size-4 animate-spin" />
                  Đang đọc và đối chiếu bằng chứng trên Hyperledger Fabric…
                </div>
              )}

              {evidence && (
                <div
                  className="mt-6 space-y-4 border-t pt-5"
                  aria-live="polite"
                >
                  <div
                    className={`flex items-start gap-3 rounded-xl border p-4 ${
                      verified
                        ? "border-emerald-500/40 bg-emerald-500/10"
                        : "bg-muted/40"
                    }`}
                  >
                    <ShieldCheck
                      className={`mt-0.5 size-5 shrink-0 ${
                        verified ? "text-emerald-600" : "text-muted-foreground"
                      }`}
                    />
                    <div>
                      <p className="text-sm font-semibold">
                        {verificationLabels[evidence.verification] ??
                          "Chưa thể xác minh"}
                      </p>
                      <p className="mt-1 text-xs leading-5 text-muted-foreground">
                        {verified
                          ? "Mã hồ sơ và dấu vân tay dữ liệu đã khớp với bản ghi lưu trên Hyperledger Fabric."
                          : "Chưa đối chiếu được trực tiếp trên sổ cái. Vui lòng kiểm tra lại kết nối Gateway hoặc trạng thái hồ sơ."}
                      </p>
                    </div>
                  </div>

                  <dl className="grid gap-3 rounded-xl border bg-muted/20 p-4 text-sm sm:grid-cols-2">
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        Mã hồ sơ vay
                      </dt>
                      <dd className="mt-1 font-mono font-medium">
                        {evidence.loanId}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        Trạng thái ghi nhận
                      </dt>
                      <dd className="mt-1 font-medium">
                        {storedLabels[evidence.storedStatus] ?? "Chưa xác định"}
                      </dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        Thời điểm ghi sổ cái
                      </dt>
                      <dd className="mt-1">{formatDate(evidence.recordedAt)}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-muted-foreground">
                        Số block / Đối chiếu lúc
                      </dt>
                      <dd className="mt-1">
                        {evidence.blockNumber
                          ? `#${evidence.blockNumber} · `
                          : ""}
                        {formatDate(evidence.checkedAt)}
                      </dd>
                    </div>
                    {evidence.channel && evidence.chaincode && (
                      <div className="sm:col-span-2">
                        <dt className="text-xs text-muted-foreground">
                          Channel / Chaincode
                        </dt>
                        <dd className="mt-1 font-mono text-xs">
                          {evidence.channel} / {evidence.chaincode}
                        </dd>
                      </div>
                    )}
                  </dl>

                  {evidence.transactionId && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-background p-3.5">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-muted-foreground">
                          Transaction ID
                        </p>
                        <p className="mt-1 break-all font-mono text-xs sm:text-sm">
                          {evidence.transactionId}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          void copyText("tx", evidence.transactionId!)
                        }
                      >
                        {copiedField === "tx" ? (
                          <Check className="mr-1.5 size-3.5" />
                        ) : (
                          <Copy className="mr-1.5 size-3.5" />
                        )}
                        {copiedField === "tx" ? "Đã chép" : "Sao chép"}
                      </Button>
                    </div>
                  )}

                  {evidence.applicationHash && (
                    <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border bg-background p-3.5">
                      <div className="min-w-0 flex-1">
                        <p className="text-xs text-muted-foreground">
                          Mã băm hồ sơ (SHA-256)
                        </p>
                        <p className="mt-1 break-all font-mono text-xs sm:text-sm">
                          {evidence.applicationHash}
                        </p>
                      </div>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          void copyText("hash", evidence.applicationHash!)
                        }
                      >
                        {copiedField === "hash" ? (
                          <Check className="mr-1.5 size-3.5" />
                        ) : (
                          <Copy className="mr-1.5 size-3.5" />
                        )}
                        {copiedField === "hash" ? "Đã chép" : "Sao chép"}
                      </Button>
                    </div>
                  )}
                </div>
              )}
                </section>

                <details className="rounded-2xl border bg-card px-5 py-4 text-sm shadow-sm">
                  <summary className="cursor-pointer font-medium text-muted-foreground hover:text-foreground">
                    Cách Blockchain PERA hoạt động &amp; thông tin mạng
                  </summary>
                  <div className="mt-4 space-y-4 border-t pt-4">
                    <dl className="grid gap-3 text-xs sm:grid-cols-2">
                      <div>
                        <dt className="text-muted-foreground">
                          Công nghệ / Mạng
                        </dt>
                        <dd className="mt-0.5 font-medium">
                          {overview?.networkName ??
                            overview?.technology ??
                            "Hyperledger Fabric"}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-muted-foreground">
                          Channel / Chaincode
                        </dt>
                        <dd className="mt-0.5 font-mono">
                          {overview?.channel && overview.chaincode
                            ? `${overview.channel} / ${overview.chaincode}`
                            : "p2pchannel / p2p-loan"}
                        </dd>
                      </div>
                    </dl>
                    <ol className="grid gap-2 text-xs text-muted-foreground sm:grid-cols-2">
                      {flowSteps.map((label, idx) => (
                        <li key={label} className="flex items-center gap-2">
                          <span className="flex size-5 shrink-0 items-center justify-center rounded-full bg-muted font-mono text-[11px] text-foreground">
                            {idx + 1}
                          </span>
                          {label}
                        </li>
                      ))}
                    </ol>
                  </div>
                </details>
              </div>

              <div className="min-w-0 lg:col-span-5">
                <section
                  aria-labelledby="my-loans-title"
                  className="flex flex-col rounded-2xl border bg-card p-5 shadow-sm sm:p-6 lg:max-h-[calc(100dvh-7.5rem)]"
                >
                  <div className="flex shrink-0 items-center justify-between gap-2">
                    <div>
                      <h2 id="my-loans-title" className="text-base font-semibold">
                        Hồ sơ của bạn
                      </h2>
                      <p className="mt-0.5 text-xs text-muted-foreground">
                        Bấm &ldquo;Kiểm tra&rdquo; ở một hồ sơ bất kỳ để đối
                        chiếu ngay với sổ cái.
                      </p>
                    </div>
                    {myLoans.length > 0 && (
                      <span className="shrink-0 rounded-full bg-muted px-2.5 py-0.5 text-xs font-medium text-muted-foreground">
                        {myLoans.length} hồ sơ
                      </span>
                    )}
                  </div>

                  {loansLoading ? (
                    <div className="mt-4 flex items-center gap-2 text-sm text-muted-foreground">
                      <Loader2 className="size-4 animate-spin" />
                      Đang tải danh sách hồ sơ…
                    </div>
                  ) : loansError === "forbidden" ? (
                    <p className="mt-4 rounded-xl bg-muted/40 p-3.5 text-sm text-muted-foreground">
                      Tài khoản nhà đầu tư không có hồ sơ đi vay. Hãy dùng tài
                      khoản người vay để xem danh sách hồ sơ của mình.
                    </p>
                  ) : loansError === "failed" ? (
                    <p className="mt-4 rounded-xl bg-muted/40 p-3.5 text-sm text-muted-foreground">
                      Chưa tải được danh sách hồ sơ. Bạn vẫn có thể nhập mã hồ
                      sơ trực tiếp ở ô tra cứu.
                    </p>
                  ) : myLoans.length === 0 ? (
                    <p className="mt-4 rounded-xl bg-muted/40 p-3.5 text-sm text-muted-foreground">
                      Tài khoản này chưa có hồ sơ vay nào.
                    </p>
                  ) : (
                    <ul className="explorer-scrollbar mt-3 min-h-0 flex-1 divide-y overflow-y-auto overscroll-contain rounded-xl border">
                      {myLoans.map((loan) => {
                        const code = loan.referenceCode || loan.id;
                        const recorded = loan.blockchainStatus === "CONFIRMED";
                        const selected = evidence?.loanId === loan.id;
                        return (
                          <li
                            key={loan.id}
                            className={`flex items-center justify-between gap-3 px-3.5 py-2.5 ${
                              selected ? "bg-primary/5" : ""
                            }`}
                          >
                            <div className="min-w-0 flex-1 space-y-0.5">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-mono text-sm font-semibold">
                                  {code}
                                </span>
                                <span
                                  className={`rounded-full px-2 py-0.5 text-xs font-medium ${
                                    recorded
                                      ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-400"
                                      : "bg-muted text-muted-foreground"
                                  }`}
                                >
                                  {recorded
                                    ? "Đã ghi Blockchain"
                                    : "Chưa ghi Blockchain"}
                                </span>
                              </div>
                              <p className="text-xs text-muted-foreground">
                                {formatAmount(loan.amount)} · {loan.termMonths}{" "}
                                tháng · Trạng thái: {loan.status}
                              </p>
                            </div>
                            <Button
                              type="button"
                              variant={selected ? "default" : "outline"}
                              size="sm"
                              className="shrink-0"
                              disabled={busy}
                              onClick={() => {
                                setQuery(code);
                                void verifyQuery(code);
                              }}
                            >
                              {selected ? "Đang xem" : "Kiểm tra"}
                            </Button>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </section>
              </div>
            </div>
          </main>
        </>
      )}
    </div>
  );
}
