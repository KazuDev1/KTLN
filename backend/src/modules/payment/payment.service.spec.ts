import { toDecimal128 } from '@common/utils/decimal.util';
import { PaymentService } from './payment.service';

function query<T>(value: T) {
  return { exec: jest.fn().mockResolvedValue(value) };
}

describe('PaymentService repayment orchestration', () => {
  const input = {
    installmentNumber: 2,
    loanId: 'loan-1',
    idempotencyKey: 'repayment-test-0001',
    smartOtp: '012345',
    transactionPin: '123456',
  };

  function setup(existing: any = null) {
    const payments = { findOne: jest.fn().mockReturnValue(query(existing)) };
    const loans = {
      findOne: jest.fn().mockReturnValue(
        query({
          id: 'loan-1',
          borrowerId: 'borrower-1',
        }),
      ),
      findOneAndUpdate: jest.fn().mockReturnValue(
        query({
          id: 'loan-1',
          borrowerId: 'borrower-1',
        }),
      ),
      updateOne: jest.fn().mockReturnValue(query({ modifiedCount: 1 })),
    };
    const loanService = {
      getRepaymentAmountForInstallment: jest
        .fn()
        .mockResolvedValue({ amount: 1200000 }),
      repayFineractLoan: jest.fn().mockResolvedValue({ id: 'repayment-1' }),
    };
    const investorReturns = {
      allocateForRepayment: jest.fn().mockResolvedValue({ id: 'repayment-1' }),
    };
    const authService = {
      verifySmartOtp: jest.fn().mockResolvedValue({ valid: true }),
      verifyTransactionPin: jest.fn().mockResolvedValue({ valid: true }),
    };
    return {
      service: new PaymentService(
        payments as any,
        {} as any,
        loans as any,
        {} as any,
        loanService as any,
        investorReturns as any,
        authService as any,
      ),
      payments,
      loanService,
      investorReturns,
      authService,
    };
  }

  it('never accepts an amount from the client and resolves the official installment amount', async () => {
    const setupState = setup();

    await setupState.service.requestRepayment('borrower-1', input);

    expect(setupState.authService.verifyTransactionPin).toHaveBeenCalledWith(
      'borrower-1',
      '123456',
    );
    expect(
      setupState.loanService.getRepaymentAmountForInstallment,
    ).toHaveBeenCalledWith('loan-1', 'borrower-1', 2);
    expect(setupState.loanService.repayFineractLoan).toHaveBeenCalledWith(
      'loan-1',
      'borrower-1',
      1200000,
      'repayment-test-0001',
      2,
    );
  });

  it('replays a completed idempotent repayment without consuming Smart OTP again', async () => {
    const setupState = setup({
      id: 'repayment-1',
      userId: 'borrower-1',
      loanId: 'loan-1',
      type: 'REPAYMENT',
      status: 'COMPLETED',
      installmentNumber: 2,
      amount: toDecimal128(1200000),
    });

    await setupState.service.requestRepayment('borrower-1', input);

    expect(setupState.authService.verifySmartOtp).not.toHaveBeenCalled();
    expect(setupState.loanService.repayFineractLoan).not.toHaveBeenCalled();
    expect(
      setupState.investorReturns.allocateForRepayment,
    ).toHaveBeenCalledWith(expect.objectContaining({ id: 'repayment-1' }));
  });
  it('recovers missing provider breakdown on the same completed repayment before allocation', async () => {
    const state = setup({
      id: 'repayment-1',
      userId: 'borrower-1',
      loanId: 'loan-1',
      type: 'REPAYMENT',
      status: 'COMPLETED',
      installmentNumber: 2,
      amount: toDecimal128(1200000),
      principalAmount: null,
      interestAmount: null,
    });
    const recovered = {
      id: 'repayment-1',
      principalAmount: toDecimal128(1000000),
      interestAmount: toDecimal128(200000),
    };
    state.loanService.repayFineractLoan.mockResolvedValue(recovered);
    await state.service.requestRepayment('borrower-1', input);
    expect(state.loanService.repayFineractLoan).toHaveBeenCalledWith(
      'loan-1',
      'borrower-1',
      1200000,
      input.idempotencyKey,
      2,
    );
    expect(state.investorReturns.allocateForRepayment).toHaveBeenCalledWith(
      recovered,
    );
    expect(state.authService.verifySmartOtp).not.toHaveBeenCalled();
  });
});
