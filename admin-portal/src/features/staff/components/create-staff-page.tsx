"use client";

import { useCallback, useEffect, useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  Lock,
  Mail,
  ShieldAlert,
  User,
  UserPlus,
} from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import { ErrorState } from "@/components/feedback/error-state";
import { useAuth } from "@/features/auth/auth-context";
import { appToast } from "@/lib/toast";
import { createStaffUser } from "../services/staff-api";
import { getStaffRoleCatalog } from "@/features/oversight/services/oversight-api";
import {
  permissionDescription,
  permissionLabel,
} from "@/features/oversight/role-labels";
import type { RoleCatalogResponse } from "@/features/oversight/types";
import { matchesFixedStaffRbacBaseline } from "@/features/oversight/staff-rbac-baseline";
import type { StaffRole } from "../types";

const FIXED_STAFF_ROLES: StaffRole[] = ["ADMIN", "EMPLOYEE"];

export function CreateStaffPage() {
  const t = useTranslations("staff");
  const locale = useLocale();
  const router = useRouter();
  const { accessToken, user } = useAuth();
  const isAdmin = user?.roles.includes("ADMIN") ?? false;

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [initialPassword, setInitialPassword] = useState("");
  const [role, setRole] = useState<StaffRole>("EMPLOYEE");
  const [showPassword, setShowPassword] = useState(false);
  const [fieldErrors, setFieldErrors] = useState<{
    fullName?: string;
    email?: string;
    initialPassword?: string;
    role?: string;
  }>({});
  const [submitting, setSubmitting] = useState(false);
  const [apiError, setApiError] = useState("");
  const [roleCatalog, setRoleCatalog] = useState<RoleCatalogResponse | null>(
    null,
  );
  const [roleCatalogLoading, setRoleCatalogLoading] = useState(true);
  const [roleCatalogError, setRoleCatalogError] = useState("");

  const loadRoleCatalog = useCallback(async () => {
    if (!accessToken || !isAdmin) {
      setRoleCatalogLoading(false);
      if (isAdmin) setRoleCatalogError(t("createPage.roleCatalogError"));
      return;
    }

    setRoleCatalogLoading(true);
    setRoleCatalogError("");
    try {
      const catalog = await getStaffRoleCatalog(accessToken);
      if (!matchesFixedStaffRbacBaseline(catalog)) {
        throw new Error("STAFF_ROLE_CATALOG_MISMATCH");
      }
      setRoleCatalog(catalog);
    } catch {
      setRoleCatalog(null);
      setRoleCatalogError(t("createPage.roleCatalogError"));
    } finally {
      setRoleCatalogLoading(false);
    }
  }, [accessToken, isAdmin, t]);

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect
    void loadRoleCatalog();
  }, [loadRoleCatalog]);

  if (!isAdmin) {
    return (
      <PageContainer>
        <ErrorState message={t("notAllowed")} />
      </PageContainer>
    );
  }

  function validate() {
    const errors: {
      fullName?: string;
      email?: string;
      initialPassword?: string;
      role?: string;
    } = {};

    const trimmedName = fullName.trim();
    if (!trimmedName) {
      errors.fullName = t("createPage.errors.fullNameRequired");
    } else if (trimmedName.length < 2) {
      errors.fullName = t("createPage.errors.fullNameTooShort");
    } else if (trimmedName.length > 120) {
      errors.fullName = t("createPage.errors.fullNameTooLong");
    }

    const trimmedEmail = email.trim();
    if (!trimmedEmail) {
      errors.email = t("createPage.errors.emailRequired");
    } else if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      errors.email = t("createPage.errors.emailInvalid");
    }

    if (!initialPassword) {
      errors.initialPassword = t("createPage.errors.passwordRequired");
    } else if (initialPassword.length < 12) {
      errors.initialPassword = t("createPage.errors.passwordTooShort");
    } else if (initialPassword.length > 128) {
      errors.initialPassword = t("createPage.errors.passwordTooLong");
    }

    if (
      !role ||
      !FIXED_STAFF_ROLES.includes(role) ||
      !roleCatalog?.roles.some((entry) => entry.code === role)
    ) {
      errors.role = t("createPage.errors.roleRequired");
    }

    return errors;
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!accessToken || submitting || roleCatalogLoading || !roleCatalog)
      return;

    setApiError("");
    const errors = validate();
    if (Object.keys(errors).length > 0) {
      setFieldErrors(errors);
      return;
    }
    setFieldErrors({});
    setSubmitting(true);

    try {
      await createStaffUser(accessToken, {
        fullName: fullName.trim(),
        email: email.trim().toLowerCase(),
        initialPassword,
        role,
      });

      appToast.success({
        title: t("createPage.successTitle"),
        description: t("createPage.successDesc"),
      });

      router.push("/users");
    } catch (err: unknown) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? err.code
          : undefined;
      const friendlyMessage =
        code === "DUPLICATE_RESOURCE"
          ? t("createPage.errors.emailExists")
          : t("createError");
      setApiError(friendlyMessage);
      appToast.error({ title: friendlyMessage });
    } finally {
      setSubmitting(false);
    }
  }

  const selectedRole = roleCatalog?.roles.find((entry) => entry.code === role);
  const permissionGroups = selectedRole
    ? [
        {
          key: "staffManagement",
          permissions: selectedRole.permissions.filter((code) =>
            ["USER_CREATE", "USER_READ", "USER_UPDATE", "USER_MANAGE"].includes(
              code,
            ),
          ),
        },
        {
          key: "support",
          permissions: selectedRole.permissions.filter(
            (code) => code === "SUPPORT_MANAGE",
          ),
        },
        {
          key: "financialRead",
          permissions: selectedRole.permissions.filter(
            (code) => code === "FINANCIAL_DATA_READ",
          ),
        },
        {
          key: "financialOperations",
          permissions: selectedRole.permissions.filter((code) =>
            [
              "DISBURSEMENT_APPROVE",
              "DISBURSEMENT_RETRY",
              "FINANCIAL_ORCHESTRATION",
              "FUNDING_RETRY",
              "FUNDING_REFUND_RETRY",
              "INVESTMENT_REFUND",
              "INVESTOR_RETURN_RECONCILE",
            ].includes(code),
          ),
        },
        {
          key: "systemConfiguration",
          permissions: selectedRole.permissions.filter(
            (code) => code === "SYSTEM_CONFIG_MANAGE",
          ),
        },
      ].filter((group) => group.permissions.length > 0)
    : [];

  return (
    <PageContainer className="flex min-h-0 flex-1 flex-col gap-4">
      <PageHeader
        actions={
          <Button asChild size="sm" variant="outline">
            <Link className="gap-1.5" href="/users">
              <ArrowLeft className="h-3.5 w-3.5" />
              <span>{t("createPage.backToList")}</span>
            </Link>
          </Button>
        }
        description={t("createPage.description")}
        eyebrow="Tài khoản nhân sự"
        title={t("createPage.title")}
      />

      <div className="flex flex-1 justify-center py-2">
        <Card className="w-full max-w-2xl border shadow-xs">
          <CardHeader className="border-b border-border/60 pb-4">
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                <UserPlus className="h-5 w-5" />
              </div>
              <div>
                <CardTitle className="text-base font-semibold text-foreground">
                  {t("createPage.cardTitle")}
                </CardTitle>
                <p className="text-xs text-muted-foreground">
                  {t("createPage.cardDescription")}
                </p>
              </div>
            </div>
          </CardHeader>

          <CardContent className="p-6">
            {apiError ? (
              <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 p-3.5 text-xs text-destructive">
                <ShieldAlert className="h-4 w-4 shrink-0 mt-0.5" />
                <div className="flex-1 font-medium">{apiError}</div>
              </div>
            ) : null}

            {roleCatalogError ? (
              <div className="mb-5 flex items-start gap-2.5 rounded-lg border border-destructive/30 bg-destructive/10 p-3.5 text-xs text-destructive">
                <ShieldAlert className="mt-0.5 h-4 w-4 shrink-0" />
                <div className="flex flex-1 items-center justify-between gap-3">
                  <span className="font-medium">{roleCatalogError}</span>
                  <Button
                    onClick={() => void loadRoleCatalog()}
                    size="sm"
                    type="button"
                    variant="outline"
                  >
                    {t("createPage.retryRoleCatalog")}
                  </Button>
                </div>
              </div>
            ) : null}

            <form className="space-y-5" onSubmit={handleSubmit}>
              {/* Họ và tên */}
              <div className="space-y-1.5">
                <label
                  className="text-sm font-medium text-foreground flex items-center justify-between"
                  htmlFor="staff-fullName"
                >
                  <span>
                    {t("createPage.fullNameLabel")}{" "}
                    <span className="text-destructive">*</span>
                  </span>
                  <span className="text-[11px] text-muted-foreground font-normal">
                    2 - 120 ký tự
                  </span>
                </label>
                <div className="relative">
                  <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-muted-foreground">
                    <User className="h-4 w-4" />
                  </div>
                  <Input
                    autoComplete="name"
                    className={`pl-9 ${fieldErrors.fullName ? "border-destructive focus-visible:ring-destructive" : ""}`}
                    disabled={submitting}
                    id="staff-fullName"
                    maxLength={120}
                    onChange={(event) => {
                      setFullName(event.target.value);
                      if (fieldErrors.fullName) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          fullName: undefined,
                        }));
                      }
                    }}
                    placeholder={t("createPage.fullNamePlaceholder")}
                    required
                    value={fullName}
                  />
                </div>
                {fieldErrors.fullName ? (
                  <p className="text-xs font-medium text-destructive">
                    {fieldErrors.fullName}
                  </p>
                ) : null}
              </div>

              {/* Email */}
              <div className="space-y-1.5">
                <label
                  className="text-sm font-medium text-foreground flex items-center justify-between"
                  htmlFor="staff-email"
                >
                  <span>
                    {t("createPage.emailLabel")}{" "}
                    <span className="text-destructive">*</span>
                  </span>
                  <span className="text-[11px] text-muted-foreground font-normal">
                    Tài khoản đăng nhập
                  </span>
                </label>
                <div className="relative">
                  <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-muted-foreground">
                    <Mail className="h-4 w-4" />
                  </div>
                  <Input
                    autoComplete="email"
                    className={`pl-9 ${fieldErrors.email ? "border-destructive focus-visible:ring-destructive" : ""}`}
                    disabled={submitting}
                    id="staff-email"
                    onChange={(event) => {
                      setEmail(event.target.value);
                      if (fieldErrors.email) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          email: undefined,
                        }));
                      }
                    }}
                    placeholder={t("createPage.emailPlaceholder")}
                    required
                    type="email"
                    value={email}
                  />
                </div>
                {fieldErrors.email ? (
                  <p className="text-xs font-medium text-destructive">
                    {fieldErrors.email}
                  </p>
                ) : null}
              </div>

              {/* Mật khẩu ban đầu */}
              <div className="space-y-1.5">
                <label
                  className="text-sm font-medium text-foreground flex items-center justify-between"
                  htmlFor="staff-password"
                >
                  <span>
                    {t("createPage.passwordLabel")}{" "}
                    <span className="text-destructive">*</span>
                  </span>
                  <span className="text-[11px] text-muted-foreground font-normal">
                    Tối thiểu 12 ký tự
                  </span>
                </label>
                <div className="relative">
                  <div className="pointer-events-none absolute inset-y-0 left-0 flex items-center pl-3 text-muted-foreground">
                    <Lock className="h-4 w-4" />
                  </div>
                  <Input
                    autoComplete="new-password"
                    className={`pl-9 pr-10 font-mono text-sm ${fieldErrors.initialPassword ? "border-destructive focus-visible:ring-destructive" : ""}`}
                    disabled={submitting}
                    id="staff-password"
                    maxLength={128}
                    minLength={12}
                    onChange={(event) => {
                      setInitialPassword(event.target.value);
                      if (fieldErrors.initialPassword) {
                        setFieldErrors((prev) => ({
                          ...prev,
                          initialPassword: undefined,
                        }));
                      }
                    }}
                    placeholder={t("createPage.passwordPlaceholder")}
                    required
                    type={showPassword ? "text" : "password"}
                    value={initialPassword}
                  />
                  <button
                    aria-label={
                      showPassword
                        ? t("createPage.hidePassword")
                        : t("createPage.showPassword")
                    }
                    className="absolute inset-y-0 right-0 flex items-center pr-3 text-muted-foreground hover:text-foreground transition-colors"
                    onClick={() => setShowPassword((prev) => !prev)}
                    type="button"
                  >
                    {showPassword ? (
                      <EyeOff className="h-4 w-4" />
                    ) : (
                      <Eye className="h-4 w-4" />
                    )}
                  </button>
                </div>
                <p className="text-[11px] text-muted-foreground">
                  {t("createPage.passwordHint")}
                </p>
                {fieldErrors.initialPassword ? (
                  <p className="text-xs font-medium text-destructive">
                    {fieldErrors.initialPassword}
                  </p>
                ) : null}
              </div>

              {/* Vai trò */}
              <div className="space-y-2">
                <label
                  className="text-sm font-medium text-foreground flex items-center justify-between"
                  htmlFor="staff-role"
                >
                  <span>
                    {t("createPage.roleLabel")}{" "}
                    <span className="text-destructive">*</span>
                  </span>
                </label>
                <Select
                  disabled={submitting || roleCatalogLoading || !roleCatalog}
                  onValueChange={(val) => setRole(val as StaffRole)}
                  value={role}
                >
                  <SelectTrigger className="w-full" id="staff-role">
                    <SelectValue
                      placeholder={
                        roleCatalogLoading
                          ? t("createPage.loadingRoleCatalog")
                          : t("createPage.rolePlaceholder")
                      }
                    />
                  </SelectTrigger>
                  <SelectContent>
                    {roleCatalog?.roles.map((entry) => (
                      <SelectItem key={entry.code} value={entry.code}>
                        <Badge
                          className={`font-semibold text-xs ${entry.code === "ADMIN" ? "border-warning/30 bg-warning/10 text-warning" : "border-primary/30 bg-primary/10 text-primary"}`}
                          variant="outline"
                        >
                          {t(`roles.${entry.code}`)}
                        </Badge>
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                {selectedRole ? (
                  <div className="space-y-3 rounded-lg border border-border/60 bg-muted/20 p-3 text-xs text-muted-foreground">
                    <p className="font-medium text-foreground">
                      {role === "ADMIN"
                        ? t("createPage.roleAdminWarning")
                        : t("createPage.roleEmployeeSummary")}
                    </p>
                    {permissionGroups.map((group) => (
                      <div key={group.key}>
                        <p className="mb-1 font-semibold text-foreground">
                          {t(`createPage.permissionGroups.${group.key}`)}
                        </p>
                        <ul className="list-inside list-disc space-y-1">
                          {group.permissions.map((permission) => {
                            const detail = roleCatalog?.permissions.find(
                              (entry) => entry.code === permission,
                            );
                            return (
                              <li key={permission}>
                                <span className="font-medium text-foreground">
                                  {permissionLabel(permission, locale)}
                                </span>
                                {detail
                                  ? ` — ${permissionDescription(permission, detail.description, locale)}`
                                  : null}
                              </li>
                            );
                          })}
                        </ul>
                      </div>
                    ))}
                    <div className="border-t border-border/60 pt-2">
                      <p className="mb-1 font-semibold text-foreground">
                        {t("createPage.roleOnlyTitle")}
                      </p>
                      <p>{t(`createPage.roleOnly.${role}`)}</p>
                    </div>
                  </div>
                ) : null}
                {fieldErrors.role ? (
                  <p className="text-xs font-medium text-destructive">
                    {fieldErrors.role}
                  </p>
                ) : null}
              </div>

              {/* Nút hành động */}
              <div className="flex items-center justify-end gap-3 pt-3 border-t border-border/60">
                <Button
                  asChild
                  disabled={submitting}
                  type="button"
                  variant="outline"
                >
                  <Link href="/users">{t("createPage.cancel")}</Link>
                </Button>
                <Button
                  className="gap-2 min-w-[140px]"
                  disabled={
                    submitting ||
                    roleCatalogLoading ||
                    !roleCatalog ||
                    !selectedRole
                  }
                  type="submit"
                >
                  {submitting ? (
                    <>
                      <div className="h-4 w-4 animate-spin rounded-full border-2 border-primary-foreground border-t-transparent" />
                      <span>{t("createPage.submitting")}</span>
                    </>
                  ) : (
                    <>
                      <CheckCircle2 className="h-4 w-4" />
                      <span>{t("createPage.submit")}</span>
                    </>
                  )}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      </div>
    </PageContainer>
  );
}
