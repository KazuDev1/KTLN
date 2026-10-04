import test from 'node:test';
import assert from 'node:assert/strict';
import { loanCompletionLabel, repaymentHistoryStatus } from '../src/features/finance/utils/loan-completion-display.ts';
test('completion labels require explicit early or maturity evidence', () => {
  assert.equal(loanCompletionLabel('SCHEDULE_COMPLETED'), 'Đã hoàn tất khoản vay');
  assert.equal(loanCompletionLabel('UNKNOWN'), 'Đã hoàn tất khoản vay');
  assert.equal(loanCompletionLabel(), 'Đã hoàn tất khoản vay');
  assert.equal(loanCompletionLabel('EARLY_SETTLEMENT'), 'Tất toán trước hạn');
  assert.equal(loanCompletionLabel('MATURITY_FULL_PAYMENT'), 'Hoàn tất tại ngày đáo hạn');
});
test('payment statuses preserve lateness, partial, overdue and unknown dates', () => {
  assert.equal(repaymentHistoryStatus('PAID_LATE', 10), 'Thanh toán trễ 10 ngày');
  assert.equal(repaymentHistoryStatus('PAID_ON_TIME', 0), 'Đã thanh toán đúng hạn');
  assert.equal(repaymentHistoryStatus('PARTIAL', null), 'Thanh toán một phần');
  assert.equal(repaymentHistoryStatus('OVERDUE', null), 'Đang quá hạn');
  assert.match(repaymentHistoryStatus('PAID_DATE_UNKNOWN', null), /chưa xác định/);
});
