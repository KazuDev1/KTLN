import { Test } from '@nestjs/testing';
import { LoanService } from './loan.service';
import { LoanRescheduleService } from './loan-reschedule.service';
import { AuthService } from '@modules/auth/auth.service';
import { CreateLoanDto } from './dto/create-loan.dto';
import type { AuthenticatedUser } from '@common/interfaces/authenticated-user.interface';
import { LoanController } from './loan.controller';
import { AppException } from '@common/exceptions/app.exception';
import { BorrowerLoanListQueryDto } from './dto/borrower-loan-list-query.dto';

describe('LoanController public loan id contract', () => {
  const service = {
    createDraft: jest.fn(),
    previewRepayment: jest.fn(),
    submitLoan: jest.fn(),
    getBorrowerLoanDetail: jest.fn(),
    listMine: jest.fn(),
  };
  let controller: LoanController;
  const user: AuthenticatedUser = {
    id: 'borrower-1',
    actorType: 'APP_USER',
    roles: [],
    permissions: [],
  };
  beforeAll(async () => {
    const module = await Test.createTestingModule({
      providers: [
        { provide: LoanService, useValue: service },
        { provide: LoanRescheduleService, useValue: {} },
        { provide: AuthService, useValue: {} },
      ],
    }).compile();
    controller = new LoanController(
      module.get(LoanService),
      module.get(LoanRescheduleService),
      module.get(AuthService),
    );
  });
  beforeEach(() => jest.clearAllMocks());

  it('passes pagination query to the authenticated borrower list', async () => {
    const query = Object.assign(new BorrowerLoanListQueryDto(), {
      page: 2,
      limit: 10,
    });
    await controller.mine(user, query);
    expect(service.listMine).toHaveBeenCalledWith(user.id, query);
  });

  it('rejects a malformed loan id with 400', () => {
    expect(() => controller.previewRepayment(user, 'not-a-loan-id')).toThrow(
      AppException,
    );
    expect(service.previewRepayment).not.toHaveBeenCalled();
  });

  it('passes the server public loan id unchanged', async () => {
    const id = '682b84e8-7ca1-4313-ba05-8be42550f719';
    await controller.previewRepayment(user, id);
    expect(service.previewRepayment).toHaveBeenCalledWith(user.id, id);
  });

  it('scopes the borrower detail lookup to the authenticated borrower', async () => {
    const id = '682b84e8-7ca1-4313-ba05-8be42550f719';
    await controller.detail(user, id);
    expect(service.getBorrowerLoanDetail).toHaveBeenCalledWith(user.id, id);
  });

  it('rejects a malformed borrower detail id', () => {
    expect(() => controller.detail(user, 'not-a-loan-id')).toThrow(
      AppException,
    );
    expect(service.getBorrowerLoanDetail).not.toHaveBeenCalledWith(
      user.id,
      'not-a-loan-id',
    );
  });

  it('does not create a draft without a confirmed preview fingerprint', () => {
    expect(() => controller.createDraft(user, new CreateLoanDto())).toThrow(
      AppException,
    );
    expect(service.createDraft).not.toHaveBeenCalled();
  });
});
