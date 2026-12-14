import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { LegalLendingPolicyService } from './legal-lending-policy.service';
import {
  DEFAULT_OVERDUE_CONFIGURATION,
  OVERDUE_REPAYMENT_STATUSES,
  type OverdueConfiguration,
  type OverdueTierRule,
} from './overdue-policy.types';
import { OverduePolicyVersion } from './schemas/overdue-policy-version.schema';
import { SystemSetting } from './schemas/system-setting.schema';

@Injectable()
export class OverduePolicyService {
  constructor(
    @InjectModel(SystemSetting.name)
    private readonly settings: Model<SystemSetting>,
    @InjectModel(OverduePolicyVersion.name)
    private readonly versions: Model<OverduePolicyVersion>,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
    private readonly legalPolicy: LegalLendingPolicyService,
  ) {}

  private fail(message: string): never {
    throw new AppException(ErrorCode.VALIDATION_ERROR, { message });
  }

  private number(value: unknown, field: string): number {
    if (typeof value !== 'number' || !Number.isFinite(value)) {
      this.fail(`${field} phải là một số hữu hạn.`);
    }
    return value;
  }

  private optionalNumber(value: unknown, field: string): number | null {
    return value == null ? null : this.number(value, field);
  }

  private normalizeTier(
    value: unknown,
    index: number,
    preservedTierRules?: readonly OverdueTierRule[],
  ): OverdueTierRule {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      this.fail(`Tier ${index + 1} không hợp lệ.`);
    }
    const tier = value as Record<string, unknown>;
    const id = tier.id;
    if (typeof id !== 'string' || !/^[a-zA-Z0-9_-]{1,64}$/.test(id)) {
      this.fail(`Mã tier ${index + 1} không hợp lệ.`);
    }
    const minOverdueDays = this.number(tier.minOverdueDays, 'minOverdueDays');
    const maxOverdueDays = this.optionalNumber(
      tier.maxOverdueDays,
      'maxOverdueDays',
    );
    const preservedTierRule =
      preservedTierRules?.find((item) => item.id === id) ??
      preservedTierRules?.[index] ??
      DEFAULT_OVERDUE_CONFIGURATION.tiers[
        Math.min(index, DEFAULT_OVERDUE_CONFIGURATION.tiers.length - 1)
      ];
    const creditScorePenalty = preservedTierRules
      ? preservedTierRule.creditScorePenalty
      : this.number(tier.creditScorePenalty, 'creditScorePenalty');
    if (
      !Number.isSafeInteger(minOverdueDays) ||
      minOverdueDays < 1 ||
      (maxOverdueDays !== null &&
        (!Number.isSafeInteger(maxOverdueDays) ||
          maxOverdueDays < minOverdueDays))
    ) {
      this.fail('Khoảng ngày quá hạn không hợp lệ.');
    }
    if (!Number.isSafeInteger(creditScorePenalty) || creditScorePenalty > 0) {
      this.fail('Điểm trừ tín dụng phải là số nguyên không dương.');
    }
    if (!preservedTierRules && typeof tier.allowNewLoan !== 'boolean') {
      this.fail('allowNewLoan phải là true hoặc false.');
    }
    if (
      typeof tier.resultingStatus !== 'string' ||
      !OVERDUE_REPAYMENT_STATUSES.includes(
        tier.resultingStatus as (typeof OVERDUE_REPAYMENT_STATUSES)[number],
      )
    ) {
      this.fail('Trạng thái quá hạn không hợp lệ.');
    }
    return {
      id,
      minOverdueDays,
      maxOverdueDays,
      creditScorePenalty,
      allowNewLoan: preservedTierRules
        ? preservedTierRule.allowNewLoan
        : (tier.allowNewLoan as boolean),
      resultingStatus:
        tier.resultingStatus as OverdueTierRule['resultingStatus'],
    };
  }

  private normalize(
    value: unknown,
    preservedTierRules?: readonly OverdueTierRule[],
  ): Omit<
    OverdueConfiguration,
    'revision' | 'tierRuleVersion' | 'legalPolicyVersion'
  > {
    if (!value || typeof value !== 'object' || Array.isArray(value)) {
      this.fail('Cấu hình quá hạn phải là một JSON object.');
    }
    const source = value as Record<string, unknown>;
    if (
      !Array.isArray(source.tiers) ||
      source.tiers.length < 1 ||
      source.tiers.length > 20
    ) {
      this.fail('Cần cấu hình từ 1 đến 20 tier quá hạn.');
    }
    const tiers = source.tiers.map((tier, index) =>
      this.normalizeTier(tier, index, preservedTierRules),
    );
    const enabled = source.enabled ?? true;
    const penaltyEnabled = source.penaltyEnabled ?? true;
    if (typeof enabled !== 'boolean') {
      this.fail('enabled phải là true hoặc false.');
    }
    if (typeof penaltyEnabled !== 'boolean') {
      this.fail('penaltyEnabled phải là true hoặc false.');
    }
    const ids = new Set<string>();
    let nextMin = 1;
    for (let index = 0; index < tiers.length; index += 1) {
      const tier = tiers[index];
      if (ids.has(tier.id)) this.fail('Mã tier quá hạn bị trùng.');
      ids.add(tier.id);
      if (tier.minOverdueDays !== nextMin) {
        this.fail(
          'Các tier quá hạn phải liên tục, không chồng lấn hoặc bỏ trống ngày.',
        );
      }
      if (index === tiers.length - 1) {
        if (
          tier.maxOverdueDays !== null ||
          tier.resultingStatus !== 'DEFAULTED' ||
          tier.allowNewLoan
        ) {
          this.fail(
            'Tier cuối phải không giới hạn ngày, có trạng thái DEFAULTED và chặn vay mới.',
          );
        }
      } else {
        if (
          tier.maxOverdueDays === null ||
          tier.resultingStatus === 'DEFAULTED'
        ) {
          this.fail(
            'Chỉ tier cuối được có trạng thái DEFAULTED và ngày kết thúc không giới hạn.',
          );
        }
        nextMin = tier.maxOverdueDays + 1;
      }
    }

    const overduePrincipalRateMultiplier = this.number(
      source.overduePrincipalRateMultiplier,
      'overduePrincipalRateMultiplier',
    );
    const lateInterestAnnualRate = this.number(
      source.lateInterestAnnualRate,
      'lateInterestAnnualRate',
    );
    const maxOverdueChargePercent = this.optionalNumber(
      source.maxOverdueChargePercent,
      'maxOverdueChargePercent',
    );
    const maxOverdueChargeAmount = this.optionalNumber(
      source.maxOverdueChargeAmount,
      'maxOverdueChargeAmount',
    );
    const gracePeriodDays = this.number(
      source.gracePeriodDays,
      'gracePeriodDays',
    );
    if (
      !Number.isSafeInteger(gracePeriodDays) ||
      gracePeriodDays < 0 ||
      gracePeriodDays > 365
    ) {
      this.fail('gracePeriodDays phải từ 0 đến 365.');
    }
    // The penalty start is derived from grace period. Ignore any client value
    // so the two policy inputs cannot drift apart.
    const penaltyStartAfterDays = gracePeriodDays + 1;
    // DEFAULTED tier start is the single source of truth. Ignore any legacy or
    // client-supplied defaultAfterDays field so the two values cannot diverge.
    const defaultTier = tiers.find(
      (tier) => tier.resultingStatus === 'DEFAULTED',
    );
    if (!defaultTier)
      this.fail(
        'Cần có một tier DEFAULTED để xác định ngày chuyển sang nợ xấu.',
      );
    const defaultAfterDays = defaultTier.minOverdueDays;
    const penaltyBase =
      source.penaltyBase ?? DEFAULT_OVERDUE_CONFIGURATION.penaltyBase;
    const stopNormalInterestAtDefault =
      source.stopNormalInterestAtDefault ??
      DEFAULT_OVERDUE_CONFIGURATION.stopNormalInterestAtDefault;
    const stopPenaltyAtDefault =
      source.stopPenaltyAtDefault ??
      DEFAULT_OVERDUE_CONFIGURATION.stopPenaltyAtDefault;
    this.legalPolicy.assertOverduePrincipalMultiplier(
      overduePrincipalRateMultiplier,
    );
    this.legalPolicy.assertLateInterestAnnualRate(lateInterestAnnualRate);
    this.legalPolicy.assertAccrualCap(
      maxOverdueChargePercent,
      maxOverdueChargeAmount,
    );
    if (
      !Number.isSafeInteger(defaultAfterDays) ||
      defaultAfterDays < 2 ||
      defaultAfterDays > 3650
    ) {
      this.fail('defaultAfterDays must be between 2 and 3650.');
    }
    if (defaultAfterDays < penaltyStartAfterDays) {
      this.fail(
        'defaultAfterDays must be greater than or equal to penaltyStartAfterDays.',
      );
    }
    if (
      penaltyBase !== 'INSTALLMENT_REMAINING' &&
      penaltyBase !== 'LOAN_PRINCIPAL_OUTSTANDING'
    ) {
      this.fail('penaltyBase is invalid.');
    }
    if (typeof stopNormalInterestAtDefault !== 'boolean') {
      this.fail('stopNormalInterestAtDefault must be true or false.');
    }
    if (typeof stopPenaltyAtDefault !== 'boolean') {
      this.fail('stopPenaltyAtDefault must be true or false.');
    }
    return {
      enabled,
      penaltyEnabled,
      tiers,
      overduePrincipalRateMultiplier,
      lateInterestAnnualRate,
      maxOverdueChargePercent,
      maxOverdueChargeAmount,
      gracePeriodDays,
      penaltyStartAfterDays,
      defaultAfterDays,
      penaltyBase: penaltyBase,
      stopNormalInterestAtDefault,
      stopPenaltyAtDefault,
    };
  }

  private defaults(): OverdueConfiguration {
    return {
      ...DEFAULT_OVERDUE_CONFIGURATION,
      tiers: DEFAULT_OVERDUE_CONFIGURATION.tiers.map((tier) => ({ ...tier })),
    };
  }

  private fromStored(value: unknown): OverdueConfiguration {
    const normalized = this.normalize(value);
    const source = value as Record<string, unknown>;
    if (
      typeof source.tierRuleVersion !== 'string' ||
      source.tierRuleVersion.length === 0 ||
      source.legalPolicyVersion !== this.legalPolicy.getCurrentPolicy().version
    ) {
      this.fail('Phiên bản cấu hình quá hạn không hợp lệ.');
    }
    return {
      ...normalized,
      revision:
        Number.isSafeInteger(source.revision) && Number(source.revision) > 0
          ? Number(source.revision)
          : 1,
      tierRuleVersion: source.tierRuleVersion,
      legalPolicyVersion: source.legalPolicyVersion,
    };
  }

  async getOverdueConfiguration(): Promise<OverdueConfiguration> {
    const record = await this.settings.findOne({ section: 'overdue' }).exec();
    return record ? this.fromStored(record.value) : this.defaults();
  }

  async getOverdueConfigurationByVersion(
    tierRuleVersion: string,
    legalPolicyVersion: string,
  ): Promise<OverdueConfiguration> {
    if (tierRuleVersion === DEFAULT_OVERDUE_CONFIGURATION.tierRuleVersion) {
      if (
        legalPolicyVersion !== DEFAULT_OVERDUE_CONFIGURATION.legalPolicyVersion
      ) {
        this.fail('Phiên bản chính sách pháp lý không khớp.');
      }
      return this.defaults();
    }
    const snapshot = await this.versions
      .findOne({ version: tierRuleVersion })
      .exec();
    if (!snapshot || snapshot.legalPolicyVersion !== legalPolicyVersion) {
      this.fail('Không tìm thấy phiên bản cấu hình quá hạn của khoản vay.');
    }
    // The snapshot was validated when written. Do not revalidate old loans
    // against a newer policy, which could change their historical terms.
    const historical = snapshot.configuration;
    return {
      ...this.normalize(historical),
      revision: snapshot.revision ?? historical.revision ?? 1,
      tierRuleVersion: historical.tierRuleVersion,
      legalPolicyVersion: snapshot.legalPolicyVersion,
      tiers: historical.tiers.map((tier) => ({ ...tier })),
    };
  }

  async getOverdueSettingsSection() {
    const record = await this.settings.findOne({ section: 'overdue' }).exec();
    return {
      section: 'overdue',
      value: record ? this.fromStored(record.value) : this.defaults(),
      updatedAt: record?.updatedAt ?? null,
      updatedBy: record?.updatedBy ?? null,
    };
  }

  async saveOverdueSettingsSection(value: unknown, staffId: string) {
    let previousValue: OverdueConfiguration = this.defaults();
    let configuration: OverdueConfiguration | null = null;
    let record: any = null;

    // The unique version key also prevents two concurrent admin writes from
    // claiming the same revision. Retry a collision after observing the winner.
    for (let attempt = 0; attempt < 4; attempt += 1) {
      const current = await this.settings
        .findOne({ section: 'overdue' })
        .exec();
      previousValue = current
        ? this.fromStored(current.value)
        : this.defaults();
      const latest = await this.versions
        .findOne({ revision: { $gt: 0 } })
        .sort({ revision: -1 })
        .exec();
      const revision =
        Math.max(
          current?.revision ?? previousValue.revision,
          latest?.revision ?? 1,
        ) + 1;
      const normalized = this.normalize(value, previousValue.tiers);
      configuration = {
        ...normalized,
        revision,
        tierRuleVersion: `overdue-v${revision}`,
        legalPolicyVersion: this.legalPolicy.getCurrentPolicy().version,
      };

      try {
        await this.versions.create({
          version: configuration.tierRuleVersion,
          revision,
          legalPolicyVersion: configuration.legalPolicyVersion,
          configuration,
          createdBy: staffId,
        });
      } catch (error) {
        if ((error as { code?: number })?.code === 11000 && attempt < 3)
          continue;
        throw error;
      }

      try {
        record = await this.settings
          .findOneAndUpdate(
            {
              section: 'overdue',
              $or: [
                { revision: { $lt: revision } },
                { revision: { $exists: false } },
                { revision: null },
              ],
            },
            { $set: { value: configuration, updatedBy: staffId, revision } },
            {
              returnDocument: 'after',
              upsert: true,
              setDefaultsOnInsert: true,
            },
          )
          .exec();
        break;
      } catch (error) {
        if ((error as { code?: number })?.code === 11000 && attempt < 3)
          continue;
        throw error;
      }
    }
    if (!configuration || !record) {
      this.fail(
        'Cấu hình đã được cập nhật đồng thời. Vui lòng tải lại và thử lại.',
      );
    }

    await this.auditLogs.create({
      action: 'SYSTEM_SETTINGS_UPDATED',
      actorUserId: staffId,
      result: 'SUCCESS',
      targetId: 'overdue',
      targetType: 'SETTINGS',
      metadata: {
        section: 'overdue',
        oldVersion: previousValue.revision,
        newVersion: configuration.revision,
        oldTierRuleVersion: previousValue.tierRuleVersion,
        tierRuleVersion: configuration.tierRuleVersion,
        legalPolicyVersion: configuration.legalPolicyVersion,
        oldValue: previousValue,
        newValue: configuration,
      },
    });
    return {
      section: 'overdue',
      value: configuration,
      updatedAt: record.updatedAt,
      updatedBy: record.updatedBy,
    };
  }
}
