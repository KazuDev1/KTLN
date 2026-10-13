"use client";
import { useLocale, useTranslations } from "next-intl";
import { roleLabel, permissionLabel, permissionDescription } from "@/features/oversight/role-labels";
import { CheckCircle2, Minus } from "lucide-react";
import { SectionCard } from "@/components/cards/section-card";
import type { RoleCatalogResponse } from "@/features/oversight/types";

export function PermissionMatrix({
  catalog,
}: {
  catalog: RoleCatalogResponse;
}) {
  const t = useTranslations("workspace");
  const locale = useLocale();
  return (
    <SectionCard className="h-auto shrink-0" title={t("permissionMatrix")} description={locale === "vi" ? "Quyền được cấp theo vai trò và kiểm soát bởi hệ thống. Danh mục vai trò hiện tại được định nghĩa sẵn." : t("staticRbac")}>
      <div className="overflow-x-auto">
        <table className="w-full min-w-[560px] text-sm">
          <thead>
            <tr>
              <th className="p-3 text-left">{locale === "vi" ? "Quyền hạn" : "Permission"}</th>
              {catalog.roles.map((role) => (
                <th className="p-3 text-left" key={role.code}>
                  <span title={role.code}>{roleLabel(role.code, locale)}</span>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {catalog.permissions.map((permission) => (
              <tr className="border-t" key={permission.code}>
                <th className="p-3 text-left font-normal">
                  <span title={permission.code}>{permissionLabel(permission.code, locale)}</span>
                  <p className="text-xs text-muted-foreground">
                    {permissionDescription(permission.code, permission.description, locale)}
                  </p>
                </th>
                {catalog.roles.map((role) => (
                  <td className="p-3" key={role.code}>
                    {role.permissions.includes(permission.code) ? (
                      <CheckCircle2
                        aria-label={t("granted")}
                        className="h-4 w-4 text-success"
                      />
                    ) : (
                      <Minus
                        aria-label={t("notGranted")}
                        className="h-4 w-4 text-muted-foreground"
                      />
                    )}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </SectionCard>
  );
}
