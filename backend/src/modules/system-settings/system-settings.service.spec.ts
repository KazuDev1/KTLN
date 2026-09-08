import { Model } from 'mongoose';
import { AppException } from '@common/exceptions/app.exception';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { SystemSetting } from './schemas/system-setting.schema';
import { SystemSettingsService } from './system-settings.service';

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
      findOneAndUpdate,
      createAuditLog,
    };
  }

  it('returns an empty value for a section that was never stored', async () => {
    const { service } = buildService();
    const result = await service.getSection('general');
    expect(result).toMatchObject({ section: 'general', value: {} });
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
      expect.objectContaining({ new: true, upsert: true }),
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
      expect.objectContaining({ new: true, upsert: true }),
    );

    await expect(
      service.saveSection(
        'loan-risk',
        { autoApprovalThreshold: 1.01 },
        'staff-1',
      ),
    ).rejects.toBeInstanceOf(AppException);
  });
});
