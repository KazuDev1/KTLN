"use client";

import { useAuth } from "@/features/auth/auth-context";
import { useTranslations } from "next-intl";
import { useState, useEffect, useCallback } from "react";
import { PageContainer } from "@/components/layout/page-container";
import { SettingsSidebar, SectionId } from "./settings-sidebar";
import { GeneralSection } from "../sections/general-section";
import { SecuritySection } from "../sections/security-section";
import { AuthenticationSection } from "../sections/authentication-section";
import { NotificationsSection } from "../sections/notifications-section";
import { AppearanceSection } from "../sections/appearance-section";
import { LocalizationSection } from "../sections/localization-section";
import { OrganizationSection } from "../sections/organization-section";
import { RolesSection } from "../sections/roles-section";
import { AuditLogSection } from "../sections/audit-log-section";
import { ApiWebhooksSection } from "../sections/api-webhooks-section";
import { StorageSection } from "../sections/storage-section";
import { SystemSection } from "../sections/system-section";
import { AboutSection } from "../sections/about-section";
import { DangerZoneSection } from "../sections/danger-zone-section";
import { OverdueSection } from "../sections/overdue-section";
import { CreditScoreLimitsSection } from "../sections/credit-score-limits-section";
import { PlatformFeeSection } from "../sections/platform-fee-section";
import { EarlySettlementSection } from "../sections/early-settlement-section";
import { FundingSection } from "../sections/funding-section";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

export function SettingsLayout() {
  const { hasPermission } = useAuth();
  const t = useTranslations("settings");
  const tCommon = useTranslations("common");

  const [activeSection, setActiveSection] = useState<SectionId>("general");
  const [dirtySections, setDirtySections] = useState<Set<SectionId>>(new Set());
  const [pendingSectionChange, setPendingSectionChange] = useState<SectionId | null>(null);

  // Warn before browser reload or close if there are unsaved changes
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtySections.size > 0) {
        e.preventDefault();
        e.returnValue = "";
      }
    };
    window.addEventListener("beforeunload", handleBeforeUnload);
    return () => window.removeEventListener("beforeunload", handleBeforeUnload);
  }, [dirtySections]);

  const handleDirtyChange = useCallback((section: SectionId, isDirty: boolean) => {
    setDirtySections((prev) => {
      const isCurrentlyDirty = prev.has(section);
      if (isCurrentlyDirty === isDirty) {
        return prev;
      }
      const next = new Set(prev);
      if (isDirty) {
        next.add(section);
      } else {
        next.delete(section);
      }
      return next;
    });
  }, []);

  const handleGeneralDirtyChange = useCallback((isDirty: boolean) => handleDirtyChange("general", isDirty), [handleDirtyChange]);
  const handleSecurityDirtyChange = useCallback((isDirty: boolean) => handleDirtyChange("security", isDirty), [handleDirtyChange]);
  const handleAuthDirtyChange = useCallback((isDirty: boolean) => handleDirtyChange("authentication", isDirty), [handleDirtyChange]);
  const handleNotificationsDirtyChange = useCallback((isDirty: boolean) => handleDirtyChange("notifications", isDirty), [handleDirtyChange]);
  const handleAppearanceDirtyChange = useCallback((isDirty: boolean) => handleDirtyChange("appearance", isDirty), [handleDirtyChange]);
  const handleLocalizationDirtyChange = useCallback((isDirty: boolean) => handleDirtyChange("localization", isDirty), [handleDirtyChange]);
  const handleOverdueDirtyChange = useCallback((isDirty: boolean) => handleDirtyChange("overdue", isDirty), [handleDirtyChange]);
  const handleCreditScoreLimitsDirtyChange = useCallback((isDirty: boolean) => handleDirtyChange("creditScoreLimits", isDirty), [handleDirtyChange]);
  const handlePlatformFeeDirtyChange = useCallback((isDirty: boolean) => handleDirtyChange("platformFee", isDirty), [handleDirtyChange]);
  const handleEarlySettlementDirtyChange = useCallback((dirty: boolean) => handleDirtyChange("earlySettlement", dirty), [handleDirtyChange]);
  const handleFundingDirtyChange = useCallback((isDirty: boolean) => handleDirtyChange("funding", isDirty), [handleDirtyChange]);

  const handleSectionClick = (id: SectionId) => {
    // If the active section is dirty, warn the user before switching
    if (dirtySections.has(activeSection)) {
      setPendingSectionChange(id);
    } else {
      setActiveSection(id);
    }
  };

  const confirmSwitchSection = () => {
    if (pendingSectionChange) {
      // Clear dirty status of the section we are leaving
      setDirtySections((prev) => {
        const next = new Set(prev);
        next.delete(activeSection);
        return next;
      });
      setActiveSection(pendingSectionChange);
      setPendingSectionChange(null);
    }
  };

  const renderActiveSection = () => {
    switch (activeSection) {
      case "general":
        return <GeneralSection onDirtyChange={handleGeneralDirtyChange} />;
      case "security":
        return <SecuritySection onDirtyChange={handleSecurityDirtyChange} />;
      case "authentication":
        return <AuthenticationSection onDirtyChange={handleAuthDirtyChange} />;
      case "notifications":
        return <NotificationsSection onDirtyChange={handleNotificationsDirtyChange} />;
      case "overdue":
        return <OverdueSection onDirtyChange={handleOverdueDirtyChange} />;
      case "creditScoreLimits":
        return <CreditScoreLimitsSection onDirtyChange={handleCreditScoreLimitsDirtyChange} />;
      case "platformFee":
        return <PlatformFeeSection onDirtyChange={handlePlatformFeeDirtyChange} />;
      case "earlySettlement":
        return <EarlySettlementSection onDirtyChange={handleEarlySettlementDirtyChange} />;
      case "funding":
        return <FundingSection onDirtyChange={handleFundingDirtyChange} />;
      case "appearance":
        return <AppearanceSection onDirtyChange={handleAppearanceDirtyChange} />;
      case "localization":
        return <LocalizationSection onDirtyChange={handleLocalizationDirtyChange} />;
      case "organization":
        return <OrganizationSection />;
      case "roles":
        return <RolesSection />;
      case "auditLogs":
        return <AuditLogSection />;
      case "apiWebhooks":
        return <ApiWebhooksSection />;
      case "storage":
        return <StorageSection />;
      case "system":
        return <SystemSection />;
      case "about":
        return <AboutSection />;
      case "dangerZone":
        return <DangerZoneSection />;
      default:
        return null;
    }
  };

  if (!hasPermission("SYSTEM_CONFIG_MANAGE")) return <PageContainer><p>Bạn không có quyền quản lý cấu hình.</p></PageContainer>;

  return (
    <PageContainer className="max-w-7xl gap-5">
      <div className="grid items-start gap-5 lg:grid-cols-[250px_1fr]">
        <aside className="lg:sticky lg:top-16">
          <SettingsSidebar
            activeSection={activeSection}
            onSectionChange={handleSectionClick}
            dirtySections={dirtySections}
          />
        </aside>

        <main className="min-w-0 space-y-5">
          {renderActiveSection()}
        </main>
      </div>

      <Dialog open={pendingSectionChange !== null} onOpenChange={(open) => { if (!open) setPendingSectionChange(null); }}>
        <DialogContent>
          <DialogTitle>{t("resetTitle")}</DialogTitle>
          <DialogDescription className="mt-2 text-sm text-muted-foreground">
            {t("resetConfirmation")}
          </DialogDescription>
          <div className="mt-5 flex justify-end gap-2">
            <DialogClose asChild>
              <Button variant="outline">{tCommon("actions.cancel")}</Button>
            </DialogClose>
            <Button onClick={confirmSwitchSection}>
              {t("confirm")}
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
