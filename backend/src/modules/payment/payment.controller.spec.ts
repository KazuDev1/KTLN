import { PaymentController } from './payment.controller';

describe('PaymentController', () => {
  it('delegates the schedule-period repayment to the service', async () => {
    const payments = {
      requestRepayment: jest.fn().mockResolvedValue({ id: 'payment-1' }),
    };
    const controller = new PaymentController(payments as any);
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
});
