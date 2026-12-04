"use client";

import Link from "next/link";
import { useCallback, useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  AlertCircle,
  ArrowUpRight,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Users,
} from "lucide-react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuth } from "@/features/auth/auth-context";
import { roleDescription, roleLabel } from "@/features/oversight/role-labels";
import { getStaffRoleCatalog } from "@/features/oversight/services/oversight-api";
import type { RoleCatalogResponse } from "@/features/oversight/types";
import {
  SettingsLoadingSkeleton,
  SettingsSection,
} from "../components/settings-primitives";

export function RolesSection() {
  const t = useTranslations("settings");
  const locale = useLocale();
  const { accessToken } = useAuth();
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);
  const [catalog, setCatalog] = useState<RoleCatalogResponse | null>(null);

  const load = useCallback(async () => {
    if (!accessToken) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError("");
    try {
      setCatalog(await getStaffRoleCatalog(accessToken));
    } catch {
      setError("Không tải được danh mục quyền.");
    } finally {
      setLoading(false);
    }
  }, [accessToken]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void load();
  }, [load]);

  const adminRole = catalog?.roles.find((role) => role.code === "ADMIN");

  if (loading && !catalog) {
    return (
      <div className="max-w-4xl">
        <SettingsLoadingSkeleton rows={4} />
      </div>
    );
  }

  return (
    <div className="max-w-4xl space-y-6">
      {error ? (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertTitle>{t("roles.title")}</AlertTitle>
          <AlertDescription className="mt-1 flex flex-wrap items-center justify-between gap-3">
            <span>{error}</span>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => void load()}
            >
              <RefreshCw className="h-3.5 w-3.5" />
              Thử lại
            </Button>
          </AlertDescription>
        </Alert>
      ) : null}

      <SettingsSection
        title={t("roles.title")}
        description={t("roles.description")}
        actions={
          <Button asChild size="sm">
            <Link href="/roles">
              {t("roles.manageButton")}
              <ArrowUpRight className="h-3.5 w-3.5" />
            </Link>
          </Button>
        }
      >
        <div className="space-y-6">
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/20 p-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <ShieldCheck className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  {t("roles.rolesCount")}
                </p>
                <p className="mt-0.5 text-xl font-bold tabular-nums text-foreground">
                  {catalog ? String(catalog.roles.length) : "—"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/20 p-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-sky-500/10 text-sky-600 dark:text-sky-400">
                <ShieldAlert className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  {t("roles.permissionsCount")}
                </p>
                <p className="mt-0.5 text-xl font-bold tabular-nums text-foreground">
                  {catalog ? String(catalog.permissions.length) : "—"}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-3 rounded-lg border border-border bg-muted/20 p-4">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-emerald-500/10 text-emerald-600 dark:text-emerald-400">
                <Users className="h-4 w-4" />
              </div>
              <div>
                <p className="text-xs font-medium text-muted-foreground">
                  {t("roles.adminCount")}
                </p>
                <p className="mt-0.5 text-xl font-bold tabular-nums text-foreground">
                  {adminRole ? String(adminRole.staffCount) : "—"}
                </p>
              </div>
            </div>
          </div>

          {catalog?.roles.length ? (
            <div className="overflow-hidden rounded-lg border border-border">
              <Table>
                <TableHeader>
                  <TableRow className="bg-muted/30 hover:bg-muted/30">
                    <TableHead>Vai trò</TableHead>
                    <TableHead>Mô tả</TableHead>
                    <TableHead className="text-right">Nhân sự</TableHead>
                    <TableHead className="text-right">Số quyền</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {catalog.roles.map((role) => (
                    <TableRow key={role.code}>
                      <TableCell className="font-medium text-foreground">
                        <div className="flex items-center gap-2">
                          <span>{roleLabel(role.code, locale)}</span>
                          <Badge
                            variant="outline"
                            className="font-mono text-[10px]"
                          >
                            {role.code}
                          </Badge>
                        </div>
                      </TableCell>
                      <TableCell className="text-xs text-muted-foreground">
                        {roleDescription(role.code, role.description, locale)}
                      </TableCell>
                      <TableCell className="text-right font-mono text-xs tabular-nums">
                        {role.activeStaffCount}/{role.staffCount}
                      </TableCell>
                      <TableCell className="text-right">
                        <Badge variant="outline" className="tabular-nums">
                          {role.permissions.length}
                        </Badge>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          ) : null}
        </div>
      </SettingsSection>
    </div>
  );
}
