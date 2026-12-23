import { Injectable } from '@nestjs/common';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';

export type RepaymentScheduleItem = {
  closingPrincipal: number;
  dueAt: Date;
  installment: number;
  interest: number;
  openingPrincipal: number;
  payment: number;
  principal: number;
};

@Injectable()
export class ReducingBalanceService {
  calculate(
    principal: number,
    annualRatePercent: number,
    termMonths: number,
    startDate = new Date(),
    equalPrincipal = true,
  ): RepaymentScheduleItem[] {
    if (principal <= 0 || annualRatePercent < 0 || termMonths <= 0) {
      throw new AppException(ErrorCode.INVALID_LOAN_TERMS);
    }
    const monthlyRate = annualRatePercent / 100 / 12;
    const payment =
      equalPrincipal || monthlyRate === 0
        ? principal / termMonths
        : (principal * monthlyRate * (1 + monthlyRate) ** termMonths) /
          ((1 + monthlyRate) ** termMonths - 1);
    let outstanding = principal;
    return Array.from({ length: termMonths }, (_, index) => {
      const interest = this.money(outstanding * monthlyRate);
      const principalPart =
        index === termMonths - 1
          ? outstanding
          : Math.min(
              outstanding,
              this.money(equalPrincipal ? payment : payment - interest),
            );
      const closing = Math.max(0, outstanding - principalPart);
      const dueAt = new Date(startDate);
      dueAt.setUTCMonth(dueAt.getUTCMonth() + index + 1);
      const item = {
        closingPrincipal: this.money(closing),
        dueAt,
        installment: index + 1,
        interest: this.money(interest),
        openingPrincipal: this.money(outstanding),
        payment: this.money(principalPart + interest),
        principal: this.money(principalPart),
      };
      outstanding = item.closingPrincipal;
      return item;
    });
  }

  private money(value: number): number {
    return Math.round((value + Number.EPSILON) * 100) / 100;
  }
}
