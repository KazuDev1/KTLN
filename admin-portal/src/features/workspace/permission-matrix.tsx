"use client";

import { Fragment, useEffect, useRef, useState } from "react";
import { Check, ChevronDown, Loader2, LockKeyhole, Save } from "lucide-react";
import { useLocale } from "next-intl";
import { SectionCard } from "@/components/cards/section-card";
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
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { useAuth } from "@/features/auth/auth-context";
import {
  roleLabel,
  permissionDescription,
  permissionLabel,
} from "@/features/oversight/role-labels";
import { getStaffRoleCatalog } from "@/features/oversight/services/oversight-api";
import type { RoleCatalogResponse } from "@/features/oversight/types";
import { apiRequest } from "@/services/api-client";
import { appToast } from "@/lib/toast";
import {
  changedPermissions,
  permissionRows,
  togglePermission,
} from "./permission-matrix-model";

const leaveMessage =
  "Bạn có thay đổi quyền chưa lưu. Bỏ các thay đổi và tiếp tục?";

export function PermissionMatrix({
  catalog,
  onSaved,
}: {
  catalog: RoleCatalogResponse;
  onSaved: (role: {
    code: string;
    permissions: string[];
    revision: number;
  }) => void;
}) {
  const locale = useLocale();
  const { accessToken, user, hasPermission } = useAuth();
  const [selected, setSelected] = useState(catalog.roles[0]);
  const [draft, setDraft] = useState(selected.permissions);
  const [collapsed, setCollapsed] = useState<string[]>([]);
  const [saving, setSaving] = useState(false);
  const [switching, setSwitching] = useState(false);
  const [error, setError] = useState("");
  const saveLock = useRef(false);
  const changed = changedPermissions(selected.permissions, draft).length;
  const dirty = changed > 0;
  const canManage =
    user?.roles.includes("ADMIN") && hasPermission("USER_MANAGE");
  const rows = permissionRows(catalog, selected.code);
  const groups = [...new Set(rows.map((row) => row.group))];

  useEffect(() => {
    if (!dirty) return;
    const previousUrl = window.location.href;
    const previousState: unknown = window.history.state;
    const beforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    const click = (event: MouseEvent) => {
      const anchor =
        event.target instanceof Element
          ? event.target.closest("a[href]")
          : null;
      if (
        !(anchor instanceof HTMLAnchorElement) ||
        anchor.target === "_blank" ||
        anchor.href === window.location.href ||
        (anchor.hash && anchor.pathname === window.location.pathname)
      )
        return;
      if (saving || !window.confirm(leaveMessage)) {
        event.preventDefault();
        event.stopPropagation();
      }
    };
    const pop = (event: PopStateEvent) => {
      if (saving || !window.confirm(leaveMessage)) {
        event.stopImmediatePropagation();
        window.history.pushState(previousState, "", previousUrl);
      }
    };
    window.addEventListener("beforeunload", beforeUnload);
    window.addEventListener("popstate", pop, true);
    document.addEventListener("click", click, true);
    return () => {
      window.removeEventListener("beforeunload", beforeUnload);
      window.removeEventListener("popstate", pop, true);
      document.removeEventListener("click", click, true);
    };
  }, [dirty, saving]);

  async function selectRole(code: string) {
    if (!accessToken || (dirty && !window.confirm(leaveMessage))) return;
    setSwitching(true);
    setError("");
    try {
      const fresh = await getStaffRoleCatalog(accessToken);
      const role = fresh.roles.find((item) => item.code === code);
      if (!role) throw new Error("Không tìm thấy vai trò.");
      setSelected(role);
      setDraft(role.permissions);
    } catch {
      setError(
        "Không tải được quyền của vai trò. Các chỉnh sửa hiện tại được giữ lại.",
      );
    } finally {
      setSwitching(false);
    }
  }

  async function save() {
    if (!dirty || !canManage || saveLock.current) return;
    saveLock.current = true;
    setSaving(true);
    setError("");
    try {
      const updated = await apiRequest<{
        code: string;
        permissions: string[];
        revision: number;
      }>(
        `/api/v1/staff/roles/${encodeURIComponent(selected.code)}/permissions`,
        {
          method: "PUT",
          body: JSON.stringify({
            permissions: draft,
            revision: selected.revision ?? 0,
          }),
        },
      );
      setSelected({ ...selected, ...updated });
      setDraft(updated.permissions);
      onSaved(updated);
      try {
        localStorage.setItem("pera-rbac-updated", String(Date.now()));
      } catch {
        /* The periodic profile refresh also updates other tabs. */
      }
      window.dispatchEvent(new Event("pera:permissions-changed"));
      appToast.success({
        title: "Đã lưu quyền",
        description: "Quyền truy cập của vai trò đã được cập nhật.",
      });
    } catch (caught) {
      const message =
        caught &&
        typeof caught === "object" &&
        "message" in caught &&
        typeof caught.message === "string"
          ? caught.message
          : "Lưu thất bại. Bạn có thể thử lại với các thay đổi đang giữ.";
      setError(message);
    } finally {
      saveLock.current = false;
      setSaving(false);
    }
  }

  function checkbox(key: string, label: string) {
    const locked = selected.lockedPermissions?.includes(key);
    const outsideAuthority =
      !selected.permissions.includes(key) &&
      !user?.permissions.some((item) => item === key);
    const reason = locked
      ? "Quyền được bảo vệ cho vai trò này"
      : !canManage
        ? "Bạn không có quyền quản lý phân quyền"
        : outsideAuthority
          ? "Ngoài thẩm quyền cấp quyền hiện tại"
          : "";
    if (reason) {
      return (
        <span
          className="inline-flex max-w-44 items-center justify-center gap-1.5 text-xs text-muted-foreground"
          title={reason}
        >
          <LockKeyhole aria-hidden="true" className="h-3.5 w-3.5 shrink-0" />
          <span>
            {draft.includes(key) ? "Đã cấp · " : "Chưa cấp · "}
            {reason}
          </span>
        </span>
      );
    }
    return (
      <label className="relative inline-flex h-9 w-9 shrink-0 cursor-pointer items-center justify-center rounded-lg align-middle hover:bg-primary/5 has-[:disabled]:cursor-wait">
        <input
          type="checkbox"
          aria-label={`${label}: ${permissionLabel(key, locale)}`}
          title={permissionLabel(key, locale)}
          checked={draft.includes(key)}
          disabled={saving || switching}
          onChange={(event) =>
            setDraft(togglePermission(draft, key, event.target.checked))
          }
          className="peer sr-only"
        />
        <span
          aria-hidden="true"
          className="pointer-events-none inline-flex h-[18px] w-[18px] shrink-0 items-center justify-center rounded-[5px] border border-input bg-background text-transparent shadow-sm transition-colors peer-checked:border-primary peer-checked:bg-primary peer-checked:text-primary-foreground peer-hover:border-primary/70 peer-focus-visible:ring-2 peer-focus-visible:ring-ring peer-focus-visible:ring-offset-2 peer-focus-visible:ring-offset-background peer-disabled:border-muted peer-disabled:bg-muted peer-disabled:text-muted-foreground/40"
        >
          <Check className="h-3.5 w-3.5 stroke-[3]" />
        </span>
      </label>
    );
  }

  return (
    <SectionCard
      className="h-auto shrink-0"
      title="Ma trận quyền"
      description="Mỗi dòng là một quyền riêng, với các chức năng được áp dụng ở bên cạnh. Thay đổi chỉ áp dụng khi bấm Lưu."
    >
      <div className="mb-5 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-sm text-muted-foreground">
          <span>Đang cấp</span>
          <Badge variant="outline" className="font-mono tabular-nums text-foreground">
            {draft.length} quyền
          </Badge>
        </div>
        <div className="flex flex-wrap items-center gap-3 text-sm">
          <label
            id="permission-role-label"
            htmlFor="permission-role-select"
            className="text-xs font-medium text-muted-foreground"
          >
            Vai trò
          </label>
          <Select
            value={selected.code}
            onValueChange={(code) => void selectRole(code)}
          >
            <SelectTrigger
              id="permission-role-select"
              aria-labelledby="permission-role-label"
              className="h-9 w-full bg-background text-sm sm:w-auto sm:min-w-48"
              disabled={saving || switching}
            >
              <SelectValue placeholder="Chọn vai trò" />
            </SelectTrigger>
            <SelectContent align="end" className="min-w-48">
              {catalog.roles.map((role) => (
                <SelectItem
                  key={role.code}
                  value={role.code}
                  disabled={saving || switching}
                >
                  {roleLabel(role.code, locale)}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          {switching && (
            <Loader2
              aria-label="Đang tải quyền"
              className="h-4 w-4 animate-spin"
            />
          )}
          <Button
            size="sm"
            variant="outline"
            disabled={saving || switching}
            onClick={() => void selectRole(selected.code)}
          >
            Tải lại quyền
          </Button>
        </div>
      </div>
      <div className="overflow-hidden rounded-lg border border-border">
        <Table className="min-w-[580px]">
          <TableHeader>
            <TableRow className="bg-muted/30 hover:bg-muted/30">
              <TableHead scope="col" className="w-[35%]">
                Quyền truy cập
              </TableHead>
              <TableHead scope="col">
                Chức năng áp dụng
              </TableHead>
              <TableHead scope="col" className="w-44 text-center">
                Cấp quyền
              </TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {groups.map((group) => {
              const groupRows = rows.filter((row) => row.group === group);
              const grantedCount = groupRows.filter((row) =>
                draft.includes(row.key),
              ).length;
              return (
                <Fragment key={group}>
                  <TableRow className="bg-muted/30 hover:bg-muted/30">
                    <TableHead colSpan={3} className="p-0 text-left text-foreground">
                      <button
                        type="button"
                        className="flex w-full items-center justify-between gap-2 p-3 font-semibold"
                        aria-expanded={!collapsed.includes(group)}
                        onClick={() =>
                          setCollapsed((current) =>
                            current.includes(group)
                              ? current.filter((item) => item !== group)
                              : [...current, group],
                          )
                        }
                      >
                        <span className="flex items-center gap-2">
                          <ChevronDown
                            className={`h-4 w-4 transition-transform ${collapsed.includes(group) ? "-rotate-90" : ""}`}
                          />
                          {group}
                        </span>
                        <Badge variant="outline" className="font-mono text-[11px] font-normal">
                          {grantedCount}/{groupRows.length}
                        </Badge>
                      </button>
                    </TableHead>
                  </TableRow>
                  {!collapsed.includes(group) &&
                    groupRows.map((row) => (
                      <TableRow key={row.key}>
                        <TableHead scope="row" className="h-auto whitespace-normal p-3 text-left font-medium text-foreground">
                          {permissionLabel(row.key, locale)}
                          <span className="mt-1 block break-all text-xs font-normal text-muted-foreground">
                            {row.key}
                          </span>
                        </TableHead>
                        <TableCell className="whitespace-normal p-3 text-left text-muted-foreground">
                          {row.scopes.length ? (
                            <ul className="flex flex-wrap gap-1.5">
                              {row.scopes.map((scope) => (
                                <li
                                  key={scope}
                                  className="rounded-md bg-muted/60 px-2 py-1 text-xs"
                                >
                                  {scope}
                                </li>
                              ))}
                            </ul>
                          ) : (
                            permissionDescription(
                              row.key,
                              catalog.permissions.find(
                                (item) => item.code === row.key,
                              )?.description ?? "",
                              locale,
                            )
                          )}
                        </TableCell>
                        <TableCell className="p-3 text-center">
                          {checkbox(row.key, "Cấp quyền")}
                        </TableCell>
                      </TableRow>
                    ))}
                </Fragment>
              );
            })}
          </TableBody>
        </Table>
      </div>
      {error && (
        <p
          role="alert"
          className="mt-4 rounded-lg border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"
        >
          {error}
        </p>
      )}
      <div className="sticky bottom-0 z-10 mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-border bg-card/95 py-4 backdrop-blur">
        <p aria-live="polite" className="text-sm text-muted-foreground">
          {dirty ? `Đã thay đổi ${changed} quyền` : "Chưa có thay đổi"}
        </p>
        <div className="flex gap-2">
          <Button
            variant="outline"
            disabled={!dirty || saving || switching}
            onClick={() => {
              setDraft(selected.permissions);
              setError("");
            }}
          >
            Hủy thay đổi
          </Button>
          <Button
            disabled={!dirty || !canManage || saving || switching}
            onClick={() => void save()}
          >
            {saving ? (
              <Loader2 className="mr-2 h-4 w-4 animate-spin" />
            ) : (
              <Save className="mr-2 h-4 w-4" />
            )}
            {saving ? "Đang lưu…" : "Lưu thay đổi"}
          </Button>
        </div>
      </div>
    </SectionCard>
  );
}
