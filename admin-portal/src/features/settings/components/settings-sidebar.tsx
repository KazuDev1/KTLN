"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Fragment, useMemo, useState, type ElementType } from "react";
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  CalendarClock,
  FolderArchive,
  HardDrive,
  History,
  Landmark,
  MessageSquareText,
  Palette,
  Percent,
  Receipt,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Timer,
  Type,
  Users,
  X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import { cn } from "@/lib/utils";

export type SectionId =
  | "appearance"
  | "font"
  | "roles"
  | "storage"
  | "dangerZone"
  | "overdue"
  | "creditScoreLimits"
  | "earlySettlement"
  | "platformFee"
  | "funding"
  | "aiAssistant"
  | "aiPrompt"
  | "aiUsage"
  | "turnstile";

type NavItem =
  | {
      kind: "section";
      id: SectionId;
      label: string;
      icon: ElementType;
      keywords: string[];
      tone?: "destructive";
    }
  | {
      kind: "link";
      href: string;
      label: string;
      icon: ElementType;
      keywords: string[];
      visible: boolean;
    };

interface NavGroup {
  id: string;
  label: string;
  items: NavItem[];
}

interface SettingsSidebarProps {
  activeSection: SectionId;
  onSectionChange: (id: SectionId) => void;
  dirtySections: Set<SectionId>;
  canReadFinancial?: boolean;
  canReadStaff?: boolean;
}

export function SettingsSidebar({
  activeSection,
  onSectionChange,
  dirtySections,
  canReadFinancial = false,
  canReadStaff = false,
}: SettingsSidebarProps) {
  const t = useTranslations("settings");
  const tSidebar = useTranslations("sidebar");
  const [searchQuery, setSearchQuery] = useState("");

  const groups = useMemo<NavGroup[]>(
    () => [
      {
        id: "financial",
        label: "Chính sách tài chính",
        items: [
          {
            kind: "section",
            id: "earlySettlement",
            label: t("navigation.earlySettlement"),
            icon: Percent,
            keywords: [
              "early",
              "settlement",
              "payoff",
              "tất toán sớm",
              "phí tất toán",
            ],
          },
          {
            kind: "section",
            id: "overdue",
            label: t("navigation.overdue"),
            icon: CalendarClock,
            keywords: [
              "overdue",
              "penalty",
              "defaulted",
              "quá hạn",
              "phí phạt",
              "ân hạn",
            ],
          },
          {
            kind: "section",
            id: "creditScoreLimits",
            label: t("navigation.creditScoreLimits"),
            icon: SlidersHorizontal,
            keywords: [
              "credit score",
              "loan limit",
              "hạn mức",
              "tín dụng",
              "dư nợ",
            ],
          },
          {
            kind: "section",
            id: "platformFee",
            label: t("navigation.platformFee"),
            icon: Receipt,
            keywords: [
              "platform fee",
              "service fee",
              "phí nền tảng",
              "biểu phí",
              "giải ngân",
            ],
          },
          {
            kind: "section",
            id: "funding",
            label: t("navigation.funding"),
            icon: Timer,
            keywords: [
              "funding",
              "deadline",
              "gọi vốn",
              "thời hạn",
              "gia hạn",
            ],
          },
          {
            kind: "link",
            href: "/fineract/savings-accounts",
            label: tSidebar("items.savingsAccounts"),
            icon: Landmark,
            keywords: [
              "savings",
              "fineract",
              "tiết kiệm",
              "tài khoản tiết kiệm",
            ],
            visible: canReadFinancial,
          },
        ],
      },
      {
        id: "access",
        label: "Quản trị & Bảo mật",
        items: [
          {
            kind: "section",
            id: "roles",
            label: t("navigation.roles"),
            icon: ShieldCheck,
            keywords: ["roles", "permissions", "rbac", "vai trò", "phân quyền"],
          },
          {
            kind: "section",
            id: "turnstile",
            label: t("navigation.turnstile"),
            icon: ShieldCheck,
            keywords: [
              "turnstile",
              "cloudflare",
              "captcha",
              "bot",
              "security",
              "bảo mật",
              "đăng nhập",
              "otp",
            ],
          },
          {
            kind: "link",
            href: "/users",
            label: tSidebar("items.staffAccounts"),
            icon: Users,
            keywords: ["staff", "users", "nhân sự", "tài khoản nhân sự"],
            visible: canReadStaff,
          },
        ],
      },
      {
        id: "system",
        label: "Hệ thống",
        items: [
          {
            kind: "section",
            id: "appearance",
            label: t("navigation.appearance"),
            icon: Palette,
            keywords: [
              "appearance",
              "theme",
              "light",
              "dark",
              "language",
              "giao diện",
              "chủ đề",
              "ngôn ngữ",
            ],
          },
          {
            kind: "section",
            id: "font",
            label: t("navigation.font"),
            icon: Type,
            keywords: ["font", "typography", "phông chữ", "kiểu chữ"],
          },
          {
            kind: "section",
            id: "aiAssistant",
            label: t("navigation.aiAssistant"),
            icon: Sparkles,
            keywords: [
              "ai",
              "gemini",
              "cloudflare",
              "openai",
              "deepseek",
              "openrouter",
              "groq",
              "ollama",
              "provider",
              "routing",
              "fallback",
              "api key",
              "chatbot",
              "khuyến nghị",
              "trợ lý",
              "llm",
            ],
          },
          {
            kind: "section",
            id: "aiPrompt",
            label: t("navigation.aiPrompt"),
            icon: MessageSquareText,
            keywords: [
              "prompt",
              "system prompt",
              "temperature",
              "token",
              "quy tắc",
              "ràng buộc",
              "ai",
              "gemini",
            ],
          },
          {
            kind: "section",
            id: "aiUsage",
            label: t("navigation.aiUsage"),
            icon: BarChart3,
            keywords: [
              "dashboard",
              "token",
              "usage",
              "model",
              "thống kê",
              "báo cáo",
              "tiêu thụ",
              "ai",
              "gemini",
            ],
          },
          {
            kind: "section",
            id: "storage",
            label: t("navigation.storage"),
            icon: HardDrive,
            keywords: ["storage", "minio", "health", "lưu trữ", "kết nối"],
          },
          {
            kind: "link",
            href: "/storage",
            label: "Kho lưu trữ MinIO",
            icon: FolderArchive,
            keywords: ["minio", "bucket", "file", "kho lưu trữ", "tệp"],
            visible: true,
          },
        ],
      },
      {
        id: "audit",
        label: "Lịch sử & Kiểm soát",
        items: [
          {
            kind: "link",
            href: "/policy-history",
            label: tSidebar("items.policyHistory"),
            icon: History,
            keywords: [
              "policy history",
              "audit",
              "lịch sử chính sách",
              "phiên bản",
            ],
            visible: true,
          },
        ],
      },
      {
        id: "advanced",
        label: "Nâng cao",
        items: [
          {
            kind: "section",
            id: "dangerZone",
            label: t("navigation.dangerZone"),
            icon: AlertTriangle,
            keywords: [
              "danger",
              "reset",
              "restore",
              "export",
              "vùng nguy hiểm",
              "đặt lại",
            ],
            tone: "destructive",
          },
        ],
      },
    ],
    [t, tSidebar, canReadFinancial, canReadStaff],
  );

  const filteredGroups = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    return groups
      .map((group) => ({
        ...group,
        items: group.items.filter((item) => {
          if (item.kind === "link" && !item.visible) return false;
          if (!query) return true;
          return (
            item.label.toLowerCase().includes(query) ||
            item.keywords.some((kw) => kw.toLowerCase().includes(query))
          );
        }),
      }))
      .filter((group) => group.items.length > 0);
  }, [groups, searchQuery]);

  return (
    <div className="scrollbar-thin flex flex-col gap-2.5 rounded-xl border border-border bg-card p-3 shadow-xs lg:max-h-[calc(100svh-5.75rem)] lg:overflow-y-auto">
      <div className="relative">
        <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
        <Input
          aria-label={t("searchPlaceholder")}
          placeholder={t("searchPlaceholder")}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="h-8.5 pl-8 pr-8 text-xs"
        />
        {searchQuery ? (
          <button
            type="button"
            aria-label="Xóa tìm kiếm"
            onClick={() => setSearchQuery("")}
            className="absolute right-2 top-1/2 -translate-y-1/2 rounded-sm p-0.5 text-muted-foreground transition-colors hover:text-foreground"
          >
            <X className="size-3.5" />
          </button>
        ) : null}
      </div>

      <nav className="flex flex-col gap-1" aria-label="Điều hướng cài đặt">
        {filteredGroups.map((group, groupIndex) => (
          <Fragment key={group.id}>
            {groupIndex > 0 ? <Separator className="my-1.5" /> : null}
            <div className="space-y-0.5">
              <p className="px-2.5 py-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground/80">
                {group.label}
              </p>
              {group.items.map((item) => {
                const Icon = item.icon;
                if (item.kind === "link") {
                  return (
                    <Link
                      key={item.href}
                      href={item.href}
                      className="group flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-xs font-medium text-muted-foreground transition-colors hover:bg-accent hover:text-accent-foreground"
                    >
                      <span className="flex min-w-0 items-center gap-2.5">
                        <Icon className="size-4 shrink-0 text-muted-foreground transition-colors group-hover:text-accent-foreground" />
                        <span className="truncate">{item.label}</span>
                      </span>
                      <ArrowUpRight className="size-3.5 shrink-0 text-muted-foreground/60 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-accent-foreground" />
                    </Link>
                  );
                }

                const isActive = activeSection === item.id;
                const isDirty = dirtySections.has(item.id);
                const isDestructive = item.tone === "destructive";

                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onSectionChange(item.id)}
                    aria-current={isActive ? "page" : undefined}
                    className={cn(
                      "flex w-full items-center justify-between rounded-lg px-2.5 py-1.5 text-left text-xs font-medium transition-colors",
                      isActive
                        ? isDestructive
                          ? "bg-destructive/10 font-semibold text-destructive"
                          : "bg-accent font-semibold text-accent-foreground"
                        : isDestructive
                          ? "text-destructive/85 hover:bg-destructive/10 hover:text-destructive"
                          : "text-muted-foreground hover:bg-accent/60 hover:text-foreground",
                    )}
                  >
                    <span className="flex min-w-0 items-center gap-2.5">
                      <Icon
                        className={cn(
                          "size-4 shrink-0",
                          isActive
                            ? isDestructive
                              ? "text-destructive"
                              : "text-foreground"
                            : isDestructive
                              ? "text-destructive/80"
                              : "text-muted-foreground",
                        )}
                      />
                      <span className="truncate">{item.label}</span>
                    </span>
                    {isDirty ? (
                      <Badge
                        variant="outline"
                        className="ml-2 h-4 border-amber-500/40 bg-amber-500/10 px-1.5 text-[10px] font-medium text-amber-700 dark:text-amber-400"
                        title={t("unsavedChanges")}
                      >
                        Chưa lưu
                      </Badge>
                    ) : null}
                  </button>
                );
              })}
            </div>
          </Fragment>
        ))}

        {filteredGroups.length === 0 ? (
          <div className="px-2 py-6 text-center text-xs text-muted-foreground">
            Không tìm thấy mục cài đặt phù hợp
          </div>
        ) : null}
      </nav>
    </div>
  );
}
