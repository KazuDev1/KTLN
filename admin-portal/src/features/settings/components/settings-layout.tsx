"use client";

import { useAuth } from "@/features/auth/auth-context";
import { useTranslations } from "next-intl";
import { useState, useEffect, useCallback } from "react";
import { PageContainer } from "@/components/layout/page-container";
import { SettingsSidebar, SectionId } from "./settings-sidebar";
import { AppearanceSection } from "../sections/appearance-section";
import { FontSection } from "../sections/font-section";
import { RolesSection } from "../sections/roles-section";
import { StorageSection } from "../sections/storage-section";
import { OverdueSection } from "../sections/overdue-section";
import { CreditScoreLimitsSection } from "../sections/credit-score-limits-section";
import { PlatformFeeSection } from "../sections/platform-fee-section";
import { EarlySettlementSection } from "../sections/early-settlement-section";
import { FundingSection } from "../sections/funding-section";
import { ContractSigningSection } from "../sections/contract-signing-section";
import { AiAssistantSection } from "../sections/ai-assistant-section";
import { AiPromptSection } from "../sections/ai-prompt-section";
import { AiUsageSection } from "../sections/ai-usage-section";
import { TurnstileSection } from "../sections/turnstile-section";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ChevronDown } from "lucide-react";
import { cn } from "@/lib/utils";

export function SettingsLayout() {
  const { hasPermission, user } = useAuth();
  const t = useTranslations("settings");
  const tCommon = useTranslations("common");

  const [activeSection, setActiveSection] =
    useState<SectionId>("earlySettlement");

  useEffect(() => {
    const requested = new URLSearchParams(window.location.search).get(
      "section",
    ) as SectionId | null;
    if (
      requested &&
      [
        "appearance",
        "font",
        "roles",
        "storage",
        "overdue",
        "creditScoreLimits",
        "earlySettlement",
        "platformFee",
        "funding",
        "contractSigning",
        "aiAssistant",
        "aiPrompt",
        "aiUsage",
        "turnstile",
      ].includes(requested)
    ) {
      const timer = window.setTimeout(() => setActiveSection(requested), 0);
      return () => window.clearTimeout(timer);
    }
  }, []);
  const [mobileNavOpen, setMobileNavOpen] = useState(false);
  const [dirtySections, setDirtySections] = useState<Set<SectionId>>(
    new Set(),
  );
  const [pendingSectionChange, setPendingSectionChange] =
    useState<SectionId | null>(null);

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

  const handleDirtyChange = useCallback(
    (section: SectionId, isDirty: boolean) => {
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
    },
    [],
  );

  const handleAppearanceDirtyChange = useCallback(
    (isDirty: boolean) => handleDirtyChange("appearance", isDirty),
    [handleDirtyChange],
  );
  const handleOverdueDirtyChange = useCallback(
    (isDirty: boolean) => handleDirtyChange("overdue", isDirty),
    [handleDirtyChange],
  );
  const handleCreditScoreLimitsDirtyChange = useCallback(
    (isDirty: boolean) => handleDirtyChange("creditScoreLimits", isDirty),
    [handleDirtyChange],
  );
  const handlePlatformFeeDirtyChange = useCallback(
    (isDirty: boolean) => handleDirtyChange("platformFee", isDirty),
    [handleDirtyChange],
  );
  const handleEarlySettlementDirtyChange = useCallback(
    (dirty: boolean) => handleDirtyChange("earlySettlement", dirty),
    [handleDirtyChange],
  );
  const handleFundingDirtyChange = useCallback(
    (isDirty: boolean) => handleDirtyChange("funding", isDirty),
    [handleDirtyChange],
  );
  const handleContractSigningDirtyChange = useCallback(
    (isDirty: boolean) => handleDirtyChange("contractSigning", isDirty),
    [handleDirtyChange],
  );
  const handleAiAssistantDirtyChange = useCallback(
    (isDirty: boolean) => handleDirtyChange("aiAssistant", isDirty),
    [handleDirtyChange],
  );
  const handleAiPromptDirtyChange = useCallback(
    (isDirty: boolean) => handleDirtyChange("aiPrompt", isDirty),
    [handleDirtyChange],
  );
  const handleTurnstileDirtyChange = useCallback(
    (isDirty: boolean) => handleDirtyChange("turnstile", isDirty),
    [handleDirtyChange],
  );

  const handleSectionClick = (id: SectionId) => {
    if (id === activeSection) return;
    if (dirtySections.has(activeSection)) {
      setPendingSectionChange(id);
    } else {
      setActiveSection(id);
    }
  };

  const confirmSwitchSection = () => {
    if (pendingSectionChange) {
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
        return (
          <CreditScoreLimitsSection
            onDirtyChange={handleCreditScoreLimitsDirtyChange}
          />
        );
      case "platformFee":
        return (
          <PlatformFeeSection onDirtyChange={handlePlatformFeeDirtyChange} />
        );
      case "earlySettlement":
        return (
          <EarlySettlementSection
            onDirtyChange={handleEarlySettlementDirtyChange}
          />
        );
      case "funding":
        return <FundingSection onDirtyChange={handleFundingDirtyChange} />;
      case "contractSigning":
        return (
          <ContractSigningSection onDirtyChange={handleContractSigningDirtyChange} />
        );
      case "aiAssistant":
        return (
          <AiAssistantSection
            onDirtyChange={handleAiAssistantDirtyChange}
            onOpenUsageDashboard={() => handleSectionClick("aiUsage")}
          />
        );
      case "aiPrompt":
        return <AiPromptSection onDirtyChange={handleAiPromptDirtyChange} />;
      case "aiUsage":
        return (
          <AiUsageSection
            onOpenAssistant={() => handleSectionClick("aiAssistant")}
          />
        );
      case "turnstile":
        return <TurnstileSection onDirtyChange={handleTurnstileDirtyChange} />;
      case "appearance":
        return (
          <AppearanceSection onDirtyChange={handleAppearanceDirtyChange} />
        );
      case "font":
        return <FontSection />;
      case "roles":
        return <RolesSection />;
      case "storage":
        return <StorageSection />;
      default:
        return null;
    }
  };

  if (!hasPermission("SYSTEM_CONFIG_MANAGE")) {
    return (
      <PageContainer>
        <p className="text-sm text-muted-foreground">
          Bạn không có quyền quản lý cấu hình.
        </p>
      </PageContainer>
    );
  }

  const canReadFinancial = hasPermission("FINANCIAL_DATA_READ");
  const canReadStaff = Boolean(
    user?.roles.includes("ADMIN") && hasPermission("USER_READ"),
  );

  return (
    <PageContainer className="pb-12">
      <div className="grid items-start gap-6 lg:grid-cols-[256px_minmax(0,1fr)]">
        <aside className="lg:sticky lg:top-5">
          <Button
            type="button"
            variant="outline"
            className="w-full justify-between lg:hidden"
            aria-expanded={mobileNavOpen}
            onClick={() => setMobileNavOpen((open) => !open)}
          >
            {t(`navigation.${activeSection}`)}
            <ChevronDown className={cn("size-4 transition-transform", mobileNavOpen && "rotate-180")} />
          </Button>
          <div className={cn(mobileNavOpen ? "mt-2 block" : "hidden", "lg:mt-0 lg:block")}>
          <SettingsSidebar
            activeSection={activeSection}
            onSectionChange={(section) => {
              setMobileNavOpen(false);
              handleSectionClick(section);
            }}
            dirtySections={dirtySections}
            canReadFinancial={canReadFinancial}
            canReadStaff={canReadStaff}
          />
          </div>
        </aside>

        <div className="@container/settings min-w-0 space-y-6">{renderActiveSection()}</div>
      </div>

      <Dialog
        open={pendingSectionChange !== null}
        onOpenChange={(open) => {
          if (!open) setPendingSectionChange(null);
        }}
      >
        <DialogContent>
          <DialogTitle>{t("resetTitle")}</DialogTitle>
          <DialogDescription className="mt-2 text-sm text-muted-foreground">
            {t("resetConfirmation")}
          </DialogDescription>
          <DialogFooter className="mt-5">
            <DialogClose asChild>
              <Button variant="outline">{tCommon("actions.cancel")}</Button>
            </DialogClose>
            <Button onClick={confirmSwitchSection}>{t("confirm")}</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
