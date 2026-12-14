import { Model } from 'mongoose';
import { AppException } from '@common/exceptions/app.exception';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { LegalLendingPolicyService } from './legal-lending-policy.service';
import { OverduePolicyService } from './overdue-policy.service';
import {
  DEFAULT_OVERDUE_CONFIGURATION,
  type OverdueConfiguration,
} from './overdue-policy.types';
import { OverduePolicyVersion } from './schemas/overdue-policy-version.schema';
import { SystemSetting } from './schemas/system-setting.schema';

function query<T>(value: T) {
  const chain: any = {
    sort: jest.fn(() => chain),
    exec: jest.fn().mockResolvedValue(value),
  };
  return chain;
}

describe('OverduePolicyService', () => {
  function buildService() {
    let current: Record<string, unknown> | null = null;
    const snapshots = new Map<
      string,
      { revision: number; configuration: OverdueConfiguration }
    >();
    const settings = {
      findOne: jest.fn(() => query(current)),
      findOneAndUpdate: jest.fn((_, update) => {
        current = {
          value: update.$set.value,
          revision: update.$set.revision,
          updatedAt: new Date('2026-09-26T00:00:00.000Z'),
          updatedBy: update.$set.updatedBy,
        };
        return query(current);
      }),
    } as unknown as Model<SystemSetting>;
    const versions = {
      create: jest.fn((entry) => {
        snapshots.set(entry.version, {
          revision: entry.revision,
          configuration: entry.configuration,
        });
        return Promise.resolve(entry);
      }),
      findOne: jest.fn((filter) => {
        if (filter.revision) {
          const latest =
            [...snapshots.entries()]
              .map(([version, snapshot]) => ({ version, ...snapshot }))
              .sort((left, right) => right.revision - left.revision)[0] ?? null;
          return query(latest);
        }
        const snapshot = snapshots.get(filter.version);
        return query(
          snapshot
            ? {
                version: filter.version,
                revision: snapshot.revision,
                legalPolicyVersion: snapshot.configuration.legalPolicyVersion,
                configuration: snapshot.configuration,
              }
            : null,
        );
      }),
    } as unknown as Model<OverduePolicyVersion>;
    const auditLogs = {
      create: jest.fn().mockResolvedValue({}),
    } as unknown as Model<AuditLog>;
    return {
      service: new OverduePolicyService(
        settings,
        versions,
        auditLogs,
        new LegalLendingPolicyService(),
      ),
      versions,
      settings,
      auditLogs,
    };
  }

  function draft() {
    return {
      ...DEFAULT_OVERDUE_CONFIGURATION,
      tiers: DEFAULT_OVERDUE_CONFIGURATION.tiers.map((tier) => ({ ...tier })),
    };
  }

  it('uses complete default tiers and monetary limits before admin configuration', async () => {
    const { service } = buildService();
    const result = await service.getOverdueConfiguration();
    expect(
      result.tiers.map((tier) => [tier.minOverdueDays, tier.maxOverdueDays]),
    ).toEqual([
      [1, 5],
      [6, 30],
      [31, 60],
      [61, 90],
      [91, null],
    ]);
    expect(result.tiers.at(-1)).toMatchObject({
      resultingStatus: 'DEFAULTED',
      allowNewLoan: false,
      creditScorePenalty: -100,
    });
    expect(result).toMatchObject({
      revision: 1,
      enabled: true,
      penaltyEnabled: true,
    });
    expect(result).toMatchObject({
      penaltyStartAfterDays: 1,
      defaultAfterDays: 91,
      penaltyBase: 'INSTALLMENT_REMAINING',
      stopNormalInterestAtDefault: true,
      stopPenaltyAtDefault: true,
    });
  });

  it('validates overdue and penalty switches as booleans', async () => {
    const { service } = buildService();
    await expect(
      service.saveOverdueSettingsSection(
        { ...draft(), enabled: 'false' },
        'staff-1',
      ),
    ).rejects.toBeInstanceOf(AppException);
    await expect(
      service.saveOverdueSettingsSection(
        { ...draft(), penaltyEnabled: 0 },
        'staff-1',
      ),
    ).rejects.toBeInstanceOf(AppException);
  });

  it.each([
    [0, 1],
    [3, 4],
    [7, 8],
  ])(
    'derives penalty start from grace period (%i -> %i) and ignores the client threshold',
    async (gracePeriodDays, expectedPenaltyStart) => {
      const { service } = buildService();
      const saved = await service.saveOverdueSettingsSection(
        {
          ...draft(),
          gracePeriodDays,
          penaltyStartAfterDays: 999,
          defaultAfterDays: 91,
        },
        'staff-1',
      );
      expect(saved.value.penaltyStartAfterDays).toBe(expectedPenaltyStart);
      expect(saved.value.defaultAfterDays).toBe(91);
    },
  );

  it('derives defaultAfterDays from the DEFAULTED tier and ignores the client threshold', async () => {
    const { service } = buildService();
    const value = draft();
    value.tiers[3].maxOverdueDays = 119;
    value.tiers[value.tiers.length - 1].minOverdueDays = 120;
    value.defaultAfterDays = 91;
    const saved = await service.saveOverdueSettingsSection(value, 'staff-1');
    expect(saved.value.defaultAfterDays).toBe(120);

    const unchangedTier = draft();
    unchangedTier.defaultAfterDays = 120;
    const savedWithStaleClientValue = await service.saveOverdueSettingsSection(
      unchangedTier,
      'staff-1',
    );
    expect(savedWithStaleClientValue.value.defaultAfterDays).toBe(91);
  });

  it('requires the default threshold to be on or after penalty start', async () => {
    const { service } = buildService();
    await expect(
      service.saveOverdueSettingsSection(
        {
          ...draft(),
          gracePeriodDays: 91,
        },
        'staff-1',
      ),
    ).rejects.toBeInstanceOf(AppException);
  });

  it('validates the explicit penalty base and post-default switches', async () => {
    const { service } = buildService();
    await expect(
      service.saveOverdueSettingsSection(
        { ...draft(), penaltyBase: 'OTHER' },
        'staff-1',
      ),
    ).rejects.toBeInstanceOf(AppException);
    await expect(
      service.saveOverdueSettingsSection(
        { ...draft(), stopPenaltyAtDefault: 'yes' },
        'staff-1',
      ),
    ).rejects.toBeInstanceOf(AppException);
  });

  it('rejects overdue principal multiplier above 150 percent with Vietnamese error', async () => {
    const { service } = buildService();
    const value = { ...draft(), overduePrincipalRateMultiplier: 2 };
    await expect(
      service.saveOverdueSettingsSection(value, 'staff-1'),
    ).rejects.toMatchObject({
      response: expect.objectContaining({
        message: 'Mức lãi quá hạn vượt giới hạn cho phép.',
      }),
    });
  });

  it('rejects late interest above 10 percent annually', async () => {
    const { service } = buildService();
    const value = { ...draft(), lateInterestAnnualRate: 0.11 };
    await expect(
      service.saveOverdueSettingsSection(value, 'staff-1'),
    ).rejects.toBeInstanceOf(AppException);
  });

  it.each([
    ['gap', 7],
    ['overlap', 5],
  ])('rejects tier %s', async (_, secondTierStart) => {
    const { service } = buildService();
    const value = draft();
    value.tiers[1].minOverdueDays = secondTierStart;
    await expect(
      service.saveOverdueSettingsSection(value, 'staff-1'),
    ).rejects.toBeInstanceOf(AppException);
  });

  it('rejects removing every lifetime charge cap', async () => {
    const { service } = buildService();
    const value = {
      ...draft(),
      maxOverdueChargePercent: null,
      maxOverdueChargeAmount: null,
    };
    await expect(
      service.saveOverdueSettingsSection(value, 'staff-1'),
    ).rejects.toBeInstanceOf(AppException);
  });

  it('persists a versioned snapshot and retrieves historical rules', async () => {
    const { service, versions, settings, auditLogs } = buildService();
    const value = draft();
    value.enabled = false;
    value.penaltyEnabled = false;
    // Legacy score policy fields are not admin-editable from this screen/API.
    value.tiers[0].creditScorePenalty = -3;
    const saved = await service.saveOverdueSettingsSection(value, 'staff-1');
    expect(saved.value).toMatchObject({
      revision: 2,
      tierRuleVersion: 'overdue-v2',
      enabled: false,
      penaltyEnabled: false,
    });
    expect(versions.create).toHaveBeenCalledTimes(1);
    expect(settings.findOneAndUpdate).toHaveBeenCalledTimes(1);
    expect(auditLogs.create).toHaveBeenCalledTimes(1);
    const current = await service.getOverdueConfiguration();
    expect(current.tierRuleVersion).toBe(saved.value.tierRuleVersion);
    expect(current.tiers[0].creditScorePenalty).toBe(-5);
    const historical = await service.getOverdueConfigurationByVersion(
      saved.value.tierRuleVersion,
      saved.value.legalPolicyVersion,
    );
    expect(historical.tiers[0].creditScorePenalty).toBe(-5);
    value.tiers[0].creditScorePenalty = -9;
    const next = await service.saveOverdueSettingsSection(value, 'staff-1');
    expect(next.value.revision).toBe(3);
    expect(next.value.tierRuleVersion).toBe('overdue-v3');
    const unchanged = await service.getOverdueConfigurationByVersion(
      saved.value.tierRuleVersion,
      saved.value.legalPolicyVersion,
    );
    expect(unchanged.tiers[0].creditScorePenalty).toBe(-5);
    const auditMetadata = (auditLogs.create as jest.Mock).mock.calls[1][0]
      .metadata;
    expect(auditMetadata).toMatchObject({ oldVersion: 2, newVersion: 3 });
    expect(auditMetadata.oldValue.revision).toBe(2);
    expect(auditMetadata.newValue.revision).toBe(3);
  });
});
