"use client";

import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useTranslations } from "next-intl";
import { useCallback, useEffect, useState } from "react";
import { notificationsSchema } from "../schemas/settings-schemas";
import { NotificationSettings } from "../types/settings-types";
import { Switch } from "@/components/ui/switch";
import { SectionCard } from "@/components/cards/section-card";
import { SettingsSaveBar } from "../components/settings-save-bar";
import { appToast } from "@/lib/toast";
import { useSettingsSection } from "../hooks/use-settings-section";

const defaultValues: NotificationSettings = {
  email: {
    newUser: true,
    loanSubmitted: true,
    loanApproved: true,
    loanRejected: true,
    ekycApproved: true,
    ekycRejected: true,
    riskAlert: true,
    systemError: true,
  },
  sms: {
    newUser: false,
    loanSubmitted: true,
    loanApproved: true,
    loanRejected: true,
    ekycApproved: false,
    ekycRejected: false,
    riskAlert: true,
    systemError: true,
  },
  push: {
    newUser: false,
    loanSubmitted: true,
    loanApproved: true,
    loanRejected: true,
    ekycApproved: true,
    ekycRejected: true,
    riskAlert: true,
    systemError: false,
  },
  webhook: {
    newUser: true,
    loanSubmitted: true,
    loanApproved: true,
    loanRejected: true,
    ekycApproved: true,
    ekycRejected: true,
    riskAlert: true,
    systemError: true,
  },
};

interface NotificationsSectionProps {
  onDirtyChange: (isDirty: boolean) => void;
}

export function NotificationsSection({ onDirtyChange }: NotificationsSectionProps) {
  const t = useTranslations("settings");
  const [isSaving, setIsSaving] = useState(false);

  const {
    handleSubmit,
    reset,
    setValue,
    watch,
    formState: { isDirty },
  } = useForm<NotificationSettings>({
    resolver: zodResolver(notificationsSchema),
    defaultValues,
  });

  const email = watch("email");
  const sms = watch("sms");
  const push = watch("push");
  const webhook = watch("webhook");

  useEffect(() => {
    onDirtyChange(isDirty);
  }, [isDirty, onDirtyChange]);

  const { save } = useSettingsSection<NotificationSettings>(
    "notifications",
    useCallback((value: NotificationSettings) => reset(value), [reset]),
  );

  const onSubmit = async (data: NotificationSettings) => {
    setIsSaving(true);
    try {
      await save(data);
      appToast.success({
        title: t("savedSuccess"),
        description: t("notifications.title"),
      });
      reset(data);
      onDirtyChange(false);
    } catch {
      appToast.error({
        title: t("saveError"),
      });
    } finally {
      setIsSaving(false);
    }
  };

  const handleDiscard = () => {
    reset();
    onDirtyChange(false);
    appToast.info({
      title: t("discardedSuccess"),
    });
  };

  const eventsList = [
    "newUser",
    "loanSubmitted",
    "loanApproved",
    "loanRejected",
    "ekycApproved",
    "ekycRejected",
    "riskAlert",
    "systemError",
  ] as const;

  const channels = [
    { id: "email", labelKey: "notifications.email", values: email },
    { id: "sms", labelKey: "notifications.sms", values: sms },
    { id: "push", labelKey: "notifications.push", values: push },
    { id: "webhook", labelKey: "notifications.webhook", values: webhook },
  ] as const;

  return (
    <div className="space-y-6">
      <SectionCard title={t("notifications.title")} description={t("notifications.description")}>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-sm">
            <thead>
              <tr className="border-b border-border">
                <th className="pb-3 font-semibold text-muted-foreground w-1/3">Event</th>
                {channels.map((chan) => (
                  <th key={chan.id} className="pb-3 text-center font-semibold text-muted-foreground">
                    {t(chan.labelKey)}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {eventsList.map((evt) => (
                <tr key={evt} className="border-b border-border last:border-0 hover:bg-muted/10 transition-colors">
                  <td className="py-3 font-medium text-foreground">
                    {t(`notifications.events.${evt}`)}
                  </td>
                  {channels.map((chan) => (
                    <td key={chan.id} className="py-3 text-center">
                      <div className="flex justify-center">
                        <Switch
                          checked={chan.values?.[evt] ?? false}
                          onCheckedChange={(checked) => {
                            setValue(`${chan.id}.${evt}`, checked, { shouldDirty: true });
                          }}
                        />
                      </div>
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </SectionCard>

      {isDirty ? (
        <SettingsSaveBar
          onSave={handleSubmit(onSubmit)}
          onDiscard={handleDiscard}
          isSaving={isSaving}
        />
      ) : null}
    </div>
  );
}
