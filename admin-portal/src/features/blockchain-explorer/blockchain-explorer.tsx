"use client";

import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowDown,
  ArrowRight,
  Blocks,
  Check,
  CheckCheck,
  Copy,
  Database,
  FileCheck2,
  Fingerprint,
  GitBranch,
  Globe2,
  KeyRound,
  Loader2,
  LockKeyhole,
  Search,
  Server,
  ShieldCheck,
  Unplug,
  Wallet,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Card, CardContent } from "@/components/ui/card";
import { transportRequest, type ApiError } from "@/services/api-transport";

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
type Session = { accessToken: string; refreshToken: string };
const steps = [
  {
    icon: FileCheck2,
    title: "Gửi hồ sơ",
    text: "Người vay nộp hồ sơ trên PERA.",
  },
  {
    icon: Server,
    title: "Backend PERA",
    text: "Chuẩn hóa và băm snapshot hồ sơ.",
  },
  {
    icon: GitBranch,
    title: "Fabric Gateway",
    text: "Chuyển yêu cầu tới mạng Fabric.",
  },
  {
    icon: Blocks,
    title: "Hyperledger Fabric",
    text: "Thực thi quy tắc của chaincode.",
  },
  {
    icon: CheckCheck,
    title: "Transaction commit",
    text: "Giao dịch được ghi vào ledger.",
  },
  {
    icon: Database,
    title: "Lưu bằng chứng",
    text: "Lưu tham chiếu giao dịch tại PERA.",
  },
  {
    icon: ShieldCheck,
    title: "Xác minh",
    text: "Đọc ledger và đối chiếu tham chiếu.",
  },
];
const verificationLabels: Record<string, string> = {
  LEDGER_MATCH: "Đã tìm thấy bằng chứng trên ledger",
  LEDGER_NOT_FOUND: "Không tìm thấy bằng chứng trên ledger",
  DISABLED: "Chưa bật kết nối Blockchain",
  UNAVAILABLE: "Tạm thời không kết nối được Gateway",
  MISMATCH: "Đối chiếu bằng chứng không khớp",
  NOT_CHECKED: "Chưa xác minh trên ledger",
};
const storedLabels: Record<string, string> = {
  CONFIRMED: "Đã xác nhận lúc ghi nhận",
  PENDING: "Đang chờ ghi nhận",
  FAILED: "Ghi nhận thất bại",
  SKIPPED: "Đã bỏ qua ghi nhận",
  NOT_RECORDED: "Chưa ghi nhận",
};
function date(value: string | null) {
  if (!value || !Number.isFinite(Date.parse(value))) return "Chưa có dữ liệu";
  return new Date(value).toLocaleString("vi-VN");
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
  const [password, setPassword] = useState("");
  const [query, setQuery] = useState("");
  const [evidence, setEvidence] = useState<Evidence | null>(null);
  const [busy, setBusy] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [copied, setCopied] = useState(false);
  const sequence = useRef({ value: 0 });
  useEffect(() => {
    const controller = new AbortController();
    const requests = sequence.current;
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
    };
  }, []);
  async function login(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const current = ++sequence.current.value;
    setLoginBusy(true);
    setMessage("");
    try {
      const result = await transportRequest<Session>("/api/v1/auth/login", {
        method: "POST",
        credentials: "omit",
        body: JSON.stringify({ phoneNumber: phone, password }),
      });
      if (sequence.current.value !== current) return;
      setSession({
        accessToken: result.accessToken,
        refreshToken: result.refreshToken,
      });
      setPassword("");
      setPhone("");
    } catch (error) {
      if (sequence.current.value !== current) return;
      setMessage(
        (error as ApiError).status === 429
          ? "Bạn đã thử quá nhiều lần. Vui lòng thử lại sau."
          : "Chưa đăng nhập được. Kiểm tra số điện thoại, mật khẩu hoặc kết nối PERA.",
      );
    } finally {
      if (sequence.current.value === current) setLoginBusy(false);
    }
  }
  async function logout() {
    const previous = session;
    sequence.current.value++;
    setSession(null);
    setEvidence(null);
    setMessage("");
    setBusy(false);
    setQuery("");
    if (previous)
      await transportRequest("/api/v1/auth/logout", {
        method: "POST",
        credentials: "omit",
        body: JSON.stringify({ refreshToken: previous.refreshToken }),
      }).catch(() => undefined);
  }
  async function lookup(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!session) return;
    const current = ++sequence.current.value;
    setBusy(true);
    setEvidence(null);
    setMessage("");
    setCopied(false);
    try {
      const result = await request<Evidence>(
        `evidence?q=${encodeURIComponent(query.trim())}`,
        session.accessToken,
      );
      if (sequence.current.value === current) setEvidence(result);
    } catch (error) {
      if (sequence.current.value !== current) return;
      const status = (error as ApiError).status;
      if (status === 401) setSession(null);
      setMessage(
        status === 404
          ? "Không tìm thấy giao dịch hoặc hồ sơ trong phạm vi tài khoản của bạn."
          : status === 401
            ? "Phiên đăng nhập đã hết hạn. Vui lòng đăng nhập lại."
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
  const verified = evidence?.verification === "LEDGER_MATCH";
  const connection = overviewError
    ? "Không kết nối được PERA"
    : !overview
      ? "Đang kiểm tra kết nối…"
      : overview.connection === "GATEWAY_REACHABLE"
        ? "Gateway đang phản hồi"
        : overview.connection === "DISABLED"
          ? "Chưa bật kết nối Blockchain"
          : "Gateway tạm mất kết nối";
  return (
    <div lang="vi" className="min-h-screen bg-background text-foreground">
      <header className="border-b bg-card/80">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-5 py-5 sm:px-8">
          <a
            href="/blockchain-explorer"
            className="flex items-center gap-3"
            aria-label="PERA Blockchain Explorer"
          >
            <span className="rounded-xl bg-primary p-2 text-primary-foreground">
              <Blocks className="size-6" />
            </span>
            <span className="text-xl font-bold tracking-tight">
              PERA{" "}
              <span className="ml-2 text-sm font-normal text-muted-foreground">
                Explorer
              </span>
            </span>
          </a>
          <span className="flex items-center gap-2 text-xs text-muted-foreground">
            <LockKeyhole className="size-4" /> Bằng chứng minh bạch · Dữ liệu
            riêng tư
          </span>
        </div>
      </header>
      <main className="mx-auto max-w-7xl space-y-10 px-5 py-10 sm:px-8 sm:py-14">
        <section className="relative overflow-hidden rounded-3xl border bg-gradient-to-br from-primary/10 via-card to-cyan-500/10 p-6 sm:p-10">
          <div className="mb-5 inline-flex items-center gap-2 rounded-full border bg-background/70 px-3 py-1.5 text-xs font-medium">
            <Globe2 className="size-3.5" /> PERA / HYPERLEDGER FABRIC
          </div>
          <h1 className="max-w-2xl text-3xl font-semibold tracking-tight sm:text-5xl">
            Mỗi bằng chứng.
            <br />
            <span className="text-primary">Một dấu vết đáng tin.</span>
          </h1>
          <p className="mt-5 max-w-xl text-sm leading-7 text-muted-foreground sm:text-base">
            Khám phá cách PERA ghi nhận hồ sơ vay và tra cứu bằng chứng của bạn
            trên Blockchain, từ lúc gửi hồ sơ đến khi đối chiếu với ledger.
          </p>
          <div className="mt-7 flex items-center gap-2 text-sm" role="status">
            {!overview && !overviewError ? (
              <Loader2 className="size-4 animate-spin" />
            ) : overview?.connection === "GATEWAY_REACHABLE" ? (
              <Check className="size-4 text-emerald-600" />
            ) : (
              <Unplug className="size-4 text-muted-foreground" />
            )}
            {connection}
          </div>
          <p className="mt-2 text-xs text-muted-foreground">
            Kết nối Gateway không đồng nghĩa với việc ledger đã được xác minh.
          </p>
        </section>
        <section
          aria-label="Tổng quan mạng"
          className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
        >
          {[
            [
              "Công nghệ / tên mạng",
              overview?.networkName ?? overview?.technology,
            ],
            [
              "Channel / Chaincode",
              overview?.channel && overview.chaincode
                ? `${overview.channel} / ${overview.chaincode}`
                : null,
            ],
            [
              "Giao dịch / Chiều cao ledger",
              overview?.transactionCount != null &&
              overview.ledgerHeight != null
                ? `${overview.transactionCount} / ${overview.ledgerHeight}`
                : null,
            ],
            ["Cập nhật tổng quan", overview ? date(overview.observedAt) : null],
          ].map(([label, value]) => (
            <Card key={label}>
              <CardContent className="p-5">
                <p className="text-xs text-muted-foreground">{label}</p>
                <p className="mt-3 break-words text-sm font-medium">
                  {value ?? "Chưa có dữ liệu"}
                </p>
              </CardContent>
            </Card>
          ))}
        </section>
        <section aria-labelledby="flow-title">
          <div className="mb-5 flex flex-wrap items-end justify-between gap-2">
            <div>
              <p className="text-xs font-semibold uppercase tracking-widest text-primary">
                Từ hồ sơ đến bằng chứng
              </p>
              <h2 id="flow-title" className="mt-2 text-2xl font-semibold">
                Blockchain hoạt động như thế nào?
              </h2>
            </div>
            <span className="rounded-full border px-3 py-1 text-xs text-muted-foreground">
              Sơ đồ kiến trúc
            </span>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {steps.map((step, index) => (
              <div
                key={step.title}
                className="relative rounded-2xl border bg-card p-5"
              >
                <div className="flex items-center justify-between">
                  <step.icon className="size-5 text-primary" />
                  <span className="min-w-0 break-all font-mono text-xs text-muted-foreground">
                    0{index + 1}
                  </span>
                </div>
                <h3 className="mt-4 text-sm font-semibold">{step.title}</h3>
                <p className="mt-2 text-xs leading-6 text-muted-foreground">
                  {step.text}
                </p>
                {index < steps.length - 1 && (
                  <ArrowRight
                    aria-hidden
                    className="absolute right-4 top-1/2 size-3 text-muted-foreground/40"
                  />
                )}
              </div>
            ))}
            <div className="flex items-center gap-3 rounded-2xl border border-dashed p-5 text-xs leading-6 text-muted-foreground">
              <Fingerprint className="size-8 shrink-0 text-primary/60" /> Đây là
              luồng thiết kế, không phải trạng thái đang chạy của một giao dịch.
            </div>
          </div>
        </section>
        <section
          id="lookup"
          aria-labelledby="lookup-title"
          className="rounded-3xl border bg-card p-5 sm:p-8"
        >
          <div className="flex items-start gap-3">
            <Search className="mt-1 size-6 text-primary" />
            <div>
              <h2 id="lookup-title" className="text-2xl font-semibold">
                Tra cứu bằng chứng của bạn
              </h2>
              <p className="mt-2 text-sm leading-6 text-muted-foreground">
                Dùng tài khoản PERA thông thường. Chỉ hồ sơ do bạn sở hữu được
                phép tra cứu.
              </p>
            </div>
          </div>
          {!session ? (
            <form
              onSubmit={login}
              className="mt-6 grid max-w-3xl items-end gap-4 sm:grid-cols-3"
            >
              <label className="space-y-2 text-sm">
                Số điện thoại
                <Input
                  autoComplete="username"
                  inputMode="tel"
                  value={phone}
                  onChange={(e) => setPhone(e.target.value)}
                  required
                  maxLength={32}
                />
              </label>
              <label className="space-y-2 text-sm">
                Mật khẩu
                <Input
                  type="password"
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  required
                  maxLength={256}
                />
              </label>
              <Button type="submit" disabled={loginBusy}>
                {loginBusy ? (
                  <Loader2 className="mr-2 size-4 animate-spin" />
                ) : (
                  <KeyRound className="mr-2 size-4" />
                )}
                Đăng nhập PERA
              </Button>
              <p className="text-xs leading-5 text-muted-foreground sm:col-span-3">
                Phiên tra cứu chỉ được giữ trong bộ nhớ của tab này. Tải lại
                trang sẽ cần đăng nhập lại.
              </p>
            </form>
          ) : (
            <>
              <div className="mt-5 flex items-center justify-between gap-3 text-sm">
                <span className="flex items-center gap-2 text-muted-foreground">
                  <ShieldCheck className="size-4" />
                  Đã đăng nhập tài khoản PERA
                </span>
                <Button variant="ghost" onClick={() => void logout()}>
                  Đăng xuất
                </Button>
              </div>
              <form
                onSubmit={lookup}
                className="mt-3 flex flex-col gap-3 sm:flex-row"
              >
                <Input
                  aria-label="Mã giao dịch Blockchain hoặc mã hồ sơ vay"
                  className="h-12 flex-1"
                  placeholder="Nhập mã giao dịch Blockchain hoặc mã hồ sơ vay..."
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  required
                  maxLength={128}
                  pattern="[A-Za-z0-9_\-]+"
                />
                <Button className="h-12" type="submit" disabled={busy}>
                  {busy ? (
                    <Loader2 className="mr-2 size-4 animate-spin" />
                  ) : (
                    <Search className="mr-2 size-4" />
                  )}
                  Tra cứu
                </Button>
              </form>
            </>
          )}
          {message && (
            <p
              role="alert"
              className="mt-5 rounded-xl border bg-muted/50 p-4 text-sm"
            >
              {message}
            </p>
          )}
          {busy && (
            <p role="status" className="mt-6 text-sm text-muted-foreground">
              Đang tìm hồ sơ và đọc bằng chứng từ Gateway…
            </p>
          )}
          {!evidence && !busy && !message && (
            <div className="mt-6 flex items-center gap-3 rounded-xl bg-muted/40 p-5 text-sm text-muted-foreground">
              <LockKeyhole className="size-5 shrink-0" />
              {session
                ? "Nhập mã hồ sơ hoặc transaction ID để bắt đầu. Không có danh sách giao dịch cá nhân công khai."
                : "Đăng nhập để xem bằng chứng. Bạn vẫn có thể khám phá sơ đồ và thông tin tổng quan bên ngoài."}
            </div>
          )}
          {evidence && (
            <div className="mt-7 space-y-5" aria-live="polite">
              <div
                className={`rounded-xl border p-4 ${verified ? "border-emerald-500/30 bg-emerald-500/10" : "bg-muted/40"}`}
              >
                <p className="flex items-center gap-2 text-sm font-semibold">
                  <ShieldCheck className="size-4" />
                  {verificationLabels[evidence.verification] ??
                    "Chưa thể xác minh"}
                </p>
                <p className="mt-2 text-xs leading-6 text-muted-foreground">
                  {verified
                    ? "Đã đọc bằng chứng từ Fabric Gateway và đối chiếu mã hồ sơ, chủ sở hữu, mã giao dịch nếu đã lưu. Chưa tính lại hash nội dung hồ sơ và chưa xác minh PDF, chữ ký hoặc thanh toán."
                    : "Thông tin bên dưới có thể là tham chiếu đã lưu tại PERA; chưa có căn cứ xác minh trực tiếp trên ledger."}
                </p>
              </div>
              <dl className="grid gap-5 sm:grid-cols-2">
                {[
                  ["Mã hồ sơ", evidence.loanId],
                  [
                    "Trạng thái đã lưu tại PERA",
                    storedLabels[evidence.storedStatus] ?? "Chưa xác định",
                  ],
                  ["Transaction ID", evidence.transactionId],
                  ["Event ID", evidence.eventId],
                  ["Số block (tham chiếu đã lưu)", evidence.blockNumber],
                  ["Thời điểm ghi nhận", date(evidence.recordedAt)],
                  ["Application hash (từ ledger)", evidence.applicationHash],
                  [
                    "Channel / Chaincode",
                    evidence.channel && evidence.chaincode
                      ? `${evidence.channel} / ${evidence.chaincode}`
                      : null,
                  ],
                  ["Lần đối chiếu", date(evidence.checkedAt)],
                ].map(([label, value]) => (
                  <div key={label} className="min-w-0">
                    <dt className="text-xs text-muted-foreground">{label}</dt>
                    <dd className="mt-2 break-all font-mono text-sm leading-6">
                      {value ?? "Chưa có dữ liệu"}
                    </dd>
                  </div>
                ))}
              </dl>
              {evidence.transactionId && (
                <Button
                  variant="outline"
                  onClick={async () => {
                    try {
                      await navigator.clipboard.writeText(
                        evidence.transactionId!,
                      );
                      setCopied(true);
                    } catch {
                      setMessage(
                        "Chưa sao chép được. Bạn có thể chọn mã giao dịch để sao chép thủ công.",
                      );
                    }
                  }}
                >
                  {copied ? (
                    <Check className="mr-2 size-4" />
                  ) : (
                    <Copy className="mr-2 size-4" />
                  )}
                  {copied ? "Đã sao chép" : "Sao chép transaction ID"}
                </Button>
              )}
            </div>
          )}
        </section>
        <section aria-labelledby="timeline-title">
          <p className="text-xs font-semibold uppercase tracking-widest text-primary">
            Phạm vi ghi nhận hiện tại
          </p>
          <h2 id="timeline-title" className="mt-2 text-2xl font-semibold">
            Dấu vết trong vòng đời khoản vay
          </h2>
          <p className="mt-3 text-sm leading-6 text-muted-foreground">
            PERA hiện tích hợp bằng chứng snapshot khi nộp hồ sơ. Các bước
            nghiệp vụ khác chưa có luồng ghi on-chain được nối từ ứng dụng.
          </p>
          <ol className="mt-6 grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            {[
              "Nộp hồ sơ vay",
              "Ký hợp đồng",
              "Phê duyệt khoản vay",
              "Góp vốn",
              "Giải ngân",
              "Trả nợ",
              "Tất toán",
            ].map((title, i) => (
              <li key={title} className="rounded-2xl border p-5">
                <div className="flex items-center gap-2 text-sm font-medium">
                  <span className="flex size-6 shrink-0 items-center justify-center rounded-full bg-muted text-xs">
                    {i + 1}
                  </span>
                  {title}
                </div>
                <p className="mt-3 text-xs leading-6 text-muted-foreground">
                  {i === 0
                    ? verified
                      ? "Đã đọc bằng chứng của hồ sơ vừa tra cứu trên ledger."
                      : "Đã tích hợp ghi snapshot; cần tra cứu để biết trạng thái hồ sơ."
                    : "Chưa hỗ trợ ghi nhận on-chain từ ứng dụng."}
                </p>
                {i === 0 && (
                  <span className="mt-3 inline-flex items-center gap-1 text-xs text-primary">
                    <Wallet className="size-3" /> Snapshot hồ sơ
                  </span>
                )}
              </li>
            ))}
          </ol>
        </section>
        <footer className="flex flex-wrap justify-between gap-3 border-t pt-6 text-xs text-muted-foreground">
          <span>PERA · Blockchain Explorer</span>
          <span className="flex items-center gap-1">
            <ArrowDown className="size-3" /> Chỉ đọc bằng chứng · Không tạo giao
            dịch
          </span>
        </footer>
      </main>
    </div>
  );
}
