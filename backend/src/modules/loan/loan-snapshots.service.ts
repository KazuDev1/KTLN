import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { SystemSettingsService } from '@modules/system-settings/system-settings.service';
import { Injectable, Optional } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { buildDefaultDebtSnapshot } from './loan-default-debt';
import { Loan } from './schemas/loan.schema';
@Injectable()
export class LoanSnapshotsService {
  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @Optional() private readonly systemSettings?: SystemSettingsService,
  ) {}
  async fundingSnapshotFields(startedAt: Date) {
    const policy = await this.systemSettings
      ?.getFundingPolicy?.()
      .catch(() => null);
    const fundingDurationDays = Number(policy?.fundingDurationDays ?? 30);
    if (
      !Number.isInteger(fundingDurationDays) ||
      fundingDurationDays < 1 ||
      fundingDurationDays > 365
    ) {
      throw new AppException(ErrorCode.VALIDATION_ERROR, {
        message: 'Funding duration must be configured from 1 to 365 days',
      });
    }
    return {
      fundingDurationDays,
      fundingStartedAt: startedAt,
      fundingExpiresAt: new Date(
        startedAt.getTime() + fundingDurationDays * 24 * 60 * 60 * 1000,
      ),
    };
  }
  async captureDefaultDebtSnapshot(
    loan: Loan,
    coreLoan: Parameters<typeof buildDefaultDebtSnapshot>[0],
    overdue: Parameters<typeof buildDefaultDebtSnapshot>[1],
    asOf: Date,
    cutoffAt = asOf,
  ) {
    if (loan.defaultedAt && loan.defaultDebtSnapshot) return;
    const snapshot = buildDefaultDebtSnapshot(
      coreLoan,
      overdue,
      asOf,
      cutoffAt,
    );
    const model = this.loans;
    let captured: Loan | null = null;
    if (typeof model.findOneAndUpdate === 'function') {
      const query = model.findOneAndUpdate(
        {
          id: loan.id,
          $or: [{ defaultedAt: null }, { defaultedAt: { $exists: false } }],
        },
        { $set: { defaultedAt: asOf, defaultDebtSnapshot: snapshot } },
        { returnDocument: 'after' },
      );
      captured =
        typeof query?.exec === 'function' ? await query.exec() : await query;
    }
    if (!captured && typeof model.findOne === 'function') {
      const query = model.findOne({ id: loan.id });
      const current =
        typeof query?.exec === 'function' ? await query.exec() : await query;
      if (current?.defaultedAt && current?.defaultDebtSnapshot)
        captured = current;
    }
    // Unit containers and old records may not return the updated document;
    // assigning the immutable fields locally keeps the current sync response
    // correct while the database predicate above remains the concurrency guard.
    if (captured) {
      loan.defaultedAt = captured.defaultedAt ?? asOf;
      loan.defaultDebtSnapshot = captured.defaultDebtSnapshot ?? snapshot;
    } else {
      loan.defaultedAt = loan.defaultedAt ?? asOf;
      loan.defaultDebtSnapshot = loan.defaultDebtSnapshot ?? snapshot;
    }
  }
}
