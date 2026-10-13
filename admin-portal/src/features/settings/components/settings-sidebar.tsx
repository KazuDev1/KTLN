"use client";

import { useTranslations } from "next-intl";
import { useState, useMemo } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  Settings,
  Shield,
  KeyRound,
  Bell,
  Palette,
  Globe,
  Building,
  Users,
  History,
  Webhook,
  HardDrive,
  Server,
  Info,
  AlertTriangle,
  Search,
  CalendarClock,
  SlidersHorizontal,
  Percent,
  Timer,
} from "lucide-react";

export type SectionId =
  | "general"
  | "security"
  | "authentication"
  | "notifications"
  | "appearance"
  | "localization"
  | "organization"
  | "roles"
  | "auditLogs"
  | "apiWebhooks"
  | "storage"
  | "system"
  | "about"
  | "dangerZone"
  | "overdue"
  | "creditScoreLimits"
  | "earlySettlement"
  | "platformFee"
  | "funding";

interface NavigationItem {
  id: SectionId;
  titleKey: string;
  icon: React.ElementType;
  keywords: string[];
}

interface SettingsSidebarProps {
  activeSection: SectionId;
  onSectionChange: (id: SectionId) => void;
  dirtySections: Set<SectionId>;
}

export function SettingsSidebar({ activeSection, onSectionChange, dirtySections }: SettingsSidebarProps) {
  const t = useTranslations("settings");
  const [searchQuery, setSearchQuery] = useState("");

  const navigationItems = useMemo<NavigationItem[]>(
    () => [
      { id: "earlySettlement", titleKey: "navigation.earlySettlement", icon: Percent, keywords: ["early", "settlement", "payoff"] },
      {
        id: "general",
        titleKey: "navigation.general",
        icon: Settings,
        keywords: ["general", "system name", "company", "support", "email", "phone", "address", "website", "currency", "timezone", "tên hệ thống", "thông tin chung", "tiền tệ", "múi giờ"],
      },
      {
        id: "security",
        titleKey: "navigation.security",
        icon: Shield,
        keywords: ["security", "password", "lockout", "session", "timeout", "idle", "remember", "mật khẩu", "bảo mật", "khoá", "phiên bản"],
      },
      {
        id: "authentication",
        titleKey: "navigation.authentication",
        icon: KeyRound,
        keywords: ["authentication", "jwt", "refresh token", "mfa", "biometric", "devices", "xác thực", "thiết bị"],
      },
      {
        id: "notifications",
        titleKey: "navigation.notifications",
        icon: Bell,
        keywords: ["notifications", "email", "sms", "push", "webhook", "events", "alert", "error", "thông báo", "loan", "ekyc"],
      },
      {
        id: "overdue",
        titleKey: "navigation.overdue",
        icon: CalendarClock,
        keywords: ["overdue", "penalty", "credit score", "defaulted", "quá hạn", "phí phạt"],
      },
      {
        id: "creditScoreLimits",
        titleKey: "navigation.creditScoreLimits",
        icon: SlidersHorizontal,
        keywords: ["credit score", "loan limit", "total exposure", "max concurrent loans", "hạn mức vay", "điểm tín dụng"],
      },
      {
        id: "platformFee",
        titleKey: "navigation.platformFee",
        icon: Percent,
        keywords: ["platform fee", "service fee", "loan fee tiers", "phí nền tảng", "biểu phí"],
      },
      {
        id: "funding",
        titleKey: "navigation.funding",
        icon: Timer,
        keywords: ["funding deadline", "funding duration", "loan expiry", "gọi vốn", "thời hạn gọi vốn"],
      },
      {
        id: "appearance",
        titleKey: "navigation.appearance",
        icon: Palette,
        keywords: ["appearance", "theme", "light", "dark", "system", "density", "compact", "comfortable", "giao diện", "chủ đề", "màu"],
      },
      {
        id: "localization",
        titleKey: "navigation.localization",
        icon: Globe,
        keywords: ["localization", "language", "timezone", "regional", "format", "english", "vietnamese", "japanese", "korean", "chinese", "định dạng vùng", "ngôn ngữ"],
      },
      {
        id: "organization",
        titleKey: "navigation.organization",
        icon: Building,
        keywords: ["organization", "id", "created", "subscription", "plan", "license", "environment", "production", "staging", "development", "tổ chức", "bản quyền", "môi trường"],
      },
      {
        id: "roles",
        titleKey: "navigation.roles",
        icon: Users,
        keywords: ["roles", "permissions", "rbac", "admin", "vai trò", "phân quyền", "quyền"],
      },
      {
        id: "auditLogs",
        titleKey: "navigation.auditLogs",
        icon: History,
        keywords: ["audit logs", "history", "actions", "changes", "nhật ký kiểm toán", "nhật ký"],
      },
      {
        id: "apiWebhooks",
        titleKey: "navigation.apiWebhooks",
        icon: Webhook,
        keywords: ["api", "webhooks", "keys", "endpoint", "secret", "regenerate", "copy"],
      },
      {
        id: "storage",
        titleKey: "navigation.storage",
        icon: HardDrive,
        keywords: ["storage", "database", "redis", "minio", "disk", "usage", "health", "lưu trữ", "sức khỏe"],
      },
      {
        id: "system",
        titleKey: "navigation.system",
        icon: Server,
        keywords: ["system", "version", "node", "build", "deployment", "health", "hệ thống", "chạy"],
      },
      {
        id: "about",
        titleKey: "navigation.about",
        icon: Info,
        keywords: ["about", "license", "documentation", "repository", "support", "copyright", "giới thiệu", "bản quyền", "tài liệu"],
      },
      {
        id: "dangerZone",
        titleKey: "navigation.dangerZone",
        icon: AlertTriangle,
        keywords: ["danger zone", "restore", "reset", "export", "import", "factory", "vùng nguy hiểm", "khôi phục", "xóa"],
      },
    ],
    []
  );

  const filteredItems = useMemo(() => {
    if (!searchQuery.trim()) return navigationItems;
    const query = searchQuery.toLowerCase().trim();
    return navigationItems.filter(
      (item) =>
        t(item.titleKey).toLowerCase().includes(query) ||
        item.keywords.some((kw) => kw.includes(query))
    );
  }, [searchQuery, navigationItems, t]);

  return (
    <div className="flex flex-col gap-4">
      <div className="relative">
        <Search className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
        <Input
          placeholder={t("searchPlaceholder")}
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          className="pl-9 text-xs"
        />
      </div>
      <nav className="flex flex-col gap-0.5" aria-label="Điều hướng cài đặt">
        {filteredItems.map((item) => {
          const Icon = item.icon;
          const isActive = activeSection === item.id;
          const isDirty = dirtySections.has(item.id);

          return (
            <button
              key={item.id}
              onClick={() => onSectionChange(item.id)}
              className={cn(
                "flex items-center justify-between rounded-lg px-3 py-2.5 text-sm font-medium transition-colors hover:bg-muted text-left w-full",
                isActive
                  ? "bg-sidebar-accent text-sidebar-accent-foreground font-semibold border-l-2 border-primary rounded-l-none"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              <div className="flex items-center gap-2.5">
                <Icon className="h-4 w-4 shrink-0" />
                <span>{t(item.titleKey)}</span>
              </div>
              {isDirty ? (
                <span className="h-2 w-2 rounded-full bg-destructive animate-pulse" title={t("unsavedChanges")} />
              ) : null}
            </button>
          );
        })}
        {filteredItems.length === 0 && (
          <p className="text-center text-xs text-muted-foreground py-4">
            Không tìm thấy cài đặt
          </p>
        )}
      </nav>
    </div>
  );
}
