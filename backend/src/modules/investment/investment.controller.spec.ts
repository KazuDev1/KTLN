import { InvestmentController } from './investment.controller';

describe('InvestmentController Smart OTP enforcement', () => {
  it('verifies Smart OTP before creating an investment', async () => {
    const investments = {
      create: jest.fn().mockResolvedValue({ id: 'investment-1' }),
    };
    const smartOtp = {
      verifySmartOtp: jest.fn().mockResolvedValue({ valid: true }),
    };
    const controller = new InvestmentController(
      investments as any,
      {} as any,
      smartOtp as any,
    );
    const user = { id: 'user-1' } as any;
    const input = {
      amount: 100_000,
      loanId: 'b4e37a93-9ec5-40e3-9f51-c21fb38a0269',
      smartOtp: '012345',
    };

    await controller.create(user, input);

    expect(smartOtp.verifySmartOtp).toHaveBeenCalledWith('user-1', {
      otp: '012345',
    });
    expect(investments.create).toHaveBeenCalledWith('user-1', input);
  });

  it('does not create an investment when Smart OTP verification fails', async () => {
    const investments = { create: jest.fn() };
    const smartOtp = {
      verifySmartOtp: jest
        .fn()
        .mockRejectedValue(new Error('SMART_OTP_INVALID')),
    };
    const controller = new InvestmentController(
      investments as any,
      {} as any,
      smartOtp as any,
    );

    await expect(
      controller.create({ id: 'user-1' } as any, {
        amount: 100_000,
        loanId: 'b4e37a93-9ec5-40e3-9f51-c21fb38a0269',
        smartOtp: '012345',
      }),
    ).rejects.toThrow('SMART_OTP_INVALID');
    expect(investments.create).not.toHaveBeenCalled();
  });
});
