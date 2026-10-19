import assert from "node:assert/strict";
import { test } from "node:test";
import {
  dashboardSummaryState,
  metricState,
} from "../src/features/analytics/dashboard-model.ts";

const metric = (overrides = {}) => ({
  id: "outstandingPrincipal",
  value: "0",
  status: "AVAILABLE",
  lastSyncedAt: null,
  ...overrides,
});

test("an API-confirmed zero outstanding balance is available without a yellow warning", () => {
  assert.equal(metricState(metric()), "available");
});

test("available financial metrics with a nonzero amount remain available", () => {
  assert.equal(
    metricState(
      metric({ value: "1250000", lastSyncedAt: "2026-10-19T10:00:00.000Z" }),
    ),
    "available",
  );
  assert.equal(
    metricState(
      metric({ id: "grossDisbursed", value: "1250000", lastSyncedAt: null }),
    ),
    "available",
  );
});

test("a missing metric or a zero marked unavailable stays unverified", () => {
  assert.equal(metricState(undefined), "unverified");
  assert.equal(metricState(metric({ status: "UNAVAILABLE" })), "unverified");
});

test("API errors stay in the dashboard error state and are not treated as zero", () => {
  assert.equal(dashboardSummaryState(false, true, null), "error");
  assert.equal(dashboardSummaryState(false, false, null), "unavailable");
});

test("a stale zero keeps its stale status instead of being presented as verified", () => {
  assert.equal(
    metricState(
      metric({ status: "STALE", lastSyncedAt: "2026-10-19T10:00:00.000Z" }),
    ),
    "stale",
  );
});
