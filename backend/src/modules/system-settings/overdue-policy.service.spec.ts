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
  return { exec: jest.fn().mockResolvedValue(value) };
}

describe('OverduePolicyService', () => {
  function buildService() {
    let current: Record<string, unknown> | null = null;
    const snapshots = new Map<string, OverdueConfiguration>();
    const settings = {
      findOne: jest.fn(() => query(current)),
      findOneAndUpdate: jest.fn((_, update) => {
        current = {
          value: update.$set.value,
          updatedAt: new Date('2026-09-26T00:00:00.000Z'),
          updatedBy: update.$set.updatedBy,
        };
        return query(current);
      }),
    } as unknown as Model<SystemSetting>;
    const versions = {
      create: jest.fn((entry) => {
        snapshots.set(entry.version, entry.configuration);
        return Promise.resolve(entry);
      }),
      findOne: jest.fn(({ version }) => {
        const configuration = snapshots.get(version);
        return query(
          configuration
            ? {
                version,
                legalPolicyVersion: configuration.legalPolicyVersion,
                configuration,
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
    expect(result.tiers.map((tier) => [tier.minOverdueDays, tier.maxOverdueDays])).toEqual([
      [1, 5], [6, 30], [31, 60], [61, 90], [91, null],
    ]);
    expect(result.tiers.at(-1)).toMatchObject({
      resultingStatus: 'DEFAULTED',
      allowNewLoan: false,
      creditScorePenalty: -100,
    });
  });

  it('rejects overdue principal multiplier above 150 percent with Vietnamese error', async () => {
    const { service } = buildService();
    const value = { ...draft(), overduePrincipalRateMultiplier: 2 };
    await expect(service.saveOverdueSettingsSection(value, 'staff-1'))
      .rejects.toMatchObject({
        response: expect.objectContaining({
          message: 'Mức lãi quá hạn vượt giới hạn cho phép.',
        }),
      });
  });

  it('rejects late interest above 10 percent annually', async () => {
    const { service } = buildService();
    const value = { ...draft(), lateInterestAnnualRate: 0.11 };
    await expect(service.saveOverdueSettingsSection(value, 'staff-1'))
      .rejects.toBeInstanceOf(AppException);
  });

  it.each([
    ['gap', 7],
    ['overlap', 5],
  ])('rejects tier %s', async (_, secondTierStart) => {
    const { service } = buildService();
    const value = draft();
    value.tiers[1].minOverdueDays = secondTierStart;
    await expect(service.saveOverdueSettingsSection(value, 'staff-1'))
      .rejects.toBeInstanceOf(AppException);
  });

  it('rejects removing every lifetime charge cap', async () => {
    const { service } = buildService();
    const value = {
      ...draft(),
      maxOverdueChargePercent: null,
      maxOverdueChargeAmount: null,
    };
    await expect(service.saveOverdueSettingsSection(value, 'staff-1'))
      .rejects.toBeInstanceOf(AppException);
  });

  it('persists a versioned snapshot and retrieves historical rules', async () => {
    const { service, versions, settings, auditLogs } = buildService();
    const value = draft();
    value.tiers[0].creditScorePenalty = -3;
    const saved = await service.saveOverdueSettingsSection(value, 'staff-1');
    expect(saved.value.tierRuleVersion).toMatch(/^overdue-/);
    expect(versions.create).toHaveBeenCalledTimes(1);
    expect(settings.findOneAndUpdate).toHaveBeenCalledTimes(1);
    expect(auditLogs.create).toHaveBeenCalledTimes(1);
    const current = await service.getOverdueConfiguration();
    expect(current.tierRuleVersion).toBe(saved.value.tierRuleVersion);
    expect(current.tiers[0].creditScorePenalty).toBe(-3);
    const historical = await service.getOverdueConfigurationByVersion(
      saved.value.tierRuleVersion,
      saved.value.legalPolicyVersion,
    );
    expect(historical.tiers[0].creditScorePenalty).toBe(-3);
    value.tiers[0].creditScorePenalty = -9;
    const next = await service.saveOverdueSettingsSection(value, 'staff-1');
    expect(next.value.tierRuleVersion).not.toBe(saved.value.tierRuleVersion);
    const unchanged = await service.getOverdueConfigurationByVersion(
      saved.value.tierRuleVersion,
      saved.value.legalPolicyVersion,
    );
    expect(unchanged.tiers[0].creditScorePenalty).toBe(-3);
  });
});
