"use client";

import { ConfirmDialog } from "./confirm-dialog";
import { useTranslations } from "next-intl";

export function DeleteDialog({
  onConfirm,
  onOpenChange,
  open,
}: {
  onConfirm: () => void;
  onOpenChange: (open: boolean) => void;
  open: boolean;
}) {
  const t = useTranslations("common");

  return (
    <ConfirmDialog
      confirmLabel={t("actions.delete")}
      description={t("dialog.deleteDescription")}
      destructive
      onConfirm={onConfirm}
      onOpenChange={onOpenChange}
      open={open}
      title={t("dialog.deleteTitle")}
    />
  );
}
