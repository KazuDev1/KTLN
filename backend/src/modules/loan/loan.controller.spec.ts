import { BadRequestException } from '@nestjs/common';
import { LoanController } from './loan.controller';
import { AppException } from '@common/exceptions/app.exception';

describe('LoanController public loan id contract', () => {
  const service = { previewRepayment: jest.fn(), submitLoan: jest.fn() } as any;
  const controller = new LoanController(service);
  const user = { id: 'borrower-1' } as any;

  it('rejects a malformed loan id with 400', () => {
    expect(() => controller.previewRepayment(user, 'not-a-loan-id')).toThrow(AppException);
    expect(service.previewRepayment).not.toHaveBeenCalled();
  });

  it('passes the server public loan id unchanged', () => {
    const id = '682b84e8-7ca1-4313-ba05-8be42550f719';
    controller.previewRepayment(user, id);
    expect(service.previewRepayment).toHaveBeenCalledWith(user.id, id);
  });
});
