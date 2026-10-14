/** Keep persisted decimal strings intact; missing evidence is never zero. */
export function displayValue(value: unknown): string {
  if (value == null || value === "") return "—";
  if (typeof value === "object") {
    if ("$numberDecimal" in value) return String(value.$numberDecimal);
    return JSON.stringify(value);
  }
  return String(value);
}
export function rowHref(row: Record<string, unknown>) {
  if (
    typeof row.href === "string" &&
    /^\/(?!\/)/.test(row.href) &&
    !/[\\\u0000-\u0020]/.test(row.href)
  )
    return row.href;
  if (typeof row.loanId === "string")
    return `/loan-applications/${encodeURIComponent(row.loanId)}`;
  return undefined;
}
