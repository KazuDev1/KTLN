import type { ApiBorrowerObligation } from "../api/finance.api";

/** Displays backend values only; unknown historical components are never guessed. */
export function overdueObligationDisplayRows(
  obligation?: ApiBorrowerObligation,
) {
  if (!obligation) return [];
  return [
    { label: "Dư nợ gốc quá hạn", amount: obligation.overduePrincipal },
    {
      label: "Lãi đến hạn chưa thanh toán",
      amount: obligation.unpaidDueInterest,
    },
    {
      label: "Lãi trên dư nợ gốc quá hạn",
      amount: obligation.overduePrincipalInterest,
    },
    {
      label: "Lãi chậm trả trên tiền lãi",
      amount: obligation.lateInterestOnUnpaidInterest,
    },
    { label: "Phạt vi phạm khác", amount: obligation.violationPenalty },
    {
      label: "Khoản quá hạn chưa phân loại",
      amount: obligation.unclassifiedOverdueCharges,
    },
    {
      label: "Tổng nghĩa vụ quá hạn",
      amount: obligation.totalOverdueObligation,
    },
  ].filter(
    (row): row is { label: string; amount: number } =>
      row.amount != null &&
      (row.amount > 0 || row.label === "Tổng nghĩa vụ quá hạn"),
  );
}
