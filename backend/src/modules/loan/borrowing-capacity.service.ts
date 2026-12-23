import { Injectable, ServiceUnavailableException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { FineractService } from '@modules/fineract/fineract.service';
import { CreditScoreService } from '@modules/credit-score/credit-score.service';
import { Loan } from './schemas/loan.schema';
import { BorrowerCreditExposure } from './schemas/borrower-credit-exposure.schema';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { toDecimal128 } from '@common/utils/decimal.util';
import { isValidDebtGroup } from './loan-debt-group';

const OUTSTANDING_STATUSES = ['ACTIVE', 'OVERDUE'] as const;
const RESERVED_APPLICATION_STEPS = ['RECEIVED', 'REVIEW'] as const;
const KEEP_RESERVATION_STEPS = [
  'DRAFT',
  'SIGNATURE',
  'CONFIRMATION',
  'RECEIVED',
  'REVIEW',
] as const;
const OPEN_STATUSES = [
  'ACTIVE',
  'OVERDUE',
  'FUNDING',
  'FUNDED',
  'APPLICATION',
] as const;

export type BorrowingCapacity = {
  creditScore: number;
  scoreBand: string | null;
  maxLoanAmount: number;
  totalBorrowingLimit: number;
  outstandingExposure: number;
  reservedExposure: number;
  usedExposure: number;
  availableBorrowingLimit: number;
  activeLoanCount: number;
  maxConcurrentLoans: number;
  canBorrow: boolean;
  blockedReason: string | null;
};

export function splitBorrowingCapacityLoans<
  T extends { status: string; applicationStep?: string | null },
>(loans: T[]) {
  return {
    outstanding: loans.filter((loan) =>
      OUTSTANDING_STATUSES.includes(loan.status as any),
    ),
    reserved: loans.filter(
      (loan) =>
        loan.status === 'FUNDING' ||
        loan.status === 'FUNDED' ||
        (loan.status === 'APPLICATION' &&
          RESERVED_APPLICATION_STEPS.includes(
            (loan.applicationStep ?? '') as any,
          )),
    ),
  };
}

export function buildBorrowingCapacity(input: {
  creditScore: number;
  scoreBand: string | null;
  maxLoanAmount: number;
  totalBorrowingLimit: number;
  maxConcurrentLoans: number;
  outstandingExposure: number;
  activeServicingLoanCount: number;
  reservations: Array<{ loanId: string; principal: number }>;
  hasDefaultedLoan: boolean;
  riskDataAvailable: boolean;
  debtGroup: number | null;
}): BorrowingCapacity {
  const reservedExposure = sumReservations(input.reservations);
  const usedExposure = input.outstandingExposure + reservedExposure;
  const verifiedGroup =
    input.riskDataAvailable && isValidDebtGroup(input.debtGroup)
      ? input.debtGroup
      : null;
  const availableBorrowingLimit =
    input.hasDefaultedLoan || verifiedGroup === null
      ? 0
      : Math.max(0, input.totalBorrowingLimit - usedExposure);
  const activeLoanCount =
    input.activeServicingLoanCount + input.reservations.length;
  let blockedReason: string | null = null;
  if (input.hasDefaultedLoan) blockedReason = 'DEFAULTED_LOAN';
  else if (verifiedGroup === null) blockedReason = 'RISK_DATA_UNAVAILABLE';
  else if (verifiedGroup >= 3) blockedReason = 'SEVERE_DELINQUENCY';
  else if (activeLoanCount >= input.maxConcurrentLoans)
    blockedReason = 'MAX_CONCURRENT_LOANS_REACHED';
  else if (availableBorrowingLimit <= 0)
    blockedReason = 'BORROWING_LIMIT_EXHAUSTED';

  return {
    creditScore: input.creditScore,
    scoreBand: input.scoreBand,
    maxLoanAmount: input.maxLoanAmount,
    totalBorrowingLimit: input.totalBorrowingLimit,
    outstandingExposure: input.outstandingExposure,
    reservedExposure,
    usedExposure,
    availableBorrowingLimit,
    activeLoanCount,
    maxConcurrentLoans: input.maxConcurrentLoans,
    canBorrow: blockedReason === null,
    blockedReason,
  };
}

export function canReserveBorrowingCapacity(
  capacity: BorrowingCapacity,
  requestedAmount: number,
) {
  return (
    capacity.canBorrow &&
    requestedAmount <= capacity.maxLoanAmount &&
    requestedAmount <= capacity.availableBorrowingLimit &&
    capacity.activeLoanCount < capacity.maxConcurrentLoans
  );
}

const sumReservations = (reservations: Array<{ principal: number }> = []) =>
  reservations.reduce((total, item) => total + Number(item.principal || 0), 0);

@Injectable()
export class BorrowingCapacityService {
  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(BorrowerCreditExposure.name)
    private readonly exposures: Model<BorrowerCreditExposure>,
    private readonly creditScore: CreditScoreService,
    private readonly fineract: FineractService,
  ) {}

  async getBorrowingCapacity(
    borrowerId: string,
    options: { session?: any } = {},
  ): Promise<BorrowingCapacity> {
    const profile = await this.creditScore.getCreditProfile(borrowerId);
    const query: any = this.loans.find({
      borrowerId,
      status: { $in: OPEN_STATUSES },
    });
    if (options.session && typeof query.session === 'function') {
      query.session(options.session);
    }
    const openLoans: any[] = await query
      .select(
        'id status applicationStep amount outstandingPrincipal fineractLoanId',
      )
      .lean()
      .exec();

    const { outstanding: activeLoans, reserved: reservedLoans } =
      splitBorrowingCapacityLoans(openLoans);
    // Pending verification blocks all new borrowing. Show the last stored
    // exposure without making another request to the unavailable provider.
    const refreshed =
      profile.riskDataAvailable && isValidDebtGroup(profile.debtGroup)
        ? await Promise.all(
            activeLoans.map((loan) =>
              this.getFineractOutstanding(loan, options.session),
            ),
          )
        : activeLoans.map((loan) => ({
            principalOutstanding: Number(loan.outstandingPrincipal),
            isOpen: true,
          }));
    const outstandingExposure = refreshed.reduce(
      (sum, loan) => sum + loan.principalOutstanding,
      0,
    );
    const activeCount = refreshed.filter((loan) => loan.isOpen).length;

    await this.reconcileReservations(
      borrowerId,
      reservedLoans,
      options.session,
    );
    const stateQuery: any = this.exposures.findOne({ borrowerId });
    if (options.session && typeof stateQuery.session === 'function') {
      stateQuery.session(options.session);
    }
    const capacityState: any = await stateQuery.lean().exec();
    const reservations: Array<{ loanId: string; principal: number }> =
      capacityState?.reservations ?? [];
    const totalBorrowingLimit = Number(
      profile.band?.totalBorrowingLimit ?? profile.maxLoanAmount,
    );
    const maxConcurrentLoans = Number(profile.band?.maxConcurrentLoans ?? 1);
    return buildBorrowingCapacity({
      creditScore: profile.score,
      scoreBand: profile.band?.rating ?? null,
      maxLoanAmount: profile.maxLoanAmount,
      totalBorrowingLimit,
      maxConcurrentLoans,
      outstandingExposure,
      activeServicingLoanCount: activeCount,
      reservations,
      hasDefaultedLoan: profile.hasDefaultedLoan,
      riskDataAvailable: profile.riskDataAvailable,
      debtGroup: profile.debtGroup,
    });
  }

  /**
   * Atomically adds a loan-specific reservation. The same borrower document is
   * the serialization point for simultaneous applications and the loan id is
   * the idempotency key.
   */
  async reserveApplication(
    borrowerId: string,
    loanId: string,
    requestedAmount: number,
    options: { session?: any } = {},
  ) {
    await this.ensureExposureDocument(borrowerId, options.session);
    const existing: any = await this.exposures
      .findOne({ borrowerId, 'reservations.loanId': loanId })
      .session(options.session ?? null)
      .lean()
      .exec();
    if (existing) return;

    const capacity = await this.getBorrowingCapacity(borrowerId, options);
    if (capacity.blockedReason === 'MAX_CONCURRENT_LOANS_REACHED') {
      throw new AppException(ErrorCode.LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT, {
        message: 'Bạn đã đạt số lượng khoản vay tối đa được phép.',
      });
    }
    if (!capacity.canBorrow) {
      throw new AppException(ErrorCode.ELIGIBILITY_CHANGED, {
        message:
          'Bạn hiện chưa đủ điều kiện vay khoản mới theo chính sách tín dụng.',
      });
    }
    if (requestedAmount > capacity.maxLoanAmount) {
      throw new AppException(ErrorCode.LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT, {
        message: 'Số tiền vay vượt hạn mức tối đa cho mỗi khoản vay.',
        details: { creditLimit: capacity.maxLoanAmount },
      });
    }
    if (requestedAmount > capacity.availableBorrowingLimit) {
      throw new AppException(ErrorCode.LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT, {
        message: `Hạn mức vay khả dụng hiện tại của bạn là ${capacity.availableBorrowingLimit.toLocaleString('vi-VN')} ₫.`,
        details: { availableBorrowingLimit: capacity.availableBorrowingLimit },
      });
    }
    if (!canReserveBorrowingCapacity(capacity, requestedAmount)) {
      throw new AppException(ErrorCode.LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT);
    }

    const currentStateQuery: any = this.exposures.findOne({ borrowerId });
    if (options.session && typeof currentStateQuery.session === 'function') {
      currentStateQuery.session(options.session);
    }
    const currentState: any = await currentStateQuery.lean().exec();
    const reservedCount = currentState?.reservations?.length ?? 0;
    const outstandingLoanCount = Math.max(
      0,
      capacity.activeLoanCount - reservedCount,
    );

    const reservationsExpr = {
      $ifNull: ['$reservations', []],
    };
    const reservationTotalExpr = {
      $sum: {
        $map: {
          input: reservationsExpr,
          as: 'reservation',
          in: '$$reservation.principal',
        },
      },
    };
    const reservationCountExpr = { $size: reservationsExpr };
    const update: any = await this.exposures.updateOne(
      {
        borrowerId,
        reservations: { $not: { $elemMatch: { loanId } } },
        $expr: {
          $and: [
            {
              $lte: [
                { $add: [reservationTotalExpr, requestedAmount] },
                capacity.totalBorrowingLimit - capacity.outstandingExposure,
              ],
            },
            {
              $lt: [
                { $add: [reservationCountExpr, outstandingLoanCount] },
                capacity.maxConcurrentLoans,
              ],
            },
          ],
        },
      },
      {
        $push: { reservations: { loanId, principal: requestedAmount } },
      },
      { session: options.session },
    );
    if ((update?.modifiedCount ?? update?.nModified ?? 0) > 0) return;

    const concurrent: any = await this.exposures
      .findOne({ borrowerId, 'reservations.loanId': loanId })
      .session(options.session ?? null)
      .lean()
      .exec();
    if (concurrent) return;

    // Re-read after losing the atomic compare-and-set so the response reflects
    // the winner's reservation rather than the stale value checked above.
    const fresh = await this.getBorrowingCapacity(borrowerId, options);
    if (fresh.activeLoanCount >= fresh.maxConcurrentLoans) {
      throw new AppException(ErrorCode.LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT, {
        message: 'Bạn đã đạt số lượng khoản vay tối đa được phép.',
      });
    }
    throw new AppException(ErrorCode.LOAN_AMOUNT_EXCEEDS_CREDIT_LIMIT, {
      message: `Hạn mức vay khả dụng hiện tại của bạn là ${fresh.availableBorrowingLimit.toLocaleString('vi-VN')} ₫.`,
      details: { availableBorrowingLimit: fresh.availableBorrowingLimit },
    });
  }

  async releaseApplication(loanId: string, options: { session?: any } = {}) {
    return this.exposures.updateOne(
      { 'reservations.loanId': loanId },
      { $pull: { reservations: { loanId } } },
      { session: options.session },
    );
  }

  private async ensureExposureDocument(borrowerId: string, session?: any) {
    try {
      await this.exposures.updateOne(
        { borrowerId },
        { $setOnInsert: { borrowerId, reservations: [] } },
        { upsert: true, session },
      );
    } catch (error: any) {
      if (error?.code !== 11000) throw error;
    }
  }

  private async reconcileReservations(
    borrowerId: string,
    liveLoans: any[],
    session?: any,
  ) {
    await this.ensureExposureDocument(borrowerId, session);
    for (const loan of liveLoans) {
      await this.exposures.updateOne(
        { borrowerId },
        {
          $addToSet: {
            reservations: {
              loanId: String(loan.id),
              principal: Number(loan.amount?.toString?.() ?? loan.amount ?? 0),
            },
          },
        },
        { session },
      );
    }

    const stateQuery: any = this.exposures.findOne({ borrowerId });
    if (session && typeof stateQuery.session === 'function') {
      stateQuery.session(session);
    }
    const state: any = await stateQuery
      .select('reservations.loanId')
      .lean()
      .exec();
    const reservationIds = (state?.reservations ?? []).map((item: any) =>
      String(item.loanId),
    );
    if (reservationIds.length === 0) return;

    const existingQuery: any = this.loans.find({
      borrowerId,
      id: { $in: reservationIds },
    });
    if (session && typeof existingQuery.session === 'function') {
      existingQuery.session(session);
    }
    const existingLoans = await existingQuery
      .select('id status applicationStep')
      .lean()
      .exec();
    const liveReservedOrPendingIds = new Set<string>(
      existingLoans
        .filter(
          (loan: any) =>
            loan.status === 'FUNDING' ||
            loan.status === 'FUNDED' ||
            (loan.status === 'APPLICATION' &&
              KEEP_RESERVATION_STEPS.includes(loan.applicationStep ?? '')),
        )
        .map((loan: any) => String(loan.id)),
    );
    const staleIds = reservationIds.filter(
      (id: string) => !liveReservedOrPendingIds.has(id),
    );
    if (staleIds.length > 0) {
      await this.exposures.updateOne(
        { borrowerId },
        { $pull: { reservations: { loanId: { $in: staleIds } } } },
        { session },
      );
    }
  }

  private async getFineractOutstanding(loan: any, session?: any) {
    if (!loan.fineractLoanId) {
      throw new ServiceUnavailableException(
        'Không thể xác minh dư nợ khoản vay từ Fineract.',
      );
    }
    let coreLoan: any;
    try {
      coreLoan = await this.fineract.getLoan(String(loan.fineractLoanId));
    } catch {
      throw new ServiceUnavailableException(
        'Không thể xác minh dư nợ khoản vay từ Fineract. Vui lòng thử lại.',
      );
    }
    const rawPrincipal = coreLoan?.summary?.principalOutstanding;
    const principalOutstanding = Number(rawPrincipal);
    if (
      rawPrincipal == null ||
      !Number.isFinite(principalOutstanding) ||
      principalOutstanding < 0
    ) {
      throw new ServiceUnavailableException(
        'Fineract chưa trả được dư nợ hiện tại; hệ thống tạm thời không thể xác nhận hạn mức vay.',
      );
    }

    await this.loans.updateOne(
      { id: String(loan.id) },
      { $set: { outstandingPrincipal: toDecimal128(principalOutstanding) } },
      { session },
    );
    const statusCode = String(coreLoan?.status?.code ?? '').toLowerCase();
    const closed = statusCode.includes('closed');
    return {
      principalOutstanding: closed ? 0 : principalOutstanding,
      isOpen: !closed,
    };
  }
}
