"use client";

import { useEffect, useMemo, useState } from "react";
import { Banknote, Eye, Landmark, Percent } from "lucide-react";
import { SummaryCard } from "@/components/cards/summary-card";
import { EmptyState } from "@/components/feedback/empty-state";
import { ErrorState } from "@/components/feedback/error-state";
import { TableSkeleton } from "@/components/feedback/skeleton-presets";
import { PageContainer } from "@/components/layout/page-container";
import { PageHeader } from "@/components/layout/page-header";
import {
  FilterCard,
  FilterSearch,
  RefreshToolbarButton,
} from "@/components/toolbar/filter-card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { useAuth } from "@/features/auth/auth-context";
import { formatProductName } from "@/features/loans/loan-formatters";
import { displayError } from "@/lib/display-error";
import { semanticBadgeClass } from "@/lib/status-badge";
import { getLoanProducts } from "../services/fineract-api";
import type { LoanProduct } from "../types";

const money = new Intl.NumberFormat("vi-VN");

function translateFineractTerm(value: string | null): string {
  if (!value) return "—";
  const normalized = value.trim().toLowerCase();
  const labels: Record<string, string> = {
    months: "tháng",
    days: "ngày",
    weeks: "tuần",
    years: "năm",
    "per month": "%/tháng",
    "per year": "%/năm",
    "equal installments": "Trả góp đều",
    "equal principal payments": "Gốc đều hàng kỳ",
    "declining balance": "Dư nợ giảm dần",
    flat: "Lãi phẳng",
    "same as repayment period": "Theo kỳ trả nợ",
    daily: "Theo ngày",
    disbursement: "Khi giải ngân",
    "% amount": "% số tiền vay",
    "percentage of amount": "% số tiền vay",
    "percentage of amount + interest": "% (gốc + lãi)",
    "percentage of interest": "% tiền lãi",
    "specified due date": "Theo kỳ hạn định sẵn",
    "overdue installment": "Kỳ trả nợ quá hạn",
    "installment fee": "Theo kỳ trả nợ",
  };
  return labels[normalized] ?? value;
}

const PRODUCT_DESCRIPTIONS: Record<string, string> = {
  "flexible personal consumer loan for p2p lending":
    "Khoản vay tiêu dùng cá nhân linh hoạt trên nền tảng P2P",
  "unsecured salary-based personal loan":
    "Khoản vay tín chấp cá nhân theo lương",
  "long-term housing purchase, construction, or renovation loan":
    "Khoản vay dài hạn mua, xây dựng hoặc sửa chữa nhà ở",
  "vehicle purchase financing":
    "Khoản vay mua phương tiện đi lại",
  "small business financing via p2p marketplace":
    "Khoản vay vốn kinh doanh nhỏ qua sàn kết nối P2P",
};

const CHARGE_NAMES: Record<string, string> = {
  "p2p platform service fee": "Phí dịch vụ nền tảng P2P",
  "platform service fee": "Phí dịch vụ nền tảng",
  "late payment fee": "Phí phạt trả chậm",
  "overdue penalty": "Phí phạt quá hạn",
  "early settlement fee": "Phí tất toán trước hạn",
};

function translateProductDescription(description: string | null): string | null {
  if (!description) return null;
  return PRODUCT_DESCRIPTIONS[description.trim().toLowerCase()] ?? description;
}

function translateChargeName(name: string | null, id: number): string {
  if (!name) return `Phí #${id}`;
  return CHARGE_NAMES[name.trim().toLowerCase()] ?? name;
}

function formatChargeValue(
  amount: number,
  chargeCalculationType: string | null,
  currencyCode: string,
): string {
  const calc = (chargeCalculationType ?? "").toLowerCase();
  if (calc.includes("percent") || calc.includes("%")) {
    return `${amount}%`;
  }
  return `${money.format(amount)} ${currencyCode}`;
}

function formatPrincipalRange(product: LoanProduct): string {
  const min = product.minPrincipal ?? product.principal;
  const max = product.maxPrincipal ?? product.principal;
  if (min === max) return `${money.format(min)} ${product.currencyCode}`;
  return `${money.format(min)} – ${money.format(max)} ${product.currencyCode}`;
}

function formatTermRange(product: LoanProduct): string {
  const unit = translateFineractTerm(product.repaymentFrequency);
  const min = product.minNumberOfRepayments ?? product.numberOfRepayments;
  const max = product.maxNumberOfRepayments ?? product.numberOfRepayments;
  const step = product.repaymentEvery > 1 ? ` (mỗi ${product.repaymentEvery} ${unit})` : "";
  if (min === max) return `${min} ${unit}${step}`;
  return `${min} – ${max} ${unit}${step}`;
}

function formatInterestRange(product: LoanProduct): string {
  const unit = translateFineractTerm(product.interestRateFrequency);
  const suffix = unit.startsWith("%") ? unit : `% (${unit})`;
  if (product.minInterestRatePerPeriod === product.maxInterestRatePerPeriod) {
    return `${product.interestRatePerPeriod}${suffix}`;
  }
  return `${product.minInterestRatePerPeriod} – ${product.maxInterestRatePerPeriod}${suffix}`;
}

function isProductActive(status: string): boolean {
  return status.toLowerCase().includes("active");
}

export function BankingLoanProductsPage() {
  const { accessToken } = useAuth();
  const [items, setItems] = useState<LoanProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [selectedProduct, setSelectedProduct] = useState<LoanProduct | null>(null);
  const [refreshNonce, setRefreshNonce] = useState(0);

  const reload = () => {
    setLoading(true);
    setError(null);
    setRefreshNonce((count) => count + 1);
  };

  useEffect(() => {
    if (!accessToken) return;
    let active = true;
    getLoanProducts(accessToken, 1, 50)
      .then((response) => {
        if (!active) return;
        setItems(response.data);
        setError(null);
      })
      .catch((caught: unknown) => {
        if (!active) return;
        setError(
          caught instanceof Error
            ? displayError(caught.message)
            : "Không thể tải danh sách sản phẩm vay từ Fineract.",
        );
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [accessToken, refreshNonce]);

  const filteredItems = useMemo(() => {
    const keyword = search.trim().toLowerCase();
    if (!keyword) return items;
    return items.filter((item) => {
      const viName = formatProductName(item.name, item.id);
      const viDesc = translateProductDescription(item.description) ?? "";
      return [item.id, item.shortName, item.name, viName, item.description ?? "", viDesc]
        .join(" ")
        .toLowerCase()
        .includes(keyword);
    });
  }, [items, search]);

  const principalSummary = useMemo(() => {
    if (!items.length) return "—";
    const mins = items.map((p) => p.minPrincipal ?? p.principal);
    const maxs = items.map((p) => p.maxPrincipal ?? p.principal);
    return `${money.format(Math.min(...mins))} – ${money.format(Math.max(...maxs))} VND`;
  }, [items]);

  const interestSummary = useMemo(() => {
    if (!items.length) return "—";
    const mins = items.map((p) => p.minInterestRatePerPeriod);
    const maxs = items.map((p) => p.maxInterestRatePerPeriod);
    return `${Math.min(...mins)}% – ${Math.max(...maxs)}%`;
  }, [items]);

  return (
    <PageContainer className="flex min-h-0 flex-1 flex-col gap-3.5">
      <PageHeader
        description="Danh mục sản phẩm vay đang hoạt động được đồng bộ từ lõi ngân hàng Apache Fineract."
        eyebrow="LÕI NGÂN HÀNG FINERACT"
        title="Ngân hàng & Sản phẩm vay"
      />

      <section
        aria-label="Tổng quan sản phẩm vay Fineract"
        className="grid shrink-0 grid-cols-1 gap-4 sm:grid-cols-3"
      >
        <SummaryCard label="Tổng sản phẩm vay">
          <div className="flex items-center justify-between">
            <strong className="text-2xl font-bold tracking-tight tabular-nums text-foreground">
              {loading ? "—" : money.format(items.length)}
            </strong>
            <div className="rounded-lg border border-border/60 bg-primary/10 p-2">
              <Landmark className="h-4 w-4 text-primary" aria-hidden="true" />
            </div>
          </div>
        </SummaryCard>

        <SummaryCard label="Khoảng hạn mức vay">
          <div className="flex items-center justify-between gap-2">
            <strong className="text-base font-bold tracking-tight tabular-nums text-foreground">
              {loading ? "—" : principalSummary}
            </strong>
            <div className="shrink-0 rounded-lg border border-border/60 bg-emerald-500/10 p-2">
              <Banknote
                className="h-4 w-4 text-emerald-600 dark:text-emerald-400"
                aria-hidden="true"
              />
            </div>
          </div>
        </SummaryCard>

        <SummaryCard label="Khoảng lãi suất">
          <div className="flex items-center justify-between">
            <strong className="text-2xl font-bold tracking-tight tabular-nums text-foreground">
              {loading ? "—" : interestSummary}
            </strong>
            <div className="rounded-lg border border-border/60 bg-sky-500/10 p-2">
              <Percent
                className="h-4 w-4 text-sky-600 dark:text-sky-400"
                aria-hidden="true"
              />
            </div>
          </div>
        </SummaryCard>
      </section>

      <FilterCard>
        <FilterSearch
          label="Tìm theo tên, mã sản phẩm..."
          onChange={setSearch}
          placeholder="Tìm theo tên, mã sản phẩm..."
          value={search}
        />
        <RefreshToolbarButton loading={loading} onClick={reload} />
      </FilterCard>

      {loading ? (
        <TableSkeleton rows={5} />
      ) : error ? (
        <ErrorState message={error} onAction={reload} />
      ) : filteredItems.length === 0 ? (
        <Card className="flex min-h-[20rem] flex-1 flex-col overflow-hidden">
          <div className="flex flex-1 items-center justify-center p-8">
            <EmptyState
              message="Chưa có sản phẩm vay nào phù hợp từ Apache Fineract."
              title="Sản phẩm vay Fineract"
            />
          </div>
        </Card>
      ) : (
        <Card className="flex min-h-0 flex-1 flex-col overflow-hidden">
          <div className="min-h-0 flex-1 overflow-auto">
            <Table>
              <TableHeader>
                <TableRow className="hover:bg-transparent">
                  <TableHead className="w-14 text-center">STT</TableHead>
                  <TableHead>Mã SP</TableHead>
                  <TableHead>Tên sản phẩm vay</TableHead>
                  <TableHead>Hạn mức vay</TableHead>
                  <TableHead>Kỳ hạn</TableHead>
                  <TableHead>Lãi suất</TableHead>
                  <TableHead>Phương thức tính</TableHead>
                  <TableHead>Trạng thái</TableHead>
                  <TableHead className="text-right">Chi tiết</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {filteredItems.map((product, index) => {
                  const active = isProductActive(product.status);
                  const displayName = formatProductName(product.name, product.id);
                  const displayDescription = translateProductDescription(product.description);
                  return (
                    <TableRow key={product.id}>
                      <TableCell className="text-center font-mono text-xs text-muted-foreground tabular-nums">
                        {index + 1}
                      </TableCell>
                      <TableCell>
                        <div className="flex items-center gap-2">
                          <Badge className="font-mono" variant="outline">
                            {product.shortName}
                          </Badge>
                          <span className="font-mono text-xs text-muted-foreground">
                            #{product.id}
                          </span>
                        </div>
                      </TableCell>
                      <TableCell>
                        <div className="font-medium text-foreground">{displayName}</div>
                        {displayDescription ? (
                          <div className="max-w-xs truncate text-xs text-muted-foreground">
                            {displayDescription}
                          </div>
                        ) : null}
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">
                        {formatPrincipalRange(product)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">
                        {formatTermRange(product)}
                      </TableCell>
                      <TableCell className="whitespace-nowrap tabular-nums">
                        {formatInterestRange(product)}
                      </TableCell>
                      <TableCell>
                        <div className="text-sm text-foreground">
                          {translateFineractTerm(product.amortizationType)}
                        </div>
                        <div className="text-xs text-muted-foreground">
                          {translateFineractTerm(product.interestType)}
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge
                          className={semanticBadgeClass(active ? "success" : "neutral")}
                          variant="outline"
                        >
                          {active ? "Đang hoạt động" : product.status}
                        </Badge>
                      </TableCell>
                      <TableCell className="text-right">
                        <Button
                          onClick={() => setSelectedProduct(product)}
                          size="sm"
                          variant="outline"
                        >
                          <Eye className="h-3.5 w-3.5" />
                          Xem
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          </div>
        </Card>
      )}

      <Dialog
        onOpenChange={(open) => {
          if (!open) setSelectedProduct(null);
        }}
        open={Boolean(selectedProduct)}
      >
        <DialogContent className="max-h-[85vh] max-w-2xl overflow-y-auto">
          {selectedProduct ? (
            <>
              <DialogHeader>
                <DialogTitle className="flex items-center gap-2">
                  <span>{formatProductName(selectedProduct.name, selectedProduct.id)}</span>
                  <Badge className="font-mono" variant="outline">
                    {selectedProduct.shortName} · #{selectedProduct.id}
                  </Badge>
                </DialogTitle>
                <DialogDescription>
                  {translateProductDescription(selectedProduct.description) ||
                    "Cấu hình chi tiết sản phẩm vay trên Apache Fineract."}
                </DialogDescription>
              </DialogHeader>

              <div className="grid grid-cols-1 gap-3 text-sm sm:grid-cols-2">
                <div className="rounded-lg border border-border/70 bg-muted/30 p-3">
                  <p className="text-xs text-muted-foreground">Hạn mức mặc định</p>
                  <p className="mt-1 font-semibold tabular-nums">
                    {money.format(selectedProduct.principal)} {selectedProduct.currencyCode}
                  </p>
                </div>
                <div className="rounded-lg border border-border/70 bg-muted/30 p-3">
                  <p className="text-xs text-muted-foreground">Khoảng hạn mức</p>
                  <p className="mt-1 font-semibold tabular-nums">
                    {formatPrincipalRange(selectedProduct)}
                  </p>
                </div>
                <div className="rounded-lg border border-border/70 bg-muted/30 p-3">
                  <p className="text-xs text-muted-foreground">Kỳ hạn trả nợ</p>
                  <p className="mt-1 font-semibold tabular-nums">
                    {formatTermRange(selectedProduct)} (mặc định {selectedProduct.numberOfRepayments})
                  </p>
                </div>
                <div className="rounded-lg border border-border/70 bg-muted/30 p-3">
                  <p className="text-xs text-muted-foreground">Lãi suất</p>
                  <p className="mt-1 font-semibold tabular-nums">
                    {formatInterestRange(selectedProduct)} (mặc định{" "}
                    {selectedProduct.interestRatePerPeriod}%)
                  </p>
                </div>
                <div className="rounded-lg border border-border/70 bg-muted/30 p-3">
                  <p className="text-xs text-muted-foreground">Phương thức khấu hao</p>
                  <p className="mt-1 font-medium">
                    {translateFineractTerm(selectedProduct.amortizationType)}
                  </p>
                </div>
                <div className="rounded-lg border border-border/70 bg-muted/30 p-3">
                  <p className="text-xs text-muted-foreground">Phương thức tính lãi</p>
                  <p className="mt-1 font-medium">
                    {translateFineractTerm(selectedProduct.interestType)} ·{" "}
                    {translateFineractTerm(selectedProduct.interestCalculationPeriodType)}
                  </p>
                </div>
              </div>

              <div className="space-y-2 pt-2">
                <h4 className="text-sm font-semibold text-foreground">
                  Biểu phí & Phạt gắn kèm ({selectedProduct.charges.length})
                </h4>
                {selectedProduct.charges.length === 0 ? (
                  <p className="text-xs text-muted-foreground">
                    Sản phẩm này chưa gắn biểu phí Fineract nào.
                  </p>
                ) : (
                  <div className="overflow-hidden rounded-lg border border-border/70">
                    <Table>
                      <TableHeader>
                        <TableRow className="hover:bg-transparent">
                          <TableHead>Tên phí</TableHead>
                          <TableHead>Thời điểm thu</TableHead>
                          <TableHead>Cách tính</TableHead>
                          <TableHead className="text-right">Giá trị</TableHead>
                        </TableRow>
                      </TableHeader>
                      <TableBody>
                        {selectedProduct.charges.map((charge) => (
                          <TableRow key={charge.id}>
                            <TableCell className="font-medium">
                              {translateChargeName(charge.name, charge.id)}
                              {charge.penalty ? (
                                <Badge className="ml-2" variant="outline">
                                  Phạt
                                </Badge>
                              ) : null}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {translateFineractTerm(charge.chargeTimeType)}
                            </TableCell>
                            <TableCell className="text-xs text-muted-foreground">
                              {translateFineractTerm(charge.chargeCalculationType)}
                            </TableCell>
                            <TableCell className="text-right font-mono tabular-nums">
                              {formatChargeValue(
                                charge.amount,
                                charge.chargeCalculationType,
                                selectedProduct.currencyCode,
                              )}
                            </TableCell>
                          </TableRow>
                        ))}
                      </TableBody>
                    </Table>
                  </div>
                )}
              </div>
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </PageContainer>
  );
}
