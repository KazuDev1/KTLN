import type { OverdueConfiguration } from '@modules/system-settings/overdue-policy.types';
import type {
  OverduePreviewDto,
  RepaymentPreviewResponse,
} from './dto/repayment-preview.dto';
import { calculateOverdueInstallment } from './overdue-calculator';

/** Only the selected installment is unpaid. All others are paid on time. */
export function buildOverduePreview(
  preview: Pick<
    RepaymentPreviewResponse,
    'installments' | 'principal' | 'annualInterestRate'
  >,
  config: OverdueConfiguration,
): OverduePreviewDto {
  const firstChargeDay = config.gracePeriodDays + 1;
  const defaultDay = config.gracePeriodDays + config.defaultAfterDays;
  // Simulate ordinary arrears only. A default requires a separate debt snapshot.
  const days = [...new Set([1, 3, 7, 15, 30, 60, 90, firstChargeDay])]
    .filter((day) => !config.enabled || day < defaultDay)
    .sort((a, b) => a - b);
  let outstanding = preview.principal;
  const installments = preview.installments.map((period, index) => {
    const loanPrincipalOutstanding = Math.max(0, outstanding);
    outstanding -= period.principal;
    // After the next due date the loan-wide base depends on later payments.
    const nextDue = preview.installments[index + 1]?.dueDate;
    const eligibleDays =
      config.penaltyBase === 'LOAN_PRINCIPAL_OUTSTANDING' && nextDue
        ? days.filter(
            (day) =>
              period.dueDate.getTime() + day * 86_400_000 <= nextDue.getTime(),
          )
        : days;
    const charges = eligibleDays.map((daysLate) => {
      const paymentDate = new Date(period.dueDate);
      paymentDate.setUTCDate(paymentDate.getUTCDate() + daysLate);
      const estimate = calculateOverdueInstallment(
        {
          installmentNumber: period.installmentNumber,
          dueDate: period.dueDate,
          principalDue: period.principal,
          interestDue: period.interest,
          principalPaid: 0,
          interestPaid: 0,
          loanPrincipalOutstanding,
        },
        preview.annualInterestRate,
        config,
        paymentDate,
      );
      return {
        daysLate,
        overduePrincipalInterest: estimate.overduePrincipalInterest,
        lateInterestOnUnpaidInterest: estimate.lateInterestOnUnpaidInterest,
        capped: estimate.capped,
      };
    });
    return { installmentNumber: period.installmentNumber, charges };
  });
  return {
    penaltyEnabled: config.penaltyEnabled,
    gracePeriodDays: config.gracePeriodDays,
    penaltyBase: config.penaltyBase,
    installments,
  };
}
