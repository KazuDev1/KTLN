import { PaymentController } from './payment.controller';

describe('PaymentController', () => {
  it('delegates the schedule-period repayment to the service', async () => {
    const payments = {
      requestRepayment: jest.fn().mockResolvedValue({ id: 'payment-1' }),
    };
    const smartOtp = {
      verifySmartOtp: jest.fn().mockResolvedValue({ valid: true }),
      verifyTransactionPin: jest.fn().mockResolvedValue({ valid: true }),
    };
    const controller = new PaymentController(payments as any, smartOtp as any);
    const user = { id: 'user-1' } as any;
    const input = {
      installmentNumber: 1,
      loanId: 'b4e37a93-9ec5-40e3-9f51-c21fb38a0269',
      idempotencyKey: 'repayment-test-0001',
      smartOtp: '012345',
      transactionPin: '123456',
    };

    await expect(controller.repay({ id: 'user-1' } as any, input)).resolves.toEqual({
      id: 'payment-1',
    });
    expect(payments.requestRepayment).toHaveBeenCalledWith('user-1', input);
  });

  it('does not request repayment when Smart OTP verification fails', async () => {
    const payments = { requestRepayment: jest.fn() };
    const smartOtp = {
      verifySmartOtp: jest
        .fn()
        .mockRejectedValue(new Error('SMART_OTP_REPLAYED')),
      verifyTransactionPin: jest.fn(),
    };
    const controller = new PaymentController(payments as any, smartOtp as any);

    await expect(
      controller.repay({ id: 'user-1' } as any, {
        amount: 100_000,
        loanId: 'b4e37a93-9ec5-40e3-9f51-c21fb38a0269',
        smartOtp: '012345',
        transactionPin: '123456',
        idempotencyKey: 'repayment-test-2',
      }),
    ).rejects.toThrow('SMART_OTP_REPLAYED');
    expect(payments.requestRepayment).not.toHaveBeenCalled();
  });
});
