import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { stripTypeScriptTypes } from "node:module";
import { metricState, metricFor, reportHref, chartHasValues, chartDataState, lifecycleBreakdown, dashboardSummaryState } from "../src/features/analytics/dashboard-model.ts";

test("dashboard preserves unknown, stale and genuine zero values", () => {
  assert.equal(metricState({status: "UNAVAILABLE", value: "0"}), "unverified");
  assert.equal(metricState({status: "AVAILABLE", value: null}), "unverified");
  assert.equal(metricState({status: "AVAILABLE", value: "bad"}), "unverified");
  assert.equal(metricState({status: "AVAILABLE", value: "0"}), "available");
  assert.equal(metricState({status: "STALE", value: "12"}), "stale");
  assert.equal(metricState(undefined), "unverified");
  assert.equal(metricState({id: "outstandingPrincipal", status: "AVAILABLE", value: "0", lastSyncedAt: null}), "available");
  assert.equal(metricState({id: "outstandingPrincipal", status: "AVAILABLE", value: "12", lastSyncedAt: null}), "available");
});
test("period, lifetime and snapshot metrics cannot be substituted for each other", () => {
  const metric = {id: "outstandingPrincipal", timeBasis: "CURRENT_SNAPSHOT"};
  assert.equal(metricFor({metrics: [metric]}, metric.id, "SELECTED_PERIOD"), undefined);
  assert.equal(metricFor({metrics: [metric]}, metric.id, "CURRENT_SNAPSHOT"), metric);
  const cumulative = {id: "totalDisbursed", timeBasis: "ALL_HISTORY"};
  assert.equal(metricFor({metrics: [cumulative]}, cumulative.id, "CURRENT_SNAPSHOT"), undefined);
  assert.equal(metricFor({metrics: [cumulative]}, cumulative.id, "ALL_HISTORY"), cumulative);
});
test("report drilldowns preserve the selected period and report kind", () => {
  const period = {from: "2026-10-01", to: "2026-10-12", bucket: "day"};
  const href = reportHref("/reports?kind=repayments", period);
  const url = new URL(href, "http://localhost");
  assert.equal(url.searchParams.get("kind"), "repayments");
  for (const [key, value] of Object.entries(period)) assert.equal(url.searchParams.get(key), value);
  assert.equal(reportHref("/loan-applications?status=FUNDING", period), "/loan-applications?status=FUNDING");
  assert.ok(reportHref(undefined, period).includes("from=2026-10-01"));
});
test("charts reject missing values instead of coercing them to zero", () => {
  for (const value of [null, undefined, "", "bad", "Infinity"]) assert.equal(chartHasValues([{date: "2026-10-01", repayment: value}], ["repayment"]), false);
  assert.equal(chartHasValues([{date: "2026-10-01", repayment: "0"}], ["repayment"]), true);
  assert.equal(chartHasValues([], ["repayment"]), false);
});
test("chart states distinguish empty, zero-only, unavailable and populated data", () => {
  assert.equal(chartDataState([], ["count"], false), "empty");
  assert.equal(chartDataState([{date: "2026-10-01", value: "0"}], ["value"], false, true), "empty");
  assert.equal(chartDataState([{date: "2026-10-01", value: null}], ["value"], false), "unavailable");
  assert.equal(chartDataState([{date: "2026-10-01", value: "2"}], ["value"], true), "unavailable");
  assert.equal(chartDataState([{date: "2026-10-01", value: "2"}], ["value"], false), "available");
});
test("lifecycle breakdown maps known states and combines aliases and unknowns", () => {
  assert.deepEqual(lifecycleBreakdown([
    {_id: "ACTIVE", count: 2},
    {_id: "RESCHEDULED", count: 3},
    {_id: "DEFAULTED", count: 1},
    {_id: "CANCELLED", count: 1},
    {_id: "EXPIRED", count: 2},
    {_id: "LEGACY_STATE", count: 4},
  ]), [
    {status: "Đang trả nợ", count: 5},
    {status: "Nợ xấu", count: 1},
    {status: "Đã hủy", count: 1},
    {status: "Hết hạn", count: 2},
    {status: "Khác", count: 4},
  ]);
});
test("dashboard exposes a retryable API error state", () => {
  assert.equal(dashboardSummaryState(false, true, null), "error");
});
const formatSource = readFileSync(new URL("../src/features/analytics/analytics-format.ts", import.meta.url), "utf8").replace('"@/lib/business-format"', JSON.stringify(new URL("../src/lib/business-format.ts", import.meta.url).href));
const {
  money,
  datePreset,
  vietnamToday,
  spreadsheetCell,
} = await import(`data:text/javascript;base64,${Buffer.from(stripTypeScriptTypes(formatSource)).toString("base64")}`);
test("money formatting preserves decimal and values above Number safe integer", () => {
  assert.equal(money("9007199254740993.25"), "9.007.199.254.740.993,25 đ");
  assert.equal(money("-0.25"), "-0,25 đ");
  assert.equal(money("-9007199254740993.25"), "-9.007.199.254.740.993,25 đ");
  assert.equal(money("-0.00"), "0 đ");
  assert.equal(money(null), "Chưa có dữ liệu");
  assert.equal(money("bad"), "Chưa có dữ liệu");
});
test("VN date changes at local midnight; preset includes today", () => {
  const now = new Date("2026-10-10T18:00:00Z");
  assert.equal(vietnamToday(now), "2026-10-11");
  assert.deepEqual(datePreset(7, now), {
    from: "2026-10-05",
    to: "2026-10-11",
    bucket: "day",
  });
});
test("XLSX formula injection neutralized including control prefixes", () => {
  for (const value of ["=1+1", "+cmd", "-cmd", "@cmd", "\t=cmd"])
    assert.equal(spreadsheetCell(value), `'${value}`);
  assert.equal(spreadsheetCell("12.25"), "12.25");
});
