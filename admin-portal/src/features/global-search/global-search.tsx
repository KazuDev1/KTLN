"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import {
  ArrowLeftRight,
  ArrowRight,
  ArrowUpRight,
  CornerDownLeft,
  FileText,
  LoaderCircle,
  Search,
  UserRound,
  X,
} from "lucide-react";
import { useAuth } from "@/features/auth/auth-context";
import { statusLabel } from "@/lib/display-labels";
import { cn } from "@/lib/utils";
import { searchGlobal, type GlobalSearchResults } from "./global-search-api";

function getInitials(name: string) {
  if (!name) return "KH";
  const words = name.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return "KH";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return (words[0][0] + words[words.length - 1][0]).toUpperCase();
}

interface NavigableOption {
  href: string;
  id: string;
  kind: "borrower" | "loan" | "transaction" | "footer";
}

export function GlobalSearch() {
  const t = useTranslations("common.header.globalSearch");
  const router = useRouter();
  const { accessToken } = useAuth();
  const [query, setQuery] = useState("");
  const [results, setResults] = useState<GlobalSearchResults | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(false);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const rootRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const abortRef = useRef<AbortController | null>(null);
  const cleanedQuery = query.trim();

  // Global Ctrl+K / Cmd+K listener
  useEffect(() => {
    const handleGlobalKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        inputRef.current?.focus();
        setOpen(true);
      }
    };
    window.addEventListener("keydown", handleGlobalKeyDown);
    return () => window.removeEventListener("keydown", handleGlobalKeyDown);
  }, []);

  // Fetch search results with debouncing
  useEffect(() => {
    if (cleanedQuery.length < 2 || !accessToken) {
      return;
    }

    const controller = new AbortController();
    abortRef.current?.abort();
    abortRef.current = controller;

    const timer = window.setTimeout(() => {
      if (controller.signal.aborted) return;
      setError(false);
      setLoading(true);
      void searchGlobal(cleanedQuery, accessToken, controller.signal)
        .then((data) => {
          if (!controller.signal.aborted) {
            setResults(data);
            setActiveIndex(-1);
          }
        })
        .catch(() => {
          if (!controller.signal.aborted) setError(true);
        })
        .finally(() => {
          if (!controller.signal.aborted) setLoading(false);
        });
    }, 250);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [accessToken, cleanedQuery]);

  // Click outside listener
  useEffect(() => {
    const onPointerDown = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("pointerdown", onPointerDown);
    return () => document.removeEventListener("pointerdown", onPointerDown);
  }, []);

  const effectiveResults = cleanedQuery.length >= 2 ? results : null;
  const hasBorrowers = Boolean(
    effectiveResults?.borrowers && effectiveResults.borrowers.length > 0,
  );
  const hasLoans = Boolean(
    effectiveResults?.loans && effectiveResults.loans.length > 0,
  );
  const hasTransactions = Boolean(
    effectiveResults?.transactions && effectiveResults.transactions.length > 0,
  );
  const hasAnyResults = hasBorrowers || hasLoans || hasTransactions;

  // Flatten options for keyboard arrow navigation
  const flatOptions = useMemo<NavigableOption[]>(() => {
    if (!effectiveResults) return [];
    const list: NavigableOption[] = [];
    effectiveResults.borrowers.forEach((item) => {
      list.push({
        id: item.id,
        kind: "borrower",
        href: `/borrowers/${encodeURIComponent(item.id)}`,
      });
    });
    effectiveResults.loans.forEach((item) => {
      list.push({
        id: item.id,
        kind: "loan",
        href: `/loans/${encodeURIComponent(item.id)}`,
      });
    });
    effectiveResults.transactions.forEach((item) => {
      list.push({
        id: item.id,
        kind: "transaction",
        href: `/payments?search=${encodeURIComponent(item.reference || item.id)}`,
      });
    });
    if (cleanedQuery.length >= 2) {
      list.push({
        id: "footer-search",
        kind: "footer",
        href: `/loan-applications?allStages=true&search=${encodeURIComponent(cleanedQuery)}`,
      });
    }
    return list;
  }, [cleanedQuery, effectiveResults]);

  const handleSelect = (href: string) => {
    setOpen(false);
    setQuery("");
    setResults(null);
    router.push(href);
  };

  const handleClear = () => {
    setQuery("");
    setResults(null);
    setError(false);
    setActiveIndex(-1);
    inputRef.current?.focus();
  };

  const onKeyDown = (event: React.KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "Escape") {
      setOpen(false);
      setActiveIndex(-1);
      inputRef.current?.blur();
      return;
    }

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      if (flatOptions.length > 0) {
        setActiveIndex((prev) => (prev + 1) % flatOptions.length);
      }
      return;
    }

    if (event.key === "ArrowUp") {
      event.preventDefault();
      setOpen(true);
      if (flatOptions.length > 0) {
        setActiveIndex(
          (prev) => (prev - 1 + flatOptions.length) % flatOptions.length,
        );
      }
      return;
    }

    if (event.key === "Enter") {
      if (open && flatOptions.length > 0) {
        event.preventDefault();
        const selected =
          activeIndex >= 0 ? flatOptions[activeIndex] : flatOptions[0];
        if (selected) {
          handleSelect(selected.href);
        }
      } else if (cleanedQuery.length >= 2) {
        event.preventDefault();
        handleSelect(
          `/loan-applications?allStages=true&search=${encodeURIComponent(cleanedQuery)}`,
        );
      }
    }
  };

  const shouldShowDropdown = open && cleanedQuery.length >= 2;

  // Track global running index for highlighting items
  let itemCounter = 0;

  return (
    <div className="group relative w-full max-w-2xl" ref={rootRef}>
      {/* Search Input Bar */}
      <div
        className={cn(
          "relative flex h-10 w-full items-center rounded-[8px] border border-border/60 bg-card px-3.5 py-1 shadow-2xs transition-all duration-150",
          "hover:border-primary/30 hover:bg-card",
          "focus-within:border-primary/40 focus-within:ring-1 focus-within:ring-primary/15",
          open && "border-primary/40 ring-1 ring-primary/15 bg-card",
        )}
      >
        <Search
          aria-hidden="true"
          className={cn(
            "h-4 w-4 shrink-0 text-muted-foreground transition-colors",
            open && "text-primary",
          )}
        />
        <input
          aria-autocomplete="list"
          aria-controls="global-search-results"
          aria-expanded={shouldShowDropdown}
          aria-label={t("label")}
          autoCapitalize="off"
          autoComplete="off"
          autoCorrect="off"
          className="h-full w-full border-none bg-transparent px-3 text-sm text-foreground shadow-none outline-none ring-0 placeholder:text-muted-foreground/75 focus:border-none focus:outline-none focus:ring-0 focus-visible:border-none focus-visible:outline-none focus-visible:ring-0 focus-visible:ring-offset-0 disabled:cursor-not-allowed disabled:opacity-50"
          data-global-search-input="true"
          data-1p-ignore="true"
          data-form-type="other"
          data-lpignore="true"
          name="global-search-query"
          onChange={(event) => {
            abortRef.current?.abort();
            setQuery(event.target.value);
            setResults(null);
            setLoading(event.target.value.trim().length >= 2);
            setError(false);
            setActiveIndex(-1);
            setOpen(true);
          }}
          onFocus={() => {
            if (cleanedQuery.length >= 2) setOpen(true);
          }}
          onKeyDown={onKeyDown}
          placeholder={t("placeholder")}
          ref={inputRef}
          role="combobox"
          spellCheck={false}
          type="text"
          value={query}
        />

        <div className="flex items-center gap-1.5 shrink-0">
          {query.length > 0 ? (
            <button
              aria-label="Xóa tìm kiếm"
              className="flex h-5 w-5 items-center justify-center rounded-full bg-muted/80 text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
              onClick={handleClear}
              type="button"
            >
              <X className="h-3 w-3" />
            </button>
          ) : null}

          <kbd
            className="pointer-events-none hidden select-none items-center rounded-md border border-border/70 bg-muted/60 px-2 py-0.5 font-mono text-[10px] font-medium text-muted-foreground shadow-2xs sm:inline-flex"
            title="Nhấn Ctrl+K hoặc Cmd+K để tìm nhanh"
          >
            Ctrl K
          </kbd>
        </div>
      </div>

      {/* Dropdown Results Card */}
      {shouldShowDropdown && (
        <div className="fixed inset-x-3 top-14 z-50 mt-1 sm:absolute sm:inset-x-auto sm:left-0 sm:right-0 sm:top-full sm:mt-2 sm:w-full">
          <div
            aria-label={t("label")}
            className="max-h-[min(75vh,32rem)] overflow-y-auto rounded-[10px] border border-border/80 bg-card/95 p-2 text-card-foreground shadow-2xl backdrop-blur-xl scrollbar-thin"
            id="global-search-results"
            role="listbox"
          >
            {loading && (
              <div className="flex items-center justify-center gap-2.5 py-8 text-sm text-muted-foreground">
                <LoaderCircle className="h-4 w-4 animate-spin text-primary" />
                <span>{t("loading")}</span>
              </div>
            )}

            {!loading && error && (
              <div
                className="py-6 text-center text-sm text-destructive"
                role="status"
              >
                {t("error")}
              </div>
            )}

            {!loading && !error && !hasAnyResults && effectiveResults && (
              <div
                className="py-8 text-center text-sm text-muted-foreground"
                role="status"
              >
                {t("empty")}
              </div>
            )}

            {!loading && !error && effectiveResults && hasAnyResults && (
              <div className="space-y-3">
                {/* 1. Nhóm Người vay */}
                {hasBorrowers && (
                  <div>
                    <div className="flex items-center justify-between px-3 py-1.5 text-xs font-semibold text-muted-foreground">
                      <div className="flex items-center gap-1.5">
                        <UserRound className="h-3.5 w-3.5 text-primary" />
                        <span>
                          {t("borrower")} ({effectiveResults.borrowers.length})
                        </span>
                      </div>
                      <button
                        className="flex items-center gap-0.5 text-[11px] font-medium text-primary transition-colors hover:underline"
                        onClick={() =>
                          handleSelect(
                            `/borrowers?search=${encodeURIComponent(cleanedQuery)}`,
                          )
                        }
                        type="button"
                      >
                        <span>{t("viewAll")}</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>

                    <div className="mt-1 space-y-1">
                      {effectiveResults.borrowers.map((borrower) => {
                        const currentIndex = itemCounter++;
                        const isFocused = currentIndex === activeIndex;
                        return (
                          <button
                            aria-selected={isFocused}
                            className={cn(
                              "flex w-full items-center gap-3.5 rounded-xl border border-transparent px-3 py-2.5 text-left transition-colors",
                              "hover:border-primary/25 hover:bg-primary/10",
                              isFocused && "border-primary/30 bg-primary/15",
                            )}
                            id={`global-search-option-${currentIndex}`}
                            key={`borrower-${borrower.id}`}
                            onClick={() =>
                              handleSelect(
                                `/borrowers/${encodeURIComponent(borrower.id)}`,
                              )
                            }
                            onMouseEnter={() => setActiveIndex(currentIndex)}
                            role="option"
                            type="button"
                          >
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full bg-primary/20 text-xs font-bold text-primary">
                              {getInitials(borrower.name)}
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold text-foreground">
                                {borrower.name}
                              </span>
                              <span className="block truncate text-xs text-muted-foreground mt-0.5">
                                {[
                                  borrower.id ? `Mã: ${borrower.id}` : "",
                                  borrower.email
                                    ? `Email: ${borrower.email}`
                                    : "",
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                            </span>
                            <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 2. Nhóm Khoản vay */}
                {hasLoans && (
                  <div
                    className={cn(
                      hasBorrowers && "border-t border-border/50 pt-2",
                    )}
                  >
                    <div className="flex items-center justify-between px-3 py-1.5 text-xs font-semibold text-muted-foreground">
                      <div className="flex items-center gap-1.5">
                        <FileText className="h-3.5 w-3.5 text-emerald-500" />
                        <span>
                          {t("loan")} ({effectiveResults.loans.length})
                        </span>
                      </div>
                      <button
                        className="flex items-center gap-0.5 text-[11px] font-medium text-primary transition-colors hover:underline"
                        onClick={() =>
                          handleSelect(
                            `/loan-applications?allStages=true&search=${encodeURIComponent(cleanedQuery)}`,
                          )
                        }
                        type="button"
                      >
                        <span>{t("viewAll")}</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>

                    <div className="mt-1 space-y-1">
                      {effectiveResults.loans.map((loan) => {
                        const currentIndex = itemCounter++;
                        const isFocused = currentIndex === activeIndex;
                        return (
                          <button
                            aria-selected={isFocused}
                            className={cn(
                              "flex w-full items-center gap-3.5 rounded-xl border border-transparent px-3 py-2.5 text-left transition-colors",
                              "hover:border-primary/25 hover:bg-primary/10",
                              isFocused && "border-primary/30 bg-primary/15",
                            )}
                            id={`global-search-option-${currentIndex}`}
                            key={`loan-${loan.id}`}
                            onClick={() =>
                              handleSelect(
                                `/loans/${encodeURIComponent(loan.id)}`,
                              )
                            }
                            onMouseEnter={() => setActiveIndex(currentIndex)}
                            role="option"
                            type="button"
                          >
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-emerald-500/25 bg-emerald-500/15 text-emerald-400">
                              <FileText className="h-4 w-4" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold text-foreground">
                                {loan.reference || loan.id}
                              </span>
                              <span className="block truncate text-xs text-muted-foreground mt-0.5">
                                {[
                                  loan.borrowerName
                                    ? `Người vay: ${loan.borrowerName}`
                                    : "",
                                  loan.status
                                    ? `Trạng thái: ${statusLabel(loan.status, "loans")}`
                                    : "",
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                            </span>
                            <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                {/* 3. Nhóm Giao dịch */}
                {hasTransactions && (
                  <div
                    className={cn(
                      (hasBorrowers || hasLoans) &&
                        "border-t border-border/50 pt-2",
                    )}
                  >
                    <div className="flex items-center justify-between px-3 py-1.5 text-xs font-semibold text-muted-foreground">
                      <div className="flex items-center gap-1.5">
                        <ArrowLeftRight className="h-3.5 w-3.5 text-blue-500" />
                        <span>
                          {t("transaction")} (
                          {effectiveResults.transactions.length})
                        </span>
                      </div>
                      <button
                        className="flex items-center gap-0.5 text-[11px] font-medium text-primary transition-colors hover:underline"
                        onClick={() =>
                          handleSelect(
                            `/payments?search=${encodeURIComponent(cleanedQuery)}`,
                          )
                        }
                        type="button"
                      >
                        <span>{t("viewAll")}</span>
                        <ArrowRight className="h-3 w-3" />
                      </button>
                    </div>

                    <div className="mt-1 space-y-1">
                      {effectiveResults.transactions.map((txn) => {
                        const currentIndex = itemCounter++;
                        const isFocused = currentIndex === activeIndex;
                        return (
                          <button
                            aria-selected={isFocused}
                            className={cn(
                              "flex w-full items-center gap-3.5 rounded-xl border border-transparent px-3 py-2.5 text-left transition-colors",
                              "hover:border-primary/25 hover:bg-primary/10",
                              isFocused && "border-primary/30 bg-primary/15",
                            )}
                            id={`global-search-option-${currentIndex}`}
                            key={`txn-${txn.id}`}
                            onClick={() =>
                              handleSelect(
                                `/payments?search=${encodeURIComponent(txn.reference || txn.id)}`,
                              )
                            }
                            onMouseEnter={() => setActiveIndex(currentIndex)}
                            role="option"
                            type="button"
                          >
                            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-full border border-blue-500/25 bg-blue-500/15 text-blue-400">
                              <ArrowLeftRight className="h-4 w-4" />
                            </span>
                            <span className="min-w-0 flex-1">
                              <span className="block truncate text-sm font-semibold text-foreground">
                                {txn.reference || txn.id}
                              </span>
                              <span className="block truncate text-xs text-muted-foreground mt-0.5">
                                {[
                                  txn.loanId ? `Khoản vay: ${txn.loanId}` : "",
                                  txn.type
                                    ? `Loại: ${statusLabel(txn.type)}`
                                    : "",
                                  txn.status
                                    ? `Trạng thái: ${statusLabel(txn.status)}`
                                    : "",
                                ]
                                  .filter(Boolean)
                                  .join(" · ")}
                              </span>
                            </span>
                            <ArrowUpRight className="h-4 w-4 shrink-0 text-muted-foreground" />
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* Footer Action: Tìm trong toàn hệ thống */}
            {cleanedQuery.length >= 2 && (
              <div className="mt-2.5 border-t border-border/50 pt-2">
                {(() => {
                  const currentIndex = itemCounter++;
                  const isFocused = currentIndex === activeIndex;
                  return (
                    <button
                      aria-selected={isFocused}
                      className={cn(
                        "flex w-full items-center justify-between rounded-xl px-3 py-2 text-xs font-medium transition-colors",
                        "hover:bg-muted/70 text-muted-foreground hover:text-foreground",
                        isFocused && "bg-muted text-foreground",
                      )}
                      id={`global-search-option-${currentIndex}`}
                      onClick={() =>
                        handleSelect(
                          `/loan-applications?allStages=true&search=${encodeURIComponent(cleanedQuery)}`,
                        )
                      }
                      onMouseEnter={() => setActiveIndex(currentIndex)}
                      role="option"
                      type="button"
                    >
                      <div className="flex items-center gap-2 truncate">
                        <Search className="h-3.5 w-3.5 text-primary shrink-0" />
                        <span className="truncate">
                          {t("searchGlobalFooter", { query: cleanedQuery })}
                        </span>
                      </div>
                      <kbd className="inline-flex items-center gap-1 rounded border border-border bg-muted/80 px-1.5 py-0.5 font-mono text-[10px] text-muted-foreground">
                        <CornerDownLeft className="h-3 w-3" />
                        <span>Enter</span>
                      </kbd>
                    </button>
                  );
                })()}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
