"use client";

import { useTranslations } from "next-intl";
import { useState, useEffect } from "react";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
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
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";

export function SettingsLayout() {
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

  const handleDirtyChange = (section: SectionId, isDirty: boolean) => {
    setDirtySections((prev) => {
      const next = new Set(prev);
      if (isDirty) {
        next.add(section);
      } else {
        next.delete(section);
      }
      return next;
    });
  };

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
        return <GeneralSection onDirtyChange={(isDirty) => handleDirtyChange("general", isDirty)} />;
      case "security":
        return <SecuritySection onDirtyChange={(isDirty) => handleDirtyChange("security", isDirty)} />;
      case "authentication":
        return <AuthenticationSection onDirtyChange={(isDirty) => handleDirtyChange("authentication", isDirty)} />;
      case "notifications":
        return <NotificationsSection onDirtyChange={(isDirty) => handleDirtyChange("notifications", isDirty)} />;
      case "appearance":
        return <AppearanceSection onDirtyChange={(isDirty) => handleDirtyChange("appearance", isDirty)} />;
      case "localization":
        return <LocalizationSection onDirtyChange={(isDirty) => handleDirtyChange("localization", isDirty)} />;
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

  return (
    <PageContainer className="max-w-7xl space-y-6">
      <PageHeader
        title={t("title")}
        description={t("subtitle")}
        eyebrow="Settings"
      />

      <div className="grid gap-6 lg:grid-cols-[250px_1fr] items-start">
        <aside className="lg:sticky lg:top-16">
          <SettingsSidebar
            activeSection={activeSection}
            onSectionChange={handleSectionClick}
            dirtySections={dirtySections}
          />
        </aside>

        <main className="space-y-6 min-w-0">
          {renderActiveSection()}
        </main>
      </div>

      {/* Discard Confirmation Dialog */}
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
