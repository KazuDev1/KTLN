import { BlockchainService } from '@modules/blockchain/blockchain.service';
import { OverduePolicyService } from '@modules/system-settings/overdue-policy.service';
import { DEFAULT_OVERDUE_CONFIGURATION } from '@modules/system-settings/overdue-policy.types';
import { LoanPreviewService } from './loan-preview.service';
import { LoanEligibilityService } from './loan-eligibility.service';
import { LoanScoringRecoveryService } from './loan-scoring-recovery.service';
import { LoanSnapshotsService } from './loan-snapshots.service';
import { LoanScoringService } from './loan-scoring.service';
import { LoanReviewDetailService } from './loan-review-detail.service';
import { LoanReviewQueriesService } from './loan-review-queries.service';
import { LoanServicingService } from './loan-servicing.service';
import { LoanSubmissionService } from './loan-submission.service';
import { LoanPayoffService } from './loan-payoff.service';
import { LoanApprovalPolicyService } from './loan-approval-policy.service';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { CREDIT_SCORING_PORT } from '@integrations/credit-scoring.port';
import { BankingService } from '@modules/banking/banking.service';
import { Contract } from '@modules/contract/schemas/contract.schema';
import { CreditScoreService } from '@modules/credit-score/credit-score.service';
import { P2P_CREDIT_BANDS } from '@modules/credit-score/policies/credit-score.policy';
import { FinancialMovementService } from '@modules/financial-movement/financial-movement.service';
import { FineractService } from '@modules/fineract/fineract.service';
import { NotificationService } from '@modules/notification/notification.service';
import { Payment } from '@modules/payment/schemas/payment.schema';
import { StaffUser } from '@modules/staff/schemas/staff-user.schema';
import { User } from '@modules/users/schemas/user.schema';
import { getModelToken } from '@nestjs/mongoose';
import { Test, TestingModule } from '@nestjs/testing';
import { BorrowerProfile } from '../borrower/schemas/borrower-profile.schema';
import { BorrowerCreditHistoryDerivationService } from './borrower-credit-history-derivation.service';
import { LoanDisbursementGuardsService } from './loan-disbursement-guards.service';
import { LoanDisbursementPolicyService } from './loan-disbursement-policy.service';
import { LoanDisbursementService } from './loan-disbursement.service';
import { LoanProvisioningService } from './loan-provisioning.service';
import { LoanRepaymentReconciliationService } from './loan-repayment-reconciliation.service';
import { LoanWorkflowService } from './loan-workflow.service';
import { LOAN_PROVIDERS } from './loan.providers';
import { LoanService } from './loan.service';
import { PlatformFeeSettlementService } from './platform-fee-settlement.service';
import { ReducingBalanceService } from './reducing-balance.service';
import { Loan } from './schemas/loan.schema';

export const loanReviewer = {
  id: 'admin-1',
  actorType: 'STAFF' as const,
  roles: ['ADMIN'],
  permissions: ['FINANCIAL_DATA_READ', 'LOAN_DECIDE'],
};
export const baseUser = {
  id: 'user-1',
  roles: ['BORROWER'],
  status: 'ACTIVE',
  ekycStatus: 'APPROVED',
  transactionPinHash: 'hashed-pin',
};

export const baseProfile = {
  userId: 'user-1',
  debtGroup: 1,
  creditScore: 500, // default FAIR score
};

export const sampleFineractProduct = {
  id: 99,
  name: 'Sample Fineract Product',
  shortName: 'P2PC',
  description: 'A sample product',
  currency: { code: 'VND', name: 'Vietnamese Dong', decimalPlaces: 0 },
  principal: 10000000,
  minPrincipal: 100000,
  maxPrincipal: 50000000,
  numberOfRepayments: 12,
  minNumberOfRepayments: 6,
  maxNumberOfRepayments: 24,
  repaymentEvery: 1,
  repaymentFrequencyType: {
    id: 2,
    code: 'repaymentFrequency.periodMonths',
    value: 'Months',
  },
  interestRatePerPeriod: 1.5,
  minInterestRatePerPeriod: 1.0,
  maxInterestRatePerPeriod: 2.0,
  interestRateFrequencyType: {
    id: 2,
    code: 'interest.month',
    value: 'Per month',
  },
  amortizationType: {
    id: 1,
    code: 'amortization.equal',
    value: 'Equal installments',
  },
  interestType: { id: 1, code: 'interest.flat', value: 'Flat' },
  interestCalculationPeriodType: {
    id: 1,
    code: 'interestCalculationPeriodType.same.as.repayment.period',
    value: 'Same as repayment period',
  },
  transactionProcessingStrategyCode: 'mifos-standard-strategy',
  status: 'loanProduct.active',
  internalSecretFineractAccountingGLId: 'SECRET_GL_CODE_123', // should not leak
};

export async function createLoanFixture(
  inputs: {
    loans?: object;
    payments?: object;
    profiles?: object;
    fineract?: object;
    banking?: object;
    movements?: object;
    blockchain?: object;
  } = {},
) {
  const userModel = {
    collection: { name: 'users' },
    find: jest.fn().mockReturnThis(),
    findOne: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn(),
  };

  const profileModel = {
    findOneAndUpdate: jest.fn(),
    updateOne: jest
      .fn()
      .mockReturnValue({ exec: () => Promise.resolve({ matchedCount: 1 }) }),
    find: jest.fn().mockReturnThis(),
    findOne: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn(),
    create: jest
      .fn()
      .mockImplementation((data) =>
        Promise.resolve({ ...data, save: jest.fn().mockResolvedValue(true) }),
      ),
  };

  const fineractService = {
    findLoanByExternalId: jest.fn(),
    createLoan: jest.fn(),
    repayLoan: jest.fn(),
    getLoanForeclosureTemplate: jest.fn(),
    findClient: jest.fn(),
    verifySavingsAccountOwnership: jest.fn(),
    isDevelopmentProvider: jest.fn(),
    findSavingsTransfer: jest.fn(),
    transferSavingsFunds: jest.fn(),
    calculateLoanSchedule: jest.fn(),
    listLoanProducts: jest.fn(),
    approveLoan: jest.fn(),
    disburseLoan: jest.fn(),
    listLoanTransactions: jest.fn().mockResolvedValue([]),
    getSavingsAccount: jest.fn().mockResolvedValue({
      active: true,
      clientId: '100',
      currencyCode: 'VND',
      id: 'acc-1',
      status: 'ACTIVE',
    }),
    getSettlementSavingsAccountId: jest.fn().mockReturnValue('settlement-1'),
    getLoan: jest.fn().mockResolvedValue(null),
  };

  const bankingService = {
    getDefaultBankAccount: jest.fn().mockResolvedValue({
      id: 'acc-1',
      status: 'ACTIVE',
    }),
  };
  const financialMovementsService = {
    createPending: jest.fn().mockResolvedValue({ id: 'movement-1' }),
    execute: jest.fn().mockResolvedValue({ completed: true }),
  };
  const platformFeeSettlementService = {
    settle: jest.fn().mockResolvedValue(undefined),
  };

  const loanModel = {
    aggregate: jest.fn(),
    findById: jest.fn(),
    create: jest.fn(),
    find: jest.fn().mockReturnThis(),
    findOne: jest.fn().mockReturnThis(),
    findOneAndUpdate: jest.fn().mockReturnThis(),
    exec: jest.fn(),
    countDocuments: jest.fn().mockReturnThis(),
    skip: jest.fn().mockReturnThis(),
    limit: jest.fn().mockReturnThis(),
    sort: jest.fn().mockReturnThis(),
    findByIdAndUpdate: jest.fn(),
  };

  const creditScoringPort = {
    scoreLoan: jest.fn(),
  };

  const contractModel = {
    findOne: jest.fn().mockReturnThis(),
    exec: jest.fn().mockResolvedValue(null),
  };

  const auditLogsModel = {
    create: jest.fn(),
  };

  const notificationService = {
    create: jest.fn().mockResolvedValue(true),
  };

  const paymentModel = {
    find: jest.fn().mockReturnValue({
      sort: jest.fn().mockReturnThis(),
      lean: jest.fn().mockReturnThis(),
      exec: jest.fn().mockResolvedValue([]),
    }),
    findOne: jest
      .fn()
      .mockReturnValue({ exec: jest.fn().mockResolvedValue(null) }),
    create: jest
      .fn()
      .mockImplementation((data) =>
        Promise.resolve({ ...data, save: jest.fn().mockResolvedValue(true) }),
      ),
  };

  const creditHistoryService = {
    derive: jest.fn().mockResolvedValue({
      source: 'MODEL_MINIMUM_FALLBACK',
      years: 2,
    }),
  };
  const staffUserModel = {
    findOne: jest.fn().mockReturnThis(),
    select: jest.fn().mockReturnThis(),
    lean: jest.fn().mockReturnThis(),
    exec: jest.fn(),
  };

  const module: TestingModule = await Test.createTestingModule({
    providers: [
      ...(inputs.blockchain
        ? [{ provide: BlockchainService, useValue: inputs.blockchain }]
        : []),
      LoanService,
      ...LOAN_PROVIDERS,
      {
        provide: OverduePolicyService,
        useValue: {
          getOverdueConfiguration: jest
            .fn()
            .mockResolvedValue(DEFAULT_OVERDUE_CONFIGURATION),
        },
      },
      LoanDisbursementPolicyService,
      LoanWorkflowService,
      LoanDisbursementService,
      LoanProvisioningService,
      LoanDisbursementGuardsService,
      LoanRepaymentReconciliationService,
      {
        provide: getModelToken(Loan.name),
        useValue: inputs.loans ?? loanModel,
      },
      { provide: getModelToken(User.name), useValue: userModel },
      {
        provide: getModelToken(BorrowerProfile.name),
        useValue: inputs.profiles ?? profileModel,
      },
      {
        provide: getModelToken(AuditLog.name),
        useValue: auditLogsModel,
      },
      { provide: getModelToken(Contract.name), useValue: contractModel },
      {
        provide: getModelToken(Payment.name),
        useValue: inputs.payments ?? paymentModel,
      },
      { provide: CREDIT_SCORING_PORT, useValue: creditScoringPort },
      { provide: ReducingBalanceService, useValue: {} },
      {
        provide: FineractService,
        useValue: inputs.fineract ?? fineractService,
      },
      { provide: NotificationService, useValue: notificationService },
      CreditScoreService,
      {
        provide: BorrowerCreditHistoryDerivationService,
        useValue: creditHistoryService,
      },
      { provide: getModelToken(StaffUser.name), useValue: staffUserModel },
      { provide: BankingService, useValue: inputs.banking ?? bankingService },
      {
        provide: FinancialMovementService,
        useValue: inputs.movements ?? financialMovementsService,
      },
      {
        provide: PlatformFeeSettlementService,
        useValue: platformFeeSettlementService,
      },
    ],
  }).compile();

  const creditScoreService = module.get(CreditScoreService);
  jest
    .spyOn(creditScoreService, 'getActiveBands')
    .mockResolvedValue(P2P_CREDIT_BANDS);
  const service = module.get<LoanService>(LoanService);
  return {
    deps: {
      preview: module.get(LoanPreviewService),
      eligibility: module.get(LoanEligibilityService),
      recovery: module.get(LoanScoringRecoveryService),
      snapshots: module.get(LoanSnapshotsService),
      scoring: module.get(LoanScoringService),
      detail: module.get(LoanReviewDetailService),
      queries: module.get(LoanReviewQueriesService),
      servicing: module.get(LoanServicingService),
      submission: module.get(LoanSubmissionService),
      payoff: module.get(LoanPayoffService),
      approval: module.get(LoanApprovalPolicyService),
    },
    execution: module.get(LoanDisbursementService),
    guards: module.get(LoanDisbursementGuardsService),
    reconciliation: module.get(LoanRepaymentReconciliationService),
    service,
    userModel,
    profileModel,
    fineractService,
    loanModel,
    creditScoringPort,
    contractModel,
    auditLogsModel,
    notificationService,
    paymentModel,
    creditScoreService,
    creditHistoryService,
    staffUserModel,
    bankingService,
    financialMovementsService,
    platformFeeSettlementService,
  };
}
