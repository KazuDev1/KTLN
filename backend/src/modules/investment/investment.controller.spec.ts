import { InvestmentController } from './investment.controller';
import { createTestService } from '@common/service-test.fixture';
import { AuthService } from '@modules/auth/auth.service';
import { InvestmentService } from './investment.service';
import { InvestorExitService } from './investor-exit.service';

const investor = (id: string) => ({
  id,
  actorType: 'APP_USER' as const,
  roles: ['INVESTOR'],
  permissions: [],
});
function controllerWith(
  auth: object,
  exits: object = {},
  investments: object = {},
) {
  return createTestService(InvestmentController, {}, [
    { provide: AuthService, useValue: auth },
    { provide: InvestorExitService, useValue: exits },
    { provide: InvestmentService, useValue: investments },
  ]);
}

describe('InvestmentController Smart OTP enforcement', () => {
  it('requires verified PIN and Smart OTP before accepting a transfer', async () => {
    const exits = {
      accept: jest
        .fn<
          Promise<{ id: string }>,
          Parameters<InvestorExitService['accept']>
        >()
        .mockResolvedValue({ id: 'transfer-1' }),
    };
    const security = {
      verifyTransactionPin: jest.fn().mockResolvedValue({ valid: true }),
      verifySmartOtp: jest.fn().mockResolvedValue({
        valid: true,
        verificationReference: 'otp-verification-1',
      }),
    };
    const controller = await controllerWith(security, exits);

    await controller.acceptExit(investor('buyer-1'), 'exit-1', {
      acceptTerms: true,
      transactionPin: '123456',
      smartOtp: '987654',
    });

    expect(security.verifyTransactionPin).toHaveBeenCalledWith(
      'buyer-1',
      '123456',
    );
    expect(security.verifySmartOtp).toHaveBeenCalledWith('buyer-1', {
      otp: '987654',
    });
    const acceptance: unknown = exits.accept.mock.calls[0][2];
    expect(acceptance).toMatchObject({
      securityMethod: 'TRANSACTION_PIN_AND_SMART_OTP',
      verificationReference: 'otp-verification-1',
      termsVersion: 'INVESTOR_TRANSFER_MVP_V1',
    });
    expect(JSON.stringify(acceptance)).not.toContain('123456');
    expect(JSON.stringify(acceptance)).not.toContain('987654');
  });

  it('does not start a transfer acceptance when terms were not accepted', async () => {
    const exits = { accept: jest.fn() };
    const security = {
      verifyTransactionPin: jest.fn(),
      verifySmartOtp: jest.fn(),
    };
    const controller = await controllerWith(security, exits);

    await expect(
      controller.acceptExit(investor('buyer-1'), 'exit-1', {
        acceptTerms: false,
        transactionPin: '123456',
        smartOtp: '987654',
      }),
    ).rejects.toThrow('Transfer terms must be accepted');
    expect(security.verifyTransactionPin).not.toHaveBeenCalled();
    expect(exits.accept).not.toHaveBeenCalled();
  });

  it('requires the seller to accept the full-exit terms and stores only security evidence', async () => {
    const exits = {
      createRequest: jest
        .fn<
          Promise<{ id: string }>,
          Parameters<InvestorExitService['createRequest']>
        >()
        .mockResolvedValue({ id: 'exit-1' }),
    };
    const security = {
      verifyTransactionPin: jest.fn().mockResolvedValue({ valid: true }),
      verifySmartOtp: jest.fn().mockResolvedValue({
        valid: true,
        verificationReference: 'seller-otp-ref',
      }),
    };
    const controller = await controllerWith(security, exits);

    await controller.createExitRequest(investor('seller-1'), 'investment-1', {
      acceptTerms: true,
      acceptAccruedInterestWaiver: true,
      transactionPin: '123456',
      smartOtp: '987654',
    });

    expect(exits.createRequest).toHaveBeenCalledWith(
      'seller-1',
      'investment-1',
      expect.objectContaining({
        securityMethod: 'TRANSACTION_PIN_AND_SMART_OTP',
        verificationReference: 'seller-otp-ref',
        termsVersion: 'INVESTOR_TRANSFER_MVP_V1',
      }),
      undefined,
    );
    const acceptance: unknown = exits.createRequest.mock.calls[0][2];
    expect(JSON.stringify(acceptance)).not.toContain('123456');
    expect(JSON.stringify(acceptance)).not.toContain('987654');
  });

  it('does not create a seller exit request until the seller accepts terms', async () => {
    const exits = { createRequest: jest.fn() };
    const security = {
      verifyTransactionPin: jest.fn(),
      verifySmartOtp: jest.fn(),
    };
    const controller = await controllerWith(security, exits);

    await expect(
      controller.createExitRequest(investor('seller-1'), 'investment-1', {
        acceptAccruedInterestWaiver: false,
        acceptTerms: false,
        transactionPin: '123456',
        smartOtp: '987654',
      }),
    ).rejects.toThrow('Transfer terms must be accepted');
    expect(security.verifyTransactionPin).not.toHaveBeenCalled();
    expect(exits.createRequest).not.toHaveBeenCalled();
  });

  it('verifies Smart OTP before creating an investment', async () => {
    const investments = {
      create: jest.fn().mockResolvedValue({ id: 'investment-1' }),
    };
    const smartOtp = {
      verifySmartOtp: jest.fn().mockResolvedValue({ valid: true }),
      verifyTransactionPin: jest.fn().mockResolvedValue({ valid: true }),
    };
    const controller = await controllerWith(smartOtp, {}, investments);
    const user = investor('user-1');
    const input = {
      amount: 100_000,
      loanId: 'b4e37a93-9ec5-40e3-9f51-c21fb38a0269',
      smartOtp: '012345',
      transactionPin: '123456',
    };

    await controller.create(
      user,
      'b4e37a93-9ec5-40e3-9f51-c21fb38a0269',
      input,
    );

    expect(smartOtp.verifySmartOtp).toHaveBeenCalledWith('user-1', {
      otp: '012345',
    });
    expect(investments.create).toHaveBeenCalledWith(
      'user-1',
      'b4e37a93-9ec5-40e3-9f51-c21fb38a0269',
      input,
    );
  });

  it('does not create an investment when Smart OTP verification fails', async () => {
    const investments = { create: jest.fn() };
    const smartOtp = {
      verifySmartOtp: jest
        .fn()
        .mockRejectedValue(new Error('SMART_OTP_INVALID')),
      verifyTransactionPin: jest.fn().mockResolvedValue({ valid: true }),
    };
    const controller = await controllerWith(smartOtp, {}, investments);

    await expect(
      controller.create(
        investor('user-1'),
        'b4e37a93-9ec5-40e3-9f51-c21fb38a0269',
        {
          amount: 100_000,
          smartOtp: '012345',
          transactionPin: '123456',
        },
      ),
    ).rejects.toThrow('SMART_OTP_INVALID');
    expect(investments.create).not.toHaveBeenCalled();
  });
});
