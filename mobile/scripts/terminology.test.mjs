import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { overdueObligationDisplayRows } from "../src/features/finance/utils/overdue-obligation-display.ts";
import { earlySettlementDisplayRows } from "../src/features/finance/utils/early-settlement-display.ts";

test("borrower overdue detail displays the two authoritative interest components and total", () => {
  const rows = overdueObligationDisplayRows({
    normalInterest: 120000,
    overduePrincipal: 10000000,
    unpaidDueInterest: 120000,
    overduePrincipalInterest: 49315,
    lateInterestOnUnpaidInterest: 329,
    violationPenalty: 0,
    unclassifiedOverdueCharges: 0,
    overdueChargeTotal: 49644,
    totalOverdueObligation: 10169644,
    componentBasis: "OUTSTANDING",
    overdueComponentStatus: "CLASSIFIED",
  });
  assert.equal(
    rows.find((r) => r.label === "Lãi trên dư nợ gốc quá hạn").amount,
    49315,
  );
  assert.equal(
    rows.find((r) => r.label === "Lãi chậm trả trên tiền lãi").amount,
    329,
  );
  assert.equal(
    rows.find((r) => r.label === "Tổng nghĩa vụ quá hạn").amount,
    10169644,
  );
  assert(!rows.some((r) => r.label === "Phạt vi phạm khác"));
});
test("legacy obligations display unclassified aggregate without inventing components", () => {
  const rows = overdueObligationDisplayRows({
    overduePrincipal: null,
    unpaidDueInterest: 0,
    overduePrincipalInterest: null,
    lateInterestOnUnpaidInterest: null,
    violationPenalty: null,
    unclassifiedOverdueCharges: 99,
    totalOverdueObligation: null,
  });
  assert.deepEqual(rows, [
    { label: "Khoản quá hạn chưa phân loại", amount: 99 },
  ]);
});
test("early settlement displays classified charges once and keeps the fee separate", () => {
  const rows = earlySettlementDisplayRows({
    outstandingPrincipal: 10000000,
    dueUnpaidInterest: 120000,
    accruedNotDueInterest: 0,
    overdueInterest: 120000,
    accruedInterest: 0,
    earlySettlementFee: 300000,
    earlySettlementRate: 0.03,
    lateFees: 49644,
    otherFees: 0,
    overduePrincipalInterest: 49315,
    lateInterestOnUnpaidInterest: 329,
    violationPenalty: 0,
    unclassifiedOverdueCharges: 0,
  });
  assert.equal(
    rows.reduce((sum, r) => sum + r.amount, 0),
    10469644,
  );
  assert.equal(
    rows.find((r) => r.label === "Phí trả nợ trước hạn (3%)").amount,
    300000,
  );
  assert(!rows.some((r) => r.label === "Khoản quá hạn chưa phân loại"));
});
test("borrower screens no longer label overdue obligations as penalty fees", () => {
  for (const name of [
    "borrower-loan-detail",
    "repayment-schedule",
    "make-payment",
    "payoff",
  ]) {
    const source = fs.readFileSync(
      new URL(
        `../src/features/finance/components/${name}-screen.tsx`,
        import.meta.url,
      ),
      "utf8",
    );
    assert(!/phí phạt|phạt quá hạn|phí chậm trả trên lãi/i.test(source), name);
  }
});
