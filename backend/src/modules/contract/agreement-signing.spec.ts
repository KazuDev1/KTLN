import { AgreementEvidenceService } from './agreement-evidence.service';
import { validate } from 'class-validator';
import { SignAgreementDto } from './dto/sign-agreement.dto';
import { createConnection } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { TransactionManagerService } from '@infra/database/transaction/transaction-manager.service';
import { Loan, LoanSchema } from '@modules/loan/schemas/loan.schema';
import {
  Investment,
  InvestmentSchema,
} from '@modules/investment/schemas/investment.schema';
import { Contract, ContractSchema } from './schemas/contract.schema';
import {
  ContractSignature,
  ContractSignatureSchema,
} from './schemas/contract-signature.schema';
import {
  AgreementSigningService,
  groupLenders,
  assertVersion,
  pendingParty,
} from './agreement-signing.service';
import { signingView } from './signing-view';
import { hasApplicationConsent } from '@modules/loan/application-consent';
import { toDecimal128 } from '@common/utils/decimal.util';
import { LoanSubmissionService } from '@modules/loan/loan-submission.service';

function fixture(id = 'test-loan') {
  const loan = {
    id,
    amount: toDecimal128(10000000),
    fundedAmount: toDecimal128(10000000),
    contractFlowVersion: 2,
    applicationConsentAt: new Date(),
    status: 'FUNDED',
    borrowerId: 'borrower',
    termMonths: 12,
  } as Loan;
  const investments = [3, 2, 5].map(
    (n, i) =>
      ({
        loanId: id,
        id: id + i,
        investorId: i === 2 ? 'b' : 'a',
        status: 'CONFIRMED',
        amount: toDecimal128(n * 1000000),
        fundingAuthorizedAt: new Date(),
        fundingPath: 'CUSTODY',
        fundingState: 'CONFIRMED',
      }) as Investment,
  );
  const names = new Map([
    ['a', 'Nguyễn Văn An'],
    ['b', 'Phạm Thu Hà'],
  ]);
  return { loan, investments, names };
}
it('separates application consent from signatures and retains legacy eligibility', () => {
  expect(
    hasApplicationConsent({
      contractFlowVersion: 2,
      applicationSignatureStatus: 'SIGNED',
    }),
  ).toBe(false);
  expect(
    hasApplicationConsent({
      contractFlowVersion: 2,
      applicationConsentAt: new Date(),
    }),
  ).toBe(true);
  expect(hasApplicationConsent({ applicationSignatureStatus: 'SIGNED' })).toBe(
    true,
  );
});
it('groups repeated contributions and rejects missing funding evidence', () => {
  const { loan, investments, names } = fixture();
  expect(
    groupLenders(loan, investments, names).map((s) => [
      s.amount,
      s.investmentIds.length,
    ]),
  ).toEqual([
    [5000000, 2],
    [5000000, 1],
  ]);
  expect(() => groupLenders(loan, investments.slice(1), names)).toThrow();
  investments[0].fundingAuthorizedAt = null;
  expect(() => groupLenders(loan, investments, names)).toThrow();
});
it('rejects changed documents, strangers, signed parties and expired invitations', () => {
  const c = {
    id: 'c',
    version: 1,
    documentHash: 'abc',
    flowVersion: 2,
    status: 'PENDING',
    signingStatus: 'PENDING',
    deadlineAt: new Date(Date.now() + 60000),
    termsSnapshot: {},
    signers: [
      {
        id: 'one',
        userId: 'a',
        status: 'PENDING',
        proof: { signatureObjectKey: 'private' },
      },
      { id: 'two', userId: 'b', status: 'SIGNED' },
    ],
  } as unknown as Contract;
  expect(() =>
    assertVersion(c, { contractId: 'c', version: 1, documentHash: 'changed' }),
  ).toThrow();
  expect(() => pendingParty(c, 'b')).toThrow();
  expect(() => pendingParty(c, 'c')).toThrow();
  expect(pendingParty(c, 'a').id).toBe('one');
  expect(JSON.stringify(signingView(c, 'a'))).not.toContain('private');
  c.deadlineAt = new Date(0);
  expect(() => pendingParty(c, 'a')).toThrow();
});

it('requires consent and complete credentials for the selected signing method', async () => {
  const dto = Object.assign(new SignAgreementDto(), {
    contractId: 'id',
    version: 1,
    documentHash: 'a'.repeat(64),
    signatureMethod: 'HANDWRITTEN',
    signatureData: 'png',
  });
  expect((await validate(dto)).map((e) => e.property)).toEqual(
    expect.arrayContaining(['consentAccepted', 'transactionPin', 'smartOtp']),
  );
  Object.assign(dto, {
    consentAccepted: true,
    transactionPin: '123456',
    smartOtp: '123456',
  });
  expect(await validate(dto)).toHaveLength(0);
  dto.signatureMethod = 'SMART_CA';
  expect((await validate(dto)).map((e) => e.property)).toContain(
    'transactionId',
  );
});

it('rejects SmartCA proof from another version, another signer or a production mock', async () => {
  const tx = {
    id: 'tx',
    borrowerId: 'a',
    action: 'LOAN_FUNDED_SIGN',
    loanId: 'loan',
    contractId: 'id',
    contractVersion: 1,
    contractHash: 'hash',
    status: 'SIGNED',
    provider: 'VNPT_SMART_CA_MOCK',
    providerTransactionId: 't',
    expiresAt: new Date(Date.now() + 60000),
  };
  const evidence = {
    findOwnedSmartCaTransaction: async () => tx,
    expireSmartCaTransaction: jest.fn(),
    assertSmartCaEvidencePolicy: jest.fn(),
  };
  const poll = { verifyStoredSmartCaDocument: jest.fn() };
  const config = {
    get: (key: string) =>
      key === 'integrations.smartCaProvider' ? 'mock' : 'production',
  };
  const service = new AgreementEvidenceService(
    null as any,
    null as any,
    null as any,
    evidence as any,
    poll as any,
    config as any,
    null as any,
  );
  const c = {
    id: 'id',
    loanId: 'loan',
    version: 1,
    documentHash: 'hash',
  } as Contract;
  const party = { id: 'one', userId: 'a' } as Contract['signers'][number];
  const input = {
    signatureMethod: 'SMART_CA',
    transactionId: 'tx',
    consentAccepted: true,
  } as SignAgreementDto;
  await expect(service.verify(c, party, input)).rejects.toThrow();
  tx.provider = 'VNPT_SMART_CA';
  await expect(
    service.verify(c, { ...party, userId: 'b' }, input),
  ).rejects.toThrow();
  await expect(
    service.verify({ ...c, version: 2 }, party, input),
  ).rejects.toThrow();
  expect(poll.verifyStoredSmartCaDocument).not.toHaveBeenCalled();
  await expect(service.verify(c, party, input)).resolves.toMatchObject({
    transactionId: 'tx',
    documentHash: 'hash',
  });
  expect(evidence.assertSmartCaEvidencePolicy).toHaveBeenCalledWith(tx);
});

// Optional replica-set test. Only a temporary database on the specified loopback port is used.
const port = process.env.PERA_TEST_MONGO_PORT;
const integration = port && /^\d{4,5}$/.test(port) ? describe : describe.skip;
integration('shared signing on MongoDB', () => {
  const db = createConnection();
  const contracts = db.model(Contract.name, ContractSchema);
  const signatures = db.model(ContractSignature.name, ContractSignatureSchema);
  const loans = db.model(Loan.name, LoanSchema);
  const positions = db.model(Investment.name, InvestmentSchema);
  const storage = new Map<string, Buffer>();
  const payout = jest.fn().mockResolvedValue({ status: 'ACTIVE' });
  const refund = jest.fn();
  const audit = { create: jest.fn() };
  const manager = new TransactionManagerService(db);
  const notices = new Set<string>();
  const names = fixture().names;
  const identity = { fullName: 'Trần Minh Anh' };
  const terms = {
    amount: 10000000,
    annualInterestRate: 12,
    termMonths: 12,
    currency: 'VND',
  };
  const context = {
    identity,
    terms,
    documentContext: {
      borrowerId: 'borrower',
      identity,
      loan: {
        ...terms,
        purpose: 'Học tập',
        expectedDisbursementDate: '2027-01-01',
        installmentCount: 12,
      },
      repaymentSummary: {
        principal: 10000000,
        totalInterest: 1200000,
        totalRepayment: 11200000,
        totalCost: 1200000,
        platformFee: 0,
        totalFees: 0,
      },
      repaymentSchedule: Array.from({ length: 12 }, (_, i) => ({
        installmentNumber: i + 1,
        dueDate: new Date(Date.UTC(2027, i + 1, 1)).toISOString(),
        principal: i === 11 ? 833337 : 833333,
        fee: 0,
        interest: 100000,
        total: i === 11 ? 933337 : 933333,
      })),
      previewFingerprint: 'qa',
    },
  };
  const service = new AgreementSigningService(
    contracts,
    signatures,
    loans,
    positions,
    {
      find: () => ({
        select: () => ({
          exec: async () =>
            Array.from(names, ([id, fullName]) => ({ id, fullName })),
        }),
      }),
    } as any,
    audit as any,
    manager,
    { loadApplicationContext: async () => context } as any,
    {
      uploadLoanContractPdf: async ({ body, objectKey }: any) => {
        storage.set(objectKey, body);
        return {
          objectKey,
          fileSize: body.length,
          contentType: 'application/pdf',
        };
      },
      readLoanContractObject: async (k: string) => ({ body: storage.get(k) }),
    } as any,
    {
      verify: async (c: Contract, s: any) => ({
        id: s.id,
        userId: s.userId,
        loanId: c.loanId,
        contractId: c.id,
        version: c.version,
        documentHash: c.documentHash,
        signedAt: new Date(),
        signatureMethod: 'SMART_CA',
        signatureHash: 'qa-hash',
      }),
    } as any,
    {
      getContractSigningPolicy: async () => ({
        signingDurationHours: 48,
        signingReminderHours: [24, 6],
      }),
    } as any,
    { createOnce: async (key: string) => notices.add(key) } as any,
    { recordWorkflowEvent: jest.fn() } as any,
    { cancelUnsignedAgreement: refund } as any,
    { orchestrateFundedLoan: payout } as any,
  );
  beforeAll(async () => {
    await db.openUri(
      'mongodb://127.0.0.1:' +
        port +
        '/pera_signing_test_' +
        randomUUID().replaceAll('-', '') +
        '?directConnection=true',
    );
    await Promise.all([
      contracts.init(),
      signatures.init(),
      loans.init(),
      positions.init(),
    ]);
  }, 20000);
  afterAll(async () => {
    if (db.name?.startsWith('pera_signing_test_')) await db.dropDatabase();
    await db.close();
  });
  async function prepare() {
    const { loan, investments } = fixture(randomUUID());
    await loans.collection.insertOne(loan as any);
    await positions.collection.insertMany(investments as any);
    const view = await service.publish(loan);
    return {
      id: loan.id,
      input: {
        ...view!,
        contractId: view!.contractId,
        consentAccepted: true,
        signatureMethod: 'SMART_CA' as const,
      },
    };
  }
  it('submits without a signature and reserves capacity only once', async () => {
    const { loan } = fixture(randomUUID());
    await loans.collection.insertOne({
      ...loan,
      status: 'APPLICATION',
      applicationStep: 'CONFIRMATION',
      applicationConsentAt: null,
      acceptedRepaymentPreview: { previewFingerprint: 'qa' },
    } as any);
    const capacity = { reserveApplication: jest.fn() };
    const submission = new LoanSubmissionService(
      null as any,
      loans,
      contracts,
      { executeAiScoring: async () => {} } as any,
      null as any,
      null as any,
      capacity as any,
      audit as any,
      undefined,
      null as any,
      manager,
    );
    await expect(
      submission.confirmApplication('other', loan.id),
    ).rejects.toThrow();
    await submission.confirmApplication('borrower', loan.id);
    expect(
      await submission.confirmApplication('borrower', loan.id),
    ).toMatchObject({ applicationStep: 'RECEIVED' });
    expect(capacity.reserveApplication).toHaveBeenCalledTimes(1);
  });
  it('publishes once, waits for all parties and pays once under simultaneous signatures', async () => {
    const { id, input } = await prepare();
    expect(input.totalCount).toBe(3);
    expect(await service.view(id, 'x')).toBeNull();
    const original = await service.content(id, 'a');
    await service.sign(id, 'a', input);
    expect((await service.sign(id, 'a', input))?.signedCount).toBe(1);
    expect(payout).not.toHaveBeenCalled();
    expect(await service.remind(id)).toEqual({ sent: 2 });
    await Promise.all(
      ['b', 'borrower'].map((user) => service.sign(id, user, input)),
    );
    await service.reconcile();
    expect((await service.view(id, 'borrower'))?.status).toBe('ACTIVE');
    expect(payout).toHaveBeenCalledTimes(1);
    expect(await signatures.countDocuments({ loanId: id })).toBe(3);
    expect(
      (await contracts.findOne({ loanId: id }))?.investorAcceptancesSnapshot,
    ).toHaveLength(3);
    const signed = await service.content(id, 'b');
    expect(signed.equals(original)).toBe(false);
    if (process.env.PERA_QA_PDF_DIR)
      for (const [name, body] of [
        ['issued', original],
        ['signed', signed],
      ] as const)
        writeFileSync(join(process.env.PERA_QA_PDF_DIR, name + '.pdf'), body);
  }, 20000);
  it('keeps monitoring the signed loan until a successful retry without requesting new signatures', async () => {
    const { id, input } = await prepare();
    payout.mockResolvedValueOnce({
      status: 'FUNDED',
      disbursementStatus: 'FAILED',
    });
    for (const user of ['a', 'b', 'borrower'])
      await service.sign(id, user, input);
    expect((await contracts.findOne({ loanId: id }))?.settledAt).toBeFalsy();
    await contracts.updateOne(
      { loanId: id },
      { $set: { settlingAt: new Date(0) } },
    );
    await service.reconcile();
    expect((await contracts.findOne({ loanId: id }))?.settledAt).toBeTruthy();
    expect(await signatures.countDocuments({ loanId: id })).toBe(3);
    expect(
      [...notices].filter((key) =>
        key.startsWith('agreement:' + input.contractId + ':paid:'),
      ),
    ).toHaveLength(3);
  }, 20000);
  it.each(['DECLINED', 'EXPIRED'])(
    'cancels %s exactly once and prevents later signatures',
    async (reason) => {
      const { id, input } = await prepare();
      if (reason === 'EXPIRED')
        await contracts.updateOne(
          { loanId: id },
          { $set: { deadlineAt: new Date(0) } },
        );
      else await service.decline(id, 'a', input);
      await service.reconcile();
      await service.reconcile();
      expect(refund.mock.calls.filter(([loanId]) => loanId === id)).toEqual([
        [id, 'SIGNING_' + reason],
      ]);
      await expect(service.sign(id, 'b', input)).rejects.toThrow();
      expect((await service.view(id, 'b'))?.signingStatus).toBe(reason);
    },
  );
});
