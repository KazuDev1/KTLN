"use client";

import { useTranslations } from "next-intl";
import { useState, useMemo } from "react";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";
import {
  Palette,
  Users,
  HardDrive,
  AlertTriangle,
  Search,
  CalendarClock,
  SlidersHorizontal,
  Percent,
  Timer,
} from "lucide-react";

export type SectionId =
  | "appearance"
  | "roles"
  | "storage"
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
        id: "roles",
        titleKey: "navigation.roles",
        icon: Users,
        keywords: ["roles", "permissions", "rbac", "admin", "vai trò", "phân quyền", "quyền"],
      },
      {
        id: "storage",
        titleKey: "navigation.storage",
        icon: HardDrive,
        keywords: ["storage", "database", "redis", "minio", "disk", "usage", "health", "lưu trữ", "sức khỏe"],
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
