"use client";

import { useCallback, useEffect, useState } from "react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { SectionCard } from "@/components/cards/section-card";
import { Button } from "@/components/ui/button";
import { ShieldCheck, ShieldAlert, Users } from "lucide-react";
import { useAuth } from "@/features/auth/auth-context";
import { getStaffRoleCatalog } from "@/features/oversight/services/oversight-api";
import type { RoleCatalogResponse } from "@/features/oversight/types";

export function RolesSection() {
  const t = useTranslations("settings");
  const { accessToken } = useAuth();
  const [error, setError] = useState("");
  const [catalog, setCatalog] = useState<RoleCatalogResponse | null>(null);

  const load = useCallback(async () => {
    if (!accessToken) return;
    setError("");
    try {
      setCatalog(await getStaffRoleCatalog(accessToken));
    } catch {
      setError("Không tải được danh mục quyền.");
    }
  }, [accessToken]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const adminRole = catalog?.roles.find((role) => role.code === "ADMIN");

  return (
    <SectionCard title={t("roles.title")} description={t("roles.description")}>
      <div className="space-y-6">
        {error && <p role="alert">{error} <Button onClick={() => void load()}>Thử lại</Button></p>}
        <div className="grid gap-4 sm:grid-cols-3 max-w-2xl">
          <div className="rounded-xl border border-border bg-muted/20 p-4 flex items-center gap-3">
            <div className="p-2 rounded-lg bg-primary/10 text-primary shrink-0">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">{t("roles.rolesCount")}</p>
              <p className="text-xl font-bold mt-0.5">{catalog ? String(catalog.roles.length) : "—"}</p>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-muted/20 p-4 flex items-center gap-3">
            <div className="p-2 rounded-lg bg-info/10 text-info shrink-0">
              <ShieldAlert className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">{t("roles.permissionsCount")}</p>
              <p className="text-xl font-bold mt-0.5">{catalog ? String(catalog.permissions.length) : "—"}</p>
            </div>
          </div>

          <div className="rounded-xl border border-border bg-muted/20 p-4 flex items-center gap-3">
            <div className="p-2 rounded-lg bg-success/10 text-success shrink-0">
              <Users className="h-5 w-5" />
            </div>
            <div>
              <p className="text-xs text-muted-foreground font-medium">{t("roles.adminCount")}</p>
              <p className="text-xl font-bold mt-0.5">{adminRole ? String(adminRole.staffCount) : "—"}</p>
            </div>
          </div>
        </div>

        <div>
          <Button asChild>
            <Link href="/roles">{t("roles.manageButton")}</Link>
          </Button>
        </div>
      </div>
    </SectionCard>
  );
}
