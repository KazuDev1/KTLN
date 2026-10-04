import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import { fractionToPercentage, percentageToFraction } from "../src/features/settings/sections/early-settlement-form.ts";

test("annual late interest editor shows 10 percent and sends the original 0.1 factor", () => {
  assert.equal(fractionToPercentage(0.1), 10);
  assert.equal(percentageToFraction(10), 0.1);
  assert.equal(percentageToFraction(2.5), 0.025);
  const source = fs.readFileSync(new URL("../src/features/settings/sections/overdue-section.tsx", import.meta.url), "utf8");
  assert(source.includes("value={fractionToPercentage(value.lateInterestAnnualRate)}"));
  assert(source.includes("normalizeLateInterestFactor(percentageToFraction(next))"));
});
const read = (locale, name) =>
  JSON.parse(
    fs.readFileSync(
      new URL(`../src/i18n/messages/${locale}/${name}.json`, import.meta.url),
      "utf8",
    ),
  );
test("admin settings distinguish overdue interest and internal default in both languages", () => {
  for (const locale of ["vi", "en"]) {
    const { overdue, funding } = read(locale, "settings");
    assert(!/phí phạt|penalty fee/i.test(JSON.stringify(overdue)));
    assert.match(
      overdue.defaultAfterHelp,
      /chính sách hệ thống|internal system policy/,
    );
    assert.match(overdue.description, /không dùng để tăng|do not increase/);
    assert.match(
      funding.extensionNote,
      /không phải gia hạn nợ|neither a Loan Extension/,
    );
  }
});
test("payment components have distinct labels and historical aggregates are unclassified", () => {
  for (const locale of ["vi", "en"]) {
    const b = read(locale, "oversight").payments.breakdown;
    assert.notEqual(b.overduePrincipalInterest, b.lateInterestOnUnpaidInterest);
    assert.match(b.penalty, /chưa phân loại|Unclassified/);
    assert.match(
      b.earlySettlementFee,
      /Phí trả nợ trước hạn|Early Settlement Fee/,
    );
  }
});
