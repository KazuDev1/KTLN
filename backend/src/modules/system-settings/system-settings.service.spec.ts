import { Model } from 'mongoose';
import { AppException } from '@common/exceptions/app.exception';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { SystemSetting } from './schemas/system-setting.schema';
import { SystemSettingsService } from './system-settings.service';
import { P2P_CREDIT_BANDS } from '@modules/credit-score/policies/credit-score.policy';
import { DEFAULT_EARLY_SETTLEMENT_POLICY } from '@modules/loan/early-settlement.policy';

function query<T>(value: T) {
  return { exec: jest.fn().mockResolvedValue(value) };
}

describe('SystemSettingsService', () => {
  function buildService() {
    const findOne = jest.fn().mockReturnValue(query(null));
    const findOneAndUpdate = jest.fn().mockReturnValue(
      query({
        section: 'general',
        value: { systemName: 'P2P Admin' },
        updatedAt: new Date('2026-08-22T00:00:00.000Z'),
        updatedBy: 'staff-1',
      }),
    );
    const settings = {
      findOne,
      findOneAndUpdate,
    } as unknown as Model<SystemSetting>;
    const createAuditLog = jest.fn().mockResolvedValue({});
    const auditLogs = {
      create: createAuditLog,
    } as unknown as Model<AuditLog>;
    return {
      service: new SystemSettingsService(settings, auditLogs),
      findOne,
      findOneAndUpdate,
      createAuditLog,
    };
  }

  it('provides the seeded early settlement policy without applying it to legacy loans', async () => {
    const { service } = buildService();
    expect((await service.getSection('early-settlement-policy')).value).toEqual(
      DEFAULT_EARLY_SETTLEMENT_POLICY,
    );
    expect(
      DEFAULT_EARLY_SETTLEMENT_POLICY.tiers.map((tier) => tier.rate),
    ).toEqual([0.01, 0.02, 0.03, 0.05]);
  });

  it('creates a new early settlement policy revision and audits the administrator', async () => {
    const { service, findOneAndUpdate, createAuditLog } = buildService();
    await service.saveSection(
      'early-settlement-policy',
      { ...DEFAULT_EARLY_SETTLEMENT_POLICY, enabled: false },
      'admin',
    );
    expect(findOneAndUpdate).toHaveBeenCalledWith(
      { section: 'early-settlement-policy' },
      {
        $set: {
          value: {
            ...DEFAULT_EARLY_SETTLEMENT_POLICY,
            policyVersion: 2,
            enabled: false,
          },
          updatedBy: 'admin',
        },
      },
      expect.objectContaining({ upsert: true }),
    );
    expect(createAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: 'admin',
        targetId: 'early-settlement-policy',
      }),
    );
  });

  it('edits an existing policy with a monotonic version and fractional rates', async () => {
    const { service, findOne, findOneAndUpdate } = buildService();
    findOne.mockReturnValue(
      query({
        value: { ...DEFAULT_EARLY_SETTLEMENT_POLICY, policyVersion: 7 },
      }),
    );
    await service.saveSection(
      'early-settlement-policy',
      { ...DEFAULT_EARLY_SETTLEMENT_POLICY },
      'admin',
    );
    expect(findOneAndUpdate.mock.calls[0][1].$set.value).toMatchObject({
      policyVersion: 8,
      tiers: expect.arrayContaining([expect.objectContaining({ rate: 0.03 })]),
    });
  });

  it.each([
    { investorSharePercent: 80 },
    { tiers: [{ minRatio: 0, maxRatio: 1, rate: 3 }] },
    {
      tiers: [
        { minRatio: 0, maxRatio: 0.75, rate: 0.03 },
        { minRatio: 0.5, maxRatio: 1, rate: 0.02 },
      ],
    },
  ])(
    'rejects invalid early settlement settings before persistence %j',
    async (input) => {
      const { service, findOneAndUpdate, createAuditLog } = buildService();
      await expect(
        service.saveSection(
          'early-settlement-policy',
          { ...DEFAULT_EARLY_SETTLEMENT_POLICY, ...input },
          'admin',
        ),
      ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
      expect(findOneAndUpdate).not.toHaveBeenCalled();
      expect(createAuditLog).not.toHaveBeenCalled();
    },
  );

  it('returns an empty value for a section that was never stored', async () => {
    const { service } = buildService();
    const result = await service.getSection('general');
    expect(result).toMatchObject({ section: 'general', value: {} });
  });

  it('uses signing defaults until the administrator sets a policy', async () => {
    const { service, findOne, findOneAndUpdate, createAuditLog } =
      buildService();
    await expect(service.getContractSigningPolicy()).resolves.toEqual({
      signingDurationHours: 48,
      signingReminderHours: [24, 6],
    });
    const policy = { signingDurationHours: 36, signingReminderHours: [12, 2] };
    await service.saveSection(
      'contract-signing',
      { ...policy, signingReminderHours: [2, 12], ignored: 'extra' },
      'admin-1',
    );
    expect(findOneAndUpdate).toHaveBeenCalledWith(
      { section: 'contract-signing' },
      { $set: { value: policy, updatedBy: 'admin-1' } },
      expect.objectContaining({ upsert: true }),
    );
    expect(createAuditLog).toHaveBeenCalledWith(
      expect.objectContaining({
        actorUserId: 'admin-1',
        targetId: 'contract-signing',
      }),
    );
    findOne.mockReturnValue(query({ value: policy }));
    await expect(service.getContractSigningPolicy()).resolves.toEqual(policy);
    const disabled = { signingDurationHours: 1, signingReminderHours: [] };
    findOne.mockReturnValue(query({ value: disabled }));
    await expect(service.getContractSigningPolicy()).resolves.toEqual(disabled);
  });

  it.each([
    { signingDurationHours: 0 },
    { signingDurationHours: 8761 },
    { signingDurationHours: 1.5 },
    { signingReminderHours: [0] },
    { signingReminderHours: [3, 3] },
    { signingReminderHours: [1.5] },
    { signingReminderHours: [48] },
    { signingReminderHours: [24, 12, 6] },
    { signingReminderHours: '24,6' },
  ])('rejects invalid signing policy %j', async (input) => {
    const { service, findOneAndUpdate } = buildService();
    await expect(
      service.saveSection(
        'contract-signing',
        { signingDurationHours: 48, signingReminderHours: [], ...input },
        'admin',
      ),
    ).rejects.toMatchObject({ code: 'VALIDATION_ERROR' });
    expect(findOneAndUpdate).not.toHaveBeenCalled();
  });

  it('defaults funding duration to 30 days and permits configured extension policy', async () => {
    const { service, findOneAndUpdate } = buildService();
    await expect(service.getFundingPolicy()).resolves.toEqual({
      fundingDurationDays: 30,
      allowFundingExtension: true,
    });
    await service.saveSection(
      'funding',
      { fundingDurationDays: 45, allowFundingExtension: false },
      'admin-1',
    );
    expect(findOneAndUpdate).toHaveBeenLastCalledWith(
      { section: 'funding' },
      {
        $set: {
          value: { fundingDurationDays: 45, allowFundingExtension: false },
          updatedBy: 'admin-1',
        },
      },
      expect.objectContaining({ returnDocument: 'after', upsert: true }),
    );
  });

  it.each([0, -1, 1.5, 366, 'bad'])(
    'rejects invalid funding duration %p',
    async (days) => {
      const { service } = buildService();
      await expect(
        service.saveSection(
          'funding',
          { fundingDurationDays: days },
          'admin-1',
        ),
      ).rejects.toBeInstanceOf(AppException);
    },
  );

  it('returns default borrower credit limits for all current score bands', async () => {
    const { service } = buildService();
    const result = await service.getSection('credit-score-limits');
    expect((result.value as any).bands).toEqual(P2P_CREDIT_BANDS);
  });

  it('returns the default auto-approval threshold for a new loan-risk section', async () => {
    const { service } = buildService();
    const result = await service.getSection('loan-risk');
    expect(result.value).toEqual({
      autoApprovalThreshold: 0.25,
      autoApprovalEnabled: true,
      assistedReviewThreshold: null,
      maxAutoApprovalAmount: null,
    });
    await expect(service.getAutoApprovalThreshold()).resolves.toBe(0.25);
  });

  it('returns the separate default disbursement policy', async () => {
    const { service } = buildService();
    const result = await service.getSection('disbursement');
    expect(result.value).toEqual({
      autoDisbursementEnabled: true,
      autoDisbursementThreshold: 30_000_000,
    });
    await expect(service.getDisbursementPolicy()).resolves.toMatchObject({
      autoDisbursementEnabled: true,
      autoDisbursementThreshold: 30_000_000,
    });
  });

  it('upserts a section and writes an audit entry', async () => {
    const { service, findOneAndUpdate, createAuditLog } = buildService();
    const result = await service.saveSection(
      'general',
      { systemName: 'P2P Admin' },
      'staff-1',
    );
    expect(findOneAndUpdate).toHaveBeenCalledWith(
      { section: 'general' },
      { $set: { value: { systemName: 'P2P Admin' }, updatedBy: 'staff-1' } },
      expect.objectContaining({ returnDocument: 'after', upsert: true }),
    );
    expect(result.value).toEqual({ systemName: 'P2P Admin' });
    expect(createAuditLog).toHaveBeenCalled();
  });

  it('rejects unknown sections and non-object payloads', async () => {
    const { service } = buildService();
    let thrown: unknown;
    try {
      await service.getSection('unknown-section');
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(AppException);
    thrown = undefined;
    try {
      await service.saveSection('general', undefined as never, 'staff-1');
    } catch (error) {
      thrown = error;
    }
    expect(thrown).toBeInstanceOf(AppException);
  });

  it('validates and normalizes the loan-risk threshold', async () => {
    const { service, findOneAndUpdate } = buildService();
    await service.saveSection(
      'loan-risk',
      { autoApprovalThreshold: 0.35 },
      'staff-1',
    );
    expect(findOneAndUpdate).toHaveBeenCalledWith(
      { section: 'loan-risk' },
      {
        $set: {
          value: {
            autoApprovalThreshold: 0.35,
            autoApprovalEnabled: true,
            assistedReviewThreshold: null,
            maxAutoApprovalAmount: null,
          },
          updatedBy: 'staff-1',
        },
      },
      expect.objectContaining({ returnDocument: 'after', upsert: true }),
    );

    await expect(
      service.saveSection(
        'loan-risk',
        { autoApprovalThreshold: 1.01 },
        'staff-1',
      ),
    ).rejects.toBeInstanceOf(AppException);
  });

  it('validates and normalizes the disbursement policy separately', async () => {
    const { service, findOneAndUpdate } = buildService();
    await service.saveSection(
      'disbursement',
      { autoDisbursementEnabled: false, autoDisbursementThreshold: '40000000' },
      'staff-1',
    );
    expect(findOneAndUpdate).toHaveBeenLastCalledWith(
      { section: 'disbursement' },
      {
        $set: {
          value: {
            autoDisbursementEnabled: false,
            autoDisbursementThreshold: 40_000_000,
          },
          updatedBy: 'staff-1',
        },
      },
      expect.objectContaining({ returnDocument: 'after', upsert: true }),
    );
    await expect(
      service.saveSection(
        'disbursement',
        { autoDisbursementThreshold: 0 },
        'staff-1',
      ),
    ).rejects.toBeInstanceOf(AppException);
  });

  it('rejects overlapping credit score bands', async () => {
    const { service } = buildService();
    const bands = P2P_CREDIT_BANDS.map((band) => ({ ...band }));
    bands[1].minimumScore = bands[0].maximumScore;
    await expect(
      service.saveSection('credit-score-limits', { bands }, 'staff-1'),
    ).rejects.toBeInstanceOf(AppException);
  });

  it('rejects negative total exposure or concurrent loan count', async () => {
    const { service } = buildService();
    const bands = P2P_CREDIT_BANDS.map((band) => ({ ...band }));
    bands[1].totalBorrowingLimit = -1;
    await expect(
      service.saveSection('credit-score-limits', { bands }, 'staff-1'),
    ).rejects.toBeInstanceOf(AppException);
    bands[1].totalBorrowingLimit = 10_000_000;
    bands[1].maxConcurrentLoans = -1;
    await expect(
      service.saveSection('credit-score-limits', { bands }, 'staff-1'),
    ).rejects.toBeInstanceOf(AppException);
  });
});
