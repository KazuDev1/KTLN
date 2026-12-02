"use client";

import { useAuth } from "@/features/auth/auth-context";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { useState, useEffect, useCallback } from "react";
import { PageContainer } from "@/components/layout/page-container";
import { SettingsSidebar, SectionId } from "./settings-sidebar";
import { AppearanceSection } from "../sections/appearance-section";
import { RolesSection } from "../sections/roles-section";
import { StorageSection } from "../sections/storage-section";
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
  const { hasPermission, user } = useAuth();
  const t = useTranslations("settings");
  const tCommon = useTranslations("common");
  const tSidebar = useTranslations("sidebar");

  const [activeSection, setActiveSection] = useState<SectionId>("earlySettlement");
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

  const handleAppearanceDirtyChange = useCallback((isDirty: boolean) => handleDirtyChange("appearance", isDirty), [handleDirtyChange]);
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
      case "roles":
        return <RolesSection />;
      case "storage":
        return <StorageSection />;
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
          <nav className="mt-3 flex flex-col gap-1 rounded-md border bg-card p-2" aria-label={tSidebar("groups.configuration")}>
            <Button asChild variant="ghost" className="justify-start"><Link href="/policy-history">{tSidebar("items.policyHistory")}</Link></Button>
            <Button asChild variant="ghost" className="justify-start"><Link href="/storage">{tSidebar("items.storage")}</Link></Button>
            {hasPermission("FINANCIAL_DATA_READ") && (
              <Button asChild variant="ghost" className="justify-start"><Link href="/fineract/savings-accounts">{tSidebar("items.savingsAccounts")}</Link></Button>
            )}
            {user?.roles.includes("ADMIN") && hasPermission("USER_READ") && (
              <Button asChild variant="ghost" className="justify-start"><Link href="/users">{tSidebar("items.staffAccounts")}</Link></Button>
            )}
          </nav>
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
