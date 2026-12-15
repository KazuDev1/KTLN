import {
  ConflictException,
  ForbiddenException,
  Injectable,
  NotFoundException,
} from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { createHash } from 'crypto';
import { Model } from 'mongoose';
import { decimalToSafeNumber } from '@common/utils/decimal.util';
import { generateCanonicalId } from '@common/utils/id-generator';
import { BankingService } from '@modules/banking/banking.service';
import { FineractService } from '@modules/fineract/fineract.service';
import { FinancialMovementService } from '@modules/financial-movement/financial-movement.service';
import { FinancialMovement } from '@modules/financial-movement/schemas/financial-movement.schema';
import { Investment } from '@modules/investment/schemas/investment.schema';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { Payment } from '@modules/payment/schemas/payment.schema';
import { PlatformFeeTransaction } from '@modules/loan/schemas/platform-fee-transaction.schema';
import { NotificationService } from '@modules/notification/notification.service';
import { PaymentService } from '@modules/payment/payment.service';
import { InvestorSettlementRequest } from './schemas/investor-settlement-request.schema';
import {
  buildCurrentOwnershipSnapshot,
  ownershipSnapshotMatches,
  resolveInvestorVoteState,
  uniqueEligibleInvestorIds,
  votingSummary,
  investorSettlementCreateWindow,
} from './investor-settlement.policy';

const VOTE_TTL_HOURS = 48;
const AGREEMENT_VERSION = 'INVESTOR_REQUESTED_EARLY_SETTLEMENT_V1';
const uniqueIds = (ids: unknown[]) => [
  ...new Set(
    ids.filter((id): id is string => typeof id === 'string' && Boolean(id)),
  ),
];

export function splitPlatformFeeByInvestor(
  total: number,
  investorIds: string[],
) {
  if (!Number.isSafeInteger(total) || total < 0)
    throw new Error('Invalid platform fee total');
  const ids = [...new Set(investorIds)].sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
  if (ids.length === 0)
    return [] as Array<{ investorId: string; amount: number }>;
  const perInvestor = Math.floor(total / ids.length);
  const remainder = total - perInvestor * ids.length;
  return ids.map((investorId, index) => ({
    investorId,
    amount: perInvestor + (index === ids.length - 1 ? remainder : 0),
  }));
}

type OwnershipPosition = {
  investmentId: string;
  investorId: string;
  status: string;
  outstandingOwnershipCents: string;
  snapshotAt?: string;
};

@Injectable()
export class InvestorSettlementService {
  constructor(
    @InjectModel(InvestorSettlementRequest.name)
    private readonly requests: Model<InvestorSettlementRequest>,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(Investment.name)
    private readonly investments: Model<Investment>,
    @InjectModel(PlatformFeeTransaction.name)
    private readonly platformFees: Model<PlatformFeeTransaction>,
    @InjectModel(FinancialMovement.name)
    private readonly movementsModel: Model<FinancialMovement>,
    @InjectModel(Payment.name) private readonly payments: Model<Payment>,
    private readonly paymentService: PaymentService,
    private readonly banking: BankingService,
    private readonly fineract: FineractService,
    private readonly movements: FinancialMovementService,
    private readonly notifications: NotificationService,
  ) {}

  async investorPreview(investorId: string, investmentId: string) {
    const position = await this.investments
      .findOne({ id: investmentId, investorId })
      .lean()
      .exec();
    if (!position) throw new NotFoundException('Investment position not found');
    const loan = await this.loans
      .findOne({ id: position.loanId })
      .lean()
      .exec();
    if (!loan) throw new NotFoundException('Loan not found');
    const snapshot = await this.currentOwnershipSnapshot(loan.id);
    const window = investorSettlementCreateWindow(loan);
    const ownsPosition = snapshot.some(
      (row) =>
        row.investmentId === position.id && row.investorId === investorId,
    );
    if (
      !ownsPosition ||
      loan.investorSettlementRequestId ||
      loan.repaymentOperationKey
    ) {
      window.canCreateRequest = false;
      window.ineligibleReason = !ownsPosition
        ? 'Vị thế không còn ownership hiện tại.'
        : 'Khoản vay đang có đề nghị hoặc giao dịch tài chính cần xử lý.';
      window.reasonCode = 'INVESTOR_SETTLEMENT_OPERATION_CONFLICT';
    }
    const feeTotal = decimalToSafeNumber(loan.acceptedPlatformFee ?? 0);
    const allocations = this.feeAllocations(feeTotal, snapshot);
    const quote = window.canCreateRequest
      ? await this.paymentService.getInvestorRequestPayoffQuote(
          loan.borrowerId,
          loan.id,
          `PREVIEW-${investmentId}`,
          { total: feeTotal, allocations },
        )
      : null;
    return {
      ...window,
      loanId: loan.id,
      investmentId,
      status: loan.status,
      outstandingPrincipal:
        quote?.outstandingPrincipal ??
        decimalToSafeNumber(loan.outstandingPrincipal ?? 0),
      normalInterest: quote?.normalInterest ?? 0,
      accruedInterest: quote?.accruedInterest ?? 0,
      overduePrincipalInterest: quote?.overduePrincipalInterest ?? 0,
      lateInterestOnUnpaidInterest: quote?.lateInterestOnUnpaidInterest ?? 0,
      overdueObligations: quote ? quote.overdueInterest + quote.lateFees : 0,
      otherLegitimateCharges: quote?.otherFees ?? 0,
      estimatedSettlementAmount: quote?.totalPayoffAmount ?? 0,
      earlySettlementFee: 0,
      borrowerPlatformFee: 0,
      investorPlatformFeeTotal: feeTotal,
      investorPlatformFeeAllocations: allocations,
      myPlatformFee:
        allocations.find((item) => item.investorId === investorId)?.amount ?? 0,
      currentInvestorCount: uniqueEligibleInvestorIds(snapshot).length,
      voteRequired: uniqueEligibleInvestorIds(snapshot).length > 1,
      expiryHours: VOTE_TTL_HOURS,
      futureInterestWarning:
        'Bạn sẽ không nhận phần lãi chưa phát sinh của thời gian còn lại.',
    };
  }

  async createRequest(
    investorId: string,
    investmentId: string,
    verificationReference: string | null,
  ) {
    const position = await this.investments
      .findOne({ id: investmentId, investorId })
      .lean()
      .exec();
    if (!position) throw new NotFoundException('Investment position not found');
    const loan = await this.loans.findOne({ id: position.loanId }).exec();
    if (!loan) throw new NotFoundException('Loan not found');
    this.assertCreateWindow(loan);
    const snapshotAt = new Date().toISOString();
    const snapshot = (await this.currentOwnershipSnapshot(loan.id)).map(
      (row) => ({ ...row, snapshotAt }),
    );
    if (
      !snapshot.some(
        (row) =>
          row.investmentId === investmentId && row.investorId === investorId,
      )
    ) {
      throw new ConflictException(
        'Only a current investor with outstanding ownership can propose settlement',
      );
    }
    const requestId = generateCanonicalId('isr');
    const expiresAt = new Date(Date.now() + VOTE_TTL_HOURS * 60 * 60 * 1000);
    const feeTotal = decimalToSafeNumber(loan.acceptedPlatformFee ?? 0);
    const previousOpenRequest = await this.requests
      .findOne({
        loanId: loan.id,
        status: { $in: ['INVESTOR_VOTING', 'WAITING_BORROWER'] },
      })
      .exec();
    if (
      previousOpenRequest &&
      previousOpenRequest.expiresAt.getTime() <= Date.now()
    ) {
      await this.finishWithoutPayment(previousOpenRequest, 'EXPIRED');
    }
    const allocations = this.feeAllocations(feeTotal, snapshot);
    const quote = await this.paymentService.getInvestorRequestPayoffQuote(
      loan.borrowerId,
      loan.id,
      requestId,
      { total: feeTotal, allocations },
    );
    const previewSnapshot = this.quoteSnapshot(quote, feeTotal, allocations);
    const hash = this.hash({
      loanId: loan.id,
      snapshot,
      feeTotal,
      allocations,
      previewSnapshot,
    });
    const ownershipVotes = votingSummary(snapshot, []);
    const voters = ownershipVotes.investors.map((owner) => ({
      ...owner,
      snapshotAt,
      investorId: owner.investorId,
      decision: owner.investorId === investorId ? 'APPROVED' : 'PENDING',
      votedAt: owner.investorId === investorId ? new Date() : null,
      securityMethod:
        owner.investorId === investorId
          ? 'TRANSACTION_PIN_AND_SMART_OTP'
          : null,
      verificationReference:
        owner.investorId === investorId ? verificationReference : null,
      termsHash: hash,
    }));
    const status = resolveInvestorVoteState(voters, snapshot);
    const createdAt = new Date();
    const timeWindowSnapshot = this.assertCreateWindow(loan, createdAt);

    const claimed = await this.loans
      .findOneAndUpdate(
        {
          id: loan.id,
          status: 'ACTIVE',
          defaultedAt: null,
          repaymentStatus: null,
          overdueType: null,
          $and: [
            {
              $or: [
                { repaymentOperationKey: null },
                { repaymentOperationKey: { $exists: false } },
              ],
            },
          ],
          $or: [
            { investorSettlementRequestId: null },
            { investorSettlementRequestId: { $exists: false } },
          ],
        },
        {
          $set: {
            investorSettlementRequestId: requestId,
            investorSettlementRequestAt: new Date(),
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!claimed)
      throw new ConflictException(
        'A settlement request is already active for this loan',
      );

    try {
      const request = await this.requests.create({
        id: requestId,
        loanId: loan.id,
        borrowerId: loan.borrowerId,
        initiatorInvestorId: investorId,
        initiatingInvestmentId: investmentId,
        settlementInitiator: 'INVESTOR_REQUEST',
        status,
        createdAt,
        timeWindowSnapshot: {
          ...timeWindowSnapshot,
          createdWithinAllowedWindow: true,
          evaluatedAt: createdAt.toISOString(),
        },
        expiresAt,
        ownershipSnapshot: snapshot,
        voters,
        platformFeeTotal: feeTotal,
        platformFeeAllocations: allocations.map((item) => ({
          ...item,
          status: 'PENDING',
          idempotencyKey: `INVESTOR_REQUEST:${requestId}:PLATFORM_FEE:${item.investorId}`,
          movementId: null,
        })),
        previewSnapshot,
        quoteSnapshot: null,
        quoteToken: null,
        quoteHash: null,
        borrowerDecision: null,
        agreementEvidence: [
          {
            event: 'REQUEST_CREATED',
            actorUserId: investorId,
            at: new Date(),
            termsVersion: AGREEMENT_VERSION,
            termsHash: hash,
            securityMethod: 'TRANSACTION_PIN_AND_SMART_OTP',
            verificationReference,
          },
        ],
        paymentId: null,
        failureCode: null,
        failureMessageSafe: null,
        completedAt: null,
      });
      if (status === 'INVESTOR_VOTING') {
        await this.notifyEligibleVoters(request, investorId);
      } else {
        await this.notifyBorrower(request);
      }
      return this.publicRequest(request);
    } catch (error) {
      await this.loans
        .updateOne(
          { id: loan.id, investorSettlementRequestId: requestId },
          {
            $set: {
              investorSettlementRequestId: null,
              investorSettlementRequestAt: null,
            },
          },
        )
        .exec();
      throw error;
    }
  }

  async investorList(investorId: string) {
    const requests = await this.requests
      .find({
        $or: [
          { initiatorInvestorId: investorId },
          { 'voters.investorId': investorId },
        ],
      })
      .sort({ createdAt: -1 })
      .limit(100)
      .exec();
    return requests.map((request) => this.publicRequest(request));
  }

  async investorDetail(investorId: string, requestId: string) {
    const request = await this.requests
      .findOne({
        id: requestId,
        $or: [
          { initiatorInvestorId: investorId },
          { 'voters.investorId': investorId },
        ],
      })
      .exec();
    if (!request)
      throw new ForbiddenException(
        'You are not authorized to view this settlement request',
      );
    return {
      ...this.publicRequest(request),
      myVote:
        request.voters.find((voter: any) => voter.investorId === investorId)
          ?.decision ?? null,
      myPlatformFee:
        (request.platformFeeAllocations as any[]).find(
          (item) => item.investorId === investorId,
        )?.amount ?? 0,
    };
  }

  async vote(
    investorId: string,
    requestId: string,
    decision: 'APPROVE' | 'REJECT',
    verificationReference: string | null,
  ) {
    const request = await this.getRequest(requestId);
    const normalizedDecision = decision === 'APPROVE' ? 'APPROVED' : 'REJECTED';
    const ownVote = request.voters.find(
      (voter: any) => voter.investorId === investorId,
    );
    if (!ownVote)
      throw new ConflictException(
        'You are not an eligible voter for this proposal',
      );
    if (ownVote.decision !== 'PENDING') {
      if (ownVote.decision === normalizedDecision)
        return this.publicRequest(request);
      throw new ConflictException('Your vote has already been recorded');
    }
    if (request.status !== 'INVESTOR_VOTING')
      throw new ConflictException('This request is not accepting votes');
    if (request.expiresAt.getTime() <= Date.now()) {
      await this.finishWithoutPayment(request, 'EXPIRED');
      throw new ConflictException('This settlement proposal has expired');
    }
    await this.assertFreshOwnership(request);
    const updated = await this.requests
      .findOneAndUpdate(
        {
          id: requestId,
          status: 'INVESTOR_VOTING',
          voters: { $elemMatch: { investorId, decision: 'PENDING' } },
        },
        {
          $set: {
            'voters.$.decision':
              decision === 'APPROVE' ? 'APPROVED' : 'REJECTED',
            'voters.$.votedAt': new Date(),
            'voters.$.securityMethod': 'TRANSACTION_PIN_AND_SMART_OTP',
            'voters.$.verificationReference': verificationReference,
            'voters.$.termsHash': this.hash({
              requestId,
              ownershipSnapshot: request.ownershipSnapshot,
              platformFeeAllocations: request.platformFeeAllocations,
              futureInterestWaived: true,
            }),
          },
        },
        { returnDocument: 'after' },
      )
      .exec();
    if (!updated) {
      const current = await this.getRequest(requestId);
      const previous = current.voters.find(
        (voter: any) => voter.investorId === investorId,
      );
      if (
        previous?.decision ===
        (decision === 'APPROVE' ? 'APPROVED' : 'REJECTED')
      )
        return this.publicRequest(current);
      throw new ConflictException('Your vote has already been recorded');
    }
    const initiatorDecision = normalizedDecision;
    await this.notifyInvestors(
      request,
      'INVESTOR_SETTLEMENT_VOTE',
      decision === 'APPROVE' ? 'Nhà đầu tư đã đồng ý' : 'Nhà đầu tư đã từ chối',
      decision === 'APPROVE'
        ? 'Một nhà đầu tư đã đồng ý với đề nghị tất toán sớm.'
        : 'Một nhà đầu tư đã từ chối đề nghị tất toán sớm.',
      `vote:${investorId}:${initiatorDecision}`,
    );
    if (decision === 'REJECT') {
      await this.requests
        .updateOne(
          { id: requestId, status: 'INVESTOR_VOTING' },
          { $set: { status: 'REJECTED_BY_INVESTORS' } },
        )
        .exec();
      await this.releaseLoanClaim(request.loanId, requestId);
    } else {
      const current = await this.getRequest(requestId);
      if (
        resolveInvestorVoteState(
          current.voters as Array<{ investorId: string; decision: string }>,
          current.ownershipSnapshot as any,
        ) === 'WAITING_BORROWER'
      ) {
        const result = await this.requests
          .updateOne(
            { id: requestId, status: 'INVESTOR_VOTING' },
            { $set: { status: 'WAITING_BORROWER' } },
          )
          .exec();
        if (result.modifiedCount) {
          await this.notifyBorrower(current);
          await this.notifyInvestors(
            current,
            'INVESTOR_SETTLEMENT_VOTE_COMPLETE',
            'Đã đủ đồng thuận nhà đầu tư',
            'Tất cả nhà đầu tư hiện tại đã đồng ý. Đề nghị đã được gửi cho người vay.',
            `complete:${requestId}`,
          );
        }
      }
    }
    return this.publicRequest(await this.getRequest(requestId));
  }

  async cancel(investorId: string, requestId: string) {
    const request = await this.getRequest(requestId);
    if (request.initiatorInvestorId !== investorId)
      throw new NotFoundException('Settlement request not found');
    if (!['INVESTOR_VOTING', 'WAITING_BORROWER'].includes(request.status))
      throw new ConflictException('This request can no longer be cancelled');
    const result = await this.requests
      .updateOne(
        { id: requestId, status: request.status },
        { $set: { status: 'CANCELLED' } },
      )
      .exec();
    if (result.modifiedCount)
      await this.releaseLoanClaim(request.loanId, requestId);
    return this.publicRequest(await this.getRequest(requestId));
  }

  async borrowerList(borrowerId: string) {
    const requests = await this.requests
      .find({ borrowerId })
      .sort({ createdAt: -1 })
      .limit(100)
      .exec();
    return requests.map((request) => this.publicRequest(request));
  }

  async borrowerDetail(borrowerId: string, requestId: string) {
    const request = await this.requests
      .findOne({ id: requestId })
      .select('+quoteToken')
      .exec();
    if (!request) throw new NotFoundException('Settlement request not found');
    const loan = await this.loans
      .findOne({ id: request.loanId })
      .select('borrowerId')
      .lean()
      .exec();
    if (!loan || String(loan.borrowerId) !== borrowerId) {
      throw new ForbiddenException(
        'You are not authorized to view this settlement request',
      );
    }
    if (request.status === 'WAITING_BORROWER') {
      try {
        await this.assertFreshOwnership(request);
        if (request.expiresAt.getTime() <= Date.now()) {
          await this.finishWithoutPayment(request, 'EXPIRED');
        } else {
          const quote = await this.paymentService.getInvestorRequestPayoffQuote(
            borrowerId,
            request.loanId,
            request.id,
            {
              total: request.platformFeeTotal,
              allocations: (request.platformFeeAllocations as any[]).map(
                (item) => ({
                  investorId: item.investorId,
                  amount: item.amount,
                }),
              ),
            },
          );
          request.quoteSnapshot = this.quoteSnapshot(
            quote,
            request.platformFeeTotal,
            request.platformFeeAllocations as any[],
          );
          request.quoteToken = quote.quoteToken;
          request.quoteHash = this.hash(quote.quoteToken);
          await request.save();
        }
      } catch (error) {
        const current = await this.getRequest(request.id);
        if (current.status !== 'STALE_REQUIRES_REVIEW') throw error;
      }
    }
    return this.publicRequest(request, true);
  }

  async borrowerDecision(
    borrowerId: string,
    requestId: string,
    decision: 'ACCEPT' | 'REJECT',
    verificationReference: string | null,
    quoteId?: string,
    quoteToken?: string,
  ) {
    const request = await this.getRequest(requestId);
    if (request.borrowerId !== borrowerId)
      throw new NotFoundException('Settlement request not found');
    if (decision === 'REJECT') {
      if (request.status !== 'WAITING_BORROWER')
        throw new ConflictException(
          'This proposal is not awaiting borrower consent',
        );
      await this.assertFreshOwnership(request);
      request.status = 'BORROWER_REJECTED';
      request.borrowerDecision = {
        decision: 'REJECTED',
        actorUserId: borrowerId,
        decidedAt: new Date(),
        securityMethod: 'TRANSACTION_PIN_AND_SMART_OTP',
        verificationReference,
      };
      this.appendEvidence(request, {
        event: 'BORROWER_REJECTED',
        actorUserId: borrowerId,
        at: new Date(),
        termsVersion: AGREEMENT_VERSION,
        verificationReference,
      });
      await request.save();
      await this.releaseLoanClaim(request.loanId, requestId);
      await this.notifyInvestors(
        request,
        'INVESTOR_SETTLEMENT_BORROWER_REJECTED',
        'Người vay đã từ chối',
        'Người vay đã từ chối đề nghị tất toán sớm. Khoản đầu tư vẫn tiếp tục theo lịch hiện tại.',
        `borrower-rejected:${requestId}`,
      );
      return this.publicRequest(request);
    }

    if (
      !['WAITING_BORROWER', 'SETTLING', 'RECONCILIATION_REQUIRED'].includes(
        request.status,
      )
    ) {
      throw new ConflictException(
        'This proposal is not ready for borrower acceptance',
      );
    }
    await this.assertFreshOwnership(request);
    if (
      !quoteId ||
      !quoteToken ||
      quoteId !== (request.quoteSnapshot as any)?.quoteId ||
      !request.quoteToken ||
      this.hash(quoteToken) !== request.quoteHash ||
      quoteToken !== request.quoteToken
    ) {
      throw new ConflictException(
        'Settlement quote changed or expired; reload the proposal before accepting',
      );
    }
    const quotePayment = await this.payments
      .findOne({ payoffQuoteId: quoteId, repaymentMode: 'FULL_PAYOFF' })
      .exec();
    if (quotePayment) request.paymentId = quotePayment.id;
    const borrowerMovement = quotePayment?.financialMovementId
      ? await this.movementsModel
          .findOne({ id: quotePayment.financialMovementId })
          .lean()
          .exec()
      : null;
    const borrowerFundsMovedOrAmbiguous =
      Boolean(quotePayment?.providerSubmissionStartedAt) ||
      quotePayment?.status === 'COMPLETED' ||
      ['PROCESSING', 'COMPLETED', 'COMPENSATION_REQUIRED', 'REFUNDED'].includes(
        borrowerMovement?.status ?? '',
      );
    if (
      request.expiresAt.getTime() <= Date.now() &&
      !borrowerFundsMovedOrAmbiguous
    ) {
      request.status = 'EXPIRED';
      await request.save();
      await this.releaseLoanClaim(request.loanId, request.id);
      throw new ConflictException('This settlement proposal has expired');
    }
    const quoteExpiresAt = new Date(
      String((request.quoteSnapshot as any)?.expiresAt ?? 0),
    ).getTime();
    if (quoteExpiresAt <= Date.now() && !borrowerFundsMovedOrAmbiguous) {
      request.status = 'WAITING_BORROWER';
      request.borrowerDecision = null;
      request.quoteSnapshot = null;
      request.quoteToken = null;
      request.quoteHash = null;
      request.failureCode = 'PAYOFF_QUOTE_STALE';
      request.failureMessageSafe =
        'Reload the borrower proposal to review a fresh settlement quote.';
      await request.save();
      throw new ConflictException(
        'Settlement quote expired. Reload the proposal and review the updated amount.',
      );
    }
    if (
      !request.borrowerDecision ||
      (request.borrowerDecision as any).decision !== 'ACCEPTED'
    ) {
      request.borrowerDecision = {
        decision: 'ACCEPTED',
        actorUserId: borrowerId,
        decidedAt: new Date(),
        quoteId,
        quoteHash: request.quoteHash,
        securityMethod: 'TRANSACTION_PIN_AND_SMART_OTP',
        verificationReference,
      };
      this.appendEvidence(request, {
        event: 'BORROWER_ACCEPTED',
        actorUserId: borrowerId,
        at: new Date(),
        termsVersion: AGREEMENT_VERSION,
        quoteId,
        quoteHash: request.quoteHash,
        verificationReference,
      });
    }
    request.status = 'SETTLING';
    request.failureCode = null;
    request.failureMessageSafe = null;
    await request.save();
    await this.notifyInvestors(
      request,
      'INVESTOR_SETTLEMENT_BORROWER_ACCEPTED',
      'Người vay đã đồng ý',
      'Người vay đã đồng ý với đề nghị. Hệ thống đang tất toán khoản vay.',
      `borrower-accepted:${requestId}`,
    );
    try {
      const result = await this.paymentService.requestFullPayoff(
        borrowerId,
        request.loanId,
        {
          idempotencyKey: `INVESTOR_REQUEST:${requestId}`,
          quoteToken,
          transactionPin: '',
          smartOtp: '',
          settlementRequestId: requestId,
          beforeProviderSubmission: () =>
            this.settleInvestorPlatformFee(requestId),
          verifiedSettlementConsent: true,
        },
      );
      request.paymentId = result.paymentId;
      if (result.success && result.allocationStatus === 'COMPLETED') {
        request.status = 'COMPLETED';
        request.completedAt = new Date();
        await this.notifyInvestors(
          request,
          'INVESTOR_SETTLEMENT_COMPLETED',
          'Đã tất toán khoản vay',
          'Khoản vay đã được tất toán theo đề nghị của nhà đầu tư.',
          `settled:${requestId}`,
        );
        await this.notifications.createOnce(
          `investor-settlement:${requestId}:borrower-settled`,
          borrowerId,
          'Đã hoàn tất tất toán',
          'Khoản vay đã được tất toán thành công.',
          'INVESTOR_SETTLEMENT_COMPLETED',
          {
            settlementRequestId: requestId,
            loanId: request.loanId,
            type: 'INVESTOR_SETTLEMENT_COMPLETED',
            targetRole: 'BORROWER',
          },
        );
      } else {
        request.status = 'RECONCILIATION_REQUIRED';
      }
      await request.save();
      return { ...this.publicRequest(request), settlement: result };
    } catch (error: any) {
      request.paymentId =
        (await this.findPaymentIdByRequest(requestId)) ?? request.paymentId;
      request.status = 'RECONCILIATION_REQUIRED';
      request.failureCode =
        typeof error?.code === 'string'
          ? error.code
          : 'SETTLEMENT_PENDING_RECONCILIATION';
      request.failureMessageSafe =
        'Settlement requires financial reconciliation.';
      await request.save();
      await this.notifyInvestors(
        request,
        'INVESTOR_SETTLEMENT_RECONCILIATION',
        'Cần đối soát tất toán',
        'Đề nghị tất toán đang được đối soát. Không tạo yêu cầu hoặc giao dịch trùng lặp.',
        `reconcile:${requestId}`,
      );
      throw error;
    }
  }

  async staffList(status?: string) {
    const filter: Record<string, unknown> = {};
    if (status) filter.status = status;
    const requests = await this.requests
      .find(filter)
      .sort({ updatedAt: -1 })
      .limit(200)
      .exec();
    const [names, loans] = await Promise.all([
      this.staffParticipantNames(
        requests.flatMap((request) => [
          request.borrowerId,
          request.initiatorInvestorId,
        ]),
      ),
      this.loans
        .find({
          id: { $in: uniqueIds(requests.map((request) => request.loanId)) },
        })
        .select('id referenceCode purpose')
        .lean()
        .exec(),
    ]);
    const loansById = new Map(loans.map((loan) => [loan.id, loan]));
    return requests.map((request) => ({
      ...this.publicRequest(request),
      borrowerName: names.get(request.borrowerId) ?? null,
      initiatorName: names.get(request.initiatorInvestorId) ?? null,
      loanReferenceCode: loansById.get(request.loanId)?.referenceCode ?? null,
      loanPurpose: loansById.get(request.loanId)?.purpose ?? null,
    }));
  }

  private async staffParticipantNames(ids: unknown[]) {
    const distinct = uniqueIds(ids);
    if (!distinct.length) return new Map<string, string>();
    const users = await this.requests.db
      .collection<{ id: string; fullName?: string }>('users')
      .find(
        { id: { $in: distinct } },
        { projection: { _id: 0, id: 1, fullName: 1 } },
      )
      .toArray();
    return new Map(
      users.flatMap((user) =>
        user.fullName ? ([[user.id, user.fullName.trim()]] as const) : [],
      ),
    );
  }

  async staffDetail(requestId: string) {
    const request = await this.getRequest(requestId);
    const quoteId = (request.quoteSnapshot as any)?.quoteId;
    const [payment, platformFeeLedger] = await Promise.all([
      request.paymentId
        ? this.payments.findOne({ id: request.paymentId }).lean().exec()
        : quoteId
          ? this.payments
              .findOne({ loanId: request.loanId, payoffQuoteId: quoteId })
              .lean()
              .exec()
          : Promise.resolve(null),
      this.platformFees.findOne({ loanId: request.loanId }).lean().exec(),
    ]);
    const movementAlternatives: Array<Record<string, unknown>> = [
      { idempotencyKey: { $regex: `^INVESTOR_REQUEST:${requestId}:` } },
    ];
    if (payment?.financialMovementId)
      movementAlternatives.push({ id: payment.financialMovementId });
    const movements = await this.movementsModel
      .find({
        loanId: request.loanId,
        $or: movementAlternatives,
      })
      .sort({ createdAt: 1 })
      .lean()
      .exec();
    const allocations = payment?.settlementAllocations ?? [];
    const [names, loan, positions] = await Promise.all([
      this.staffParticipantNames([
        request.borrowerId,
        request.initiatorInvestorId,
        ...request.ownershipSnapshot.map((position) => position.investorId),
        ...request.voters.map((voter) => voter.investorId),
        ...request.platformFeeAllocations.map((row) => row.investorId),
        ...allocations.map((position) => position.beneficiaryInvestorId),
        ...movements.flatMap((movement) => [
          movement.fromUserId,
          movement.toUserId,
        ]),
      ]),
      this.loans
        .findOne({ id: request.loanId })
        .select('referenceCode purpose')
        .lean()
        .exec(),
      this.investments
        .find({
          loanId: request.loanId,
          id: {
            $in: uniqueIds([
              request.initiatingInvestmentId,
              ...request.ownershipSnapshot.map(
                (position) => position.investmentId,
              ),
              ...allocations.map((position) => position.investmentId),
            ]),
          },
        })
        .select('id referenceCode')
        .lean()
        .exec(),
    ]);
    return {
      ...this.publicRequest(request),
      borrowerName: names.get(request.borrowerId) ?? null,
      initiatorName: names.get(request.initiatorInvestorId) ?? null,
      loanReferenceCode: loan?.referenceCode ?? null,
      loanPurpose: loan?.purpose ?? null,
      participantNames: Object.fromEntries(names),
      investmentReferenceCodes: Object.fromEntries(
        positions.map((position) => [position.id, position.referenceCode]),
      ),
      platformFeeLedger: platformFeeLedger
        ? {
            status: platformFeeLedger.status,
            feeAmount: decimalToSafeNumber(platformFeeLedger.feeAmount),
            idempotencyKey: platformFeeLedger.idempotencyKey,
            platformAccountId: platformFeeLedger.platformAccountId,
            lastFailureCode: platformFeeLedger.lastFailureCode,
          }
        : null,
      payment: payment
        ? {
            id: payment.id,
            referenceCode: payment.referenceCode ?? null,
            status: payment.status,
            amount: decimalToSafeNumber(payment.amount),
            earlySettlementFeeAmount: decimalToSafeNumber(
              payment.earlySettlementFeeAmount,
            ),
            allocationStatus: payment.allocationStatus,
            completedAt: payment.completedAt,
            settlementAllocations: payment.settlementAllocations,
            providerSubmissionStartedAt: payment.providerSubmissionStartedAt,
          }
        : null,
      movements: movements.map((movement) => ({
        id: movement.id,
        type: movement.type,
        status: movement.status,
        amount: decimalToSafeNumber(movement.amount),
        fromUserId: movement.fromUserId,
        toUserId: movement.toUserId,
        idempotencyKey: movement.idempotencyKey,
        fineractTransactionId: movement.fineractTransactionId,
        errorCode: movement.errorCode,
        createdAt: movement.createdAt,
        completedAt: movement.completedAt,
      })),
    };
  }

  async staffReconcile(
    requestId: string,
    actorUserId?: string,
    reason?: string,
  ) {
    const request = await this.requests
      .findOne({ id: requestId })
      .select('+quoteToken')
      .exec();
    if (!request) throw new NotFoundException('Settlement request not found');
    this.appendEvidence(request, {
      event: 'STAFF_RECONCILIATION_REQUESTED',
      actorUserId: actorUserId ?? null,
      at: new Date(),
      reason: reason ?? null,
    });
    await request.save();
    if (request.status === 'STALE_REQUIRES_REVIEW') {
      const quoteId = (request.quoteSnapshot as any)?.quoteId;
      const [payment, movement] = await Promise.all([
        request.paymentId
          ? this.payments
              .findOne({ id: request.paymentId })
              .select('id')
              .lean()
              .exec()
          : quoteId
            ? this.payments
                .findOne({ loanId: request.loanId, payoffQuoteId: quoteId })
                .select('id')
                .lean()
                .exec()
            : Promise.resolve(null),
        this.movementsModel
          .findOne({
            loanId: request.loanId,
            idempotencyKey: { $regex: `^INVESTOR_REQUEST:${requestId}:` },
          })
          .select('id')
          .lean()
          .exec(),
      ]);
      const hasMoneyEvidence = Boolean(payment || movement);
      if (hasMoneyEvidence)
        throw new ConflictException(
          'This stale request has financial evidence and needs manual reconciliation.',
        );
      request.status = 'CANCELLED';
      await request.save();
      await this.releaseLoanClaim(request.loanId, requestId);
      return this.staffDetail(requestId);
    }
    if (
      !['SETTLING', 'RECONCILIATION_REQUIRED', 'FAILED'].includes(
        request.status,
      ) ||
      !request.quoteToken ||
      (request.borrowerDecision as any)?.decision !== 'ACCEPTED'
    ) {
      throw new ConflictException(
        'This request has no accepted settlement to reconcile',
      );
    }
    request.status = 'SETTLING';
    await request.save();
    try {
      const result = await this.paymentService.requestFullPayoff(
        request.borrowerId,
        request.loanId,
        {
          idempotencyKey: `INVESTOR_REQUEST:${requestId}`,
          quoteToken: request.quoteToken,
          transactionPin: '',
          smartOtp: '',
          settlementRequestId: requestId,
          trustedSettlementRecovery: true,
          beforeProviderSubmission: () =>
            this.settleInvestorPlatformFee(requestId),
        },
      );
      request.paymentId = result.paymentId;
      request.status =
        result.success && result.allocationStatus === 'COMPLETED'
          ? 'COMPLETED'
          : 'RECONCILIATION_REQUIRED';
      if (request.status === 'COMPLETED') request.completedAt = new Date();
      request.failureCode =
        request.status === 'COMPLETED'
          ? null
          : 'INVESTOR_RETURN_RECONCILIATION_REQUIRED';
      await request.save();
      return this.staffDetail(requestId);
    } catch (error: any) {
      request.status = 'RECONCILIATION_REQUIRED';
      request.failureCode =
        typeof error?.code === 'string'
          ? error.code
          : 'SETTLEMENT_PENDING_RECONCILIATION';
      request.failureMessageSafe =
        'Settlement requires financial reconciliation.';
      await request.save();
      throw error;
    }
  }

  private async settleInvestorPlatformFee(requestId: string) {
    const request = await this.requests
      .findOne({ id: requestId })
      .select('+quoteToken')
      .exec();
    if (!request) throw new NotFoundException('Settlement request not found');
    if (
      request.settlementInitiator !== 'INVESTOR_REQUEST' ||
      request.status !== 'SETTLING'
    ) {
      throw new ConflictException(
        'Settlement request is not in a payable state',
      );
    }
    await this.assertFreshOwnership(request);
    const signedQuoteFeeAllocations =
      (request.quoteSnapshot as any)?.investorPlatformFeeAllocations ?? [];
    const persistedFeeAllocations = (
      request.platformFeeAllocations as any[]
    ).map((item) => ({ investorId: item.investorId, amount: item.amount }));
    const signedPayment = await this.payments
      .findOne({
        payoffQuoteId: (request.quoteSnapshot as any)?.quoteId,
        loanId: request.loanId,
      })
      .exec();
    const paymentFeeAllocations =
      (signedPayment?.payoffSnapshot as any)?.investorPlatformFeeAllocations ??
      [];
    if (
      (request.quoteSnapshot as any)?.investorPlatformFeeTotal !==
        request.platformFeeTotal ||
      !signedPayment ||
      signedPayment.payoffSnapshot?.settlementInitiator !==
        'INVESTOR_REQUEST' ||
      signedPayment.payoffSnapshot?.settlementRequestId !== requestId ||
      signedPayment.payoffQuoteId !== (request.quoteSnapshot as any)?.quoteId ||
      !request.quoteToken ||
      this.hash(request.quoteToken) !== request.quoteHash ||
      this.hash(signedQuoteFeeAllocations) !==
        this.hash(persistedFeeAllocations) ||
      this.hash(paymentFeeAllocations) !== this.hash(persistedFeeAllocations)
    ) {
      throw new ConflictException(
        'Signed settlement quote fee plan does not match persisted fee movements',
      );
    }
    if (request.platformFeeTotal <= 0) return;

    const loan = await this.loans.findOne({ id: request.loanId }).exec();
    if (!loan) throw new NotFoundException('Loan not found');
    const ledger = await this.platformFees
      .findOne({ loanId: request.loanId })
      .exec();
    if (
      !ledger ||
      decimalToSafeNumber(ledger.feeAmount) !== request.platformFeeTotal ||
      decimalToSafeNumber(loan.acceptedPlatformFee ?? 0) !==
        request.platformFeeTotal
    ) {
      throw new ConflictException(
        'Original platform fee ledger is missing or inconsistent; manual review required',
      );
    }
    const disbursementKey =
      ledger.borrowerMovementIdempotencyKey ??
      `DISBURSEMENT:${request.loanId}:BORROWER`;
    const originalDisbursement = await this.movements
      .get(disbursementKey)
      .catch(() => null);
    const expectedNetDisbursement =
      decimalToSafeNumber(loan.amount) - request.platformFeeTotal;
    if (!originalDisbursement || originalDisbursement.status !== 'COMPLETED') {
      throw new ConflictException(
        'Original borrower disbursement is not verified; manual review required',
      );
    }
    this.assertMovementIntent(originalDisbursement, {
      amount: expectedNetDisbursement,
      type: 'BORROWER_DISBURSEMENT',
      toUserId: request.borrowerId,
    });
    const originalFee = await this.movements
      .get(ledger.idempotencyKey)
      .catch(() => null);
    if (originalFee?.status === 'REFUNDED')
      throw new ConflictException(
        'The original platform fee was reversed; manual review required',
      );
    if (originalFee)
      this.assertMovementIntent(originalFee, {
        amount: request.platformFeeTotal,
        type: 'PLATFORM_FEE_COLLECTION',
        fromSavingsAccountId: this.fineract.getSettlementSavingsAccountId(),
        toSavingsAccountId: ledger.platformAccountId,
      });
    if (!originalFee || originalFee.status !== 'COMPLETED') {
      if (!originalFee && !['PENDING', 'FAILED'].includes(ledger.status)) {
        throw new ConflictException(
          'The original fee movement is missing from a posted or ambiguous ledger; manual review required',
        );
      }
      // The borrower received gross less this fee at origination; complete the
      // existing collection key so the following refund is backed by revenue.
      await this.movements.createPending({
        amount: request.platformFeeTotal,
        currency: loan.currency ?? 'VND',
        fromSavingsAccountId: this.fineract.getSettlementSavingsAccountId(),
        idempotencyKey: ledger.idempotencyKey,
        loanId: request.loanId,
        toSavingsAccountId: ledger.platformAccountId,
        type: 'PLATFORM_FEE_COLLECTION',
      });
      const collected = await this.movements.execute(ledger.idempotencyKey);
      if (!collected.completed)
        throw new ConflictException(
          'Original platform fee collection needs reconciliation',
        );
    }

    for (const allocation of request.platformFeeAllocations as any[]) {
      await this.assertFreshOwnership(request);
      if (allocation.amount === 0) {
        allocation.status = 'COMPLETED';
        allocation.movementId = null;
        await request.save();
        continue;
      }
      const existing = await this.movements
        .get(allocation.idempotencyKey)
        .catch(() => null);
      if (existing?.status === 'REFUNDED')
        throw new ConflictException(
          'An investor replacement fee was reversed; manual review required',
        );
      if (existing)
        this.assertMovementIntent(existing, {
          amount: allocation.amount,
          type: 'INVESTOR_REQUEST_PLATFORM_FEE',
          toSavingsAccountId: ledger.platformAccountId,
          fromUserId: allocation.investorId,
        });
      if (existing?.status === 'COMPLETED') {
        allocation.status = 'COMPLETED';
        allocation.movementId = existing.id;
        await request.save();
        continue;
      }
      if (!existing) {
        const accounts = await this.banking.listAccounts(allocation.investorId);
        const account =
          accounts.accounts.find(
            (item) => item.isDefault && item.status === 'ACTIVE',
          ) ?? accounts.accounts.find((item) => item.status === 'ACTIVE');
        if (!account)
          throw new ConflictException(
            `No active investor savings account for ${allocation.investorId}`,
          );
        await this.movements.createPending({
          amount: allocation.amount,
          currency: loan.currency ?? account.currency ?? 'VND',
          fromSavingsAccountId: account.id,
          fromUserId: allocation.investorId,
          idempotencyKey: allocation.idempotencyKey,
          loanId: request.loanId,
          toSavingsAccountId: ledger.platformAccountId,
          type: 'INVESTOR_REQUEST_PLATFORM_FEE',
        });
      }
      const result = await this.movements.execute(allocation.idempotencyKey);
      if (!result.completed)
        throw new ConflictException(
          'Investor platform fee needs reconciliation',
        );
      allocation.status = 'COMPLETED';
      allocation.movementId = result.movement.id;
      allocation.completedAt = new Date();
      await request.save();
    }
    const replacementTotal = (request.platformFeeAllocations as any[]).reduce(
      (sum, allocation) => sum + Number(allocation.amount),
      0,
    );
    if (
      replacementTotal !== request.platformFeeTotal ||
      (request.platformFeeAllocations as any[]).some(
        (allocation) => allocation.status !== 'COMPLETED',
      )
    ) {
      throw new ConflictException(
        'Investor platform fee allocation is incomplete',
      );
    }

    const refundKey = `INVESTOR_REQUEST:${requestId}:BORROWER_PLATFORM_FEE_REFUND`;
    const refundExisting = await this.movements
      .get(refundKey)
      .catch(() => null);
    if (refundExisting?.status === 'REFUNDED')
      throw new ConflictException(
        'Borrower fee refund was reversed; manual review required',
      );
    if (refundExisting)
      this.assertMovementIntent(refundExisting, {
        amount: request.platformFeeTotal,
        type: 'INVESTOR_REQUEST_PLATFORM_FEE_BORROWER_REFUND',
        fromSavingsAccountId: ledger.platformAccountId,
        toUserId: request.borrowerId,
      });
    if (!refundExisting || refundExisting.status !== 'COMPLETED') {
      if (!refundExisting) {
        const borrowerAccounts = await this.banking.listAccounts(
          request.borrowerId,
        );
        const borrowerAccount =
          borrowerAccounts.accounts.find(
            (item) => item.isDefault && item.status === 'ACTIVE',
          ) ??
          borrowerAccounts.accounts.find((item) => item.status === 'ACTIVE');
        if (!borrowerAccount)
          throw new ConflictException(
            'Borrower savings account is unavailable for platform fee refund',
          );
        await this.movements.createPending({
          amount: request.platformFeeTotal,
          currency: loan.currency ?? borrowerAccount.currency ?? 'VND',
          fromSavingsAccountId: ledger.platformAccountId,
          idempotencyKey: refundKey,
          loanId: request.loanId,
          toSavingsAccountId: borrowerAccount.id,
          toUserId: request.borrowerId,
          type: 'INVESTOR_REQUEST_PLATFORM_FEE_BORROWER_REFUND',
        });
      }
      const refunded = await this.movements.execute(refundKey);
      if (!refunded.completed)
        throw new ConflictException(
          'Borrower platform fee refund needs reconciliation',
        );
    }
    request.borrowerDecision = {
      ...(request.borrowerDecision as any),
      platformFeeRefundStatus: 'COMPLETED',
      platformFeeRefundIdempotencyKey: refundKey,
    };
    await request.save();
  }

  private async currentOwnershipSnapshot(
    loanId: string,
  ): Promise<OwnershipPosition[]> {
    const rows = await this.investments
      .find({
        loanId,
        status: { $in: ['CONFIRMED', 'ACTIVE'] },
      })
      .sort({ investorId: 1, id: 1 })
      .lean()
      .exec();
    return buildCurrentOwnershipSnapshot(rows);
  }

  private feeAllocations(total: number, snapshot: OwnershipPosition[]) {
    return splitPlatformFeeByInvestor(
      total,
      snapshot.map((position) => position.investorId),
    );
  }

  private quoteSnapshot(quote: any, feeTotal: number, allocations: any[]) {
    return {
      settlementInitiator: 'INVESTOR_REQUEST',
      quoteId: quote.quoteId,
      quoteAt: quote.calculatedAt,
      expiresAt: quote.validUntil,
      transactionDate: quote.transactionDate,
      currency: quote.currency,
      principal: quote.outstandingPrincipal,
      normalInterest: quote.normalInterest,
      accruedInterest: quote.accruedInterest,
      overduePrincipalInterest: quote.overduePrincipalInterest ?? 0,
      lateInterestOnUnpaidInterest: quote.lateInterestOnUnpaidInterest ?? 0,
      overdueObligations: quote.overdueInterest + quote.lateFees,
      otherLegitimateCharges: quote.otherFees,
      earlySettlementFee: 0,
      borrowerPlatformFee: 0,
      investorPlatformFeeTotal: feeTotal,
      investorPlatformFeeAllocations: allocations.map((allocation) => ({
        investorId: allocation.investorId,
        amount: Number(allocation.amount),
      })),
      totalBorrowerPayable: quote.totalPayoffAmount,
      providerPayoffAmount: quote.providerPayoffAmount,
    };
  }

  private async assertFreshOwnership(request: InvestorSettlementRequest) {
    const fresh = await this.currentOwnershipSnapshot(request.loanId);
    if (!ownershipSnapshotMatches(fresh, request.ownershipSnapshot as any)) {
      const state =
        request.status === 'SETTLING' || request.paymentId
          ? 'RECONCILIATION_REQUIRED'
          : 'STALE_REQUIRES_REVIEW';
      await this.requests
        .updateOne(
          {
            id: request.id,
            status: {
              $nin: [
                'COMPLETED',
                'CANCELLED',
                'EXPIRED',
                'BORROWER_REJECTED',
                'REJECTED_BY_INVESTORS',
              ],
            },
          },
          {
            $set: {
              status: state,
              failureCode: 'OWNERSHIP_SNAPSHOT_CHANGED',
              failureMessageSafe:
                'Current investor ownership changed after proposal creation.',
            },
          },
        )
        .exec();
      throw new ConflictException(
        'Investor ownership changed after this proposal. It requires review.',
      );
    }
  }

  private async finishWithoutPayment(
    request: InvestorSettlementRequest,
    state: 'EXPIRED',
  ) {
    await this.requests
      .updateOne(
        {
          id: request.id,
          status: { $in: ['INVESTOR_VOTING', 'WAITING_BORROWER'] },
        },
        { $set: { status: state } },
      )
      .exec();
    request.status = state;
    await this.releaseLoanClaim(request.loanId, request.id);
  }

  private async releaseLoanClaim(loanId: string, requestId: string) {
    await this.loans
      .updateOne(
        { id: loanId, investorSettlementRequestId: requestId },
        {
          $set: {
            investorSettlementRequestId: null,
            investorSettlementRequestAt: null,
          },
        },
      )
      .exec();
  }

  private async notifyEligibleVoters(
    request: InvestorSettlementRequest,
    initiatorInvestorId: string,
  ) {
    for (const voter of request.voters as any[]) {
      if (voter.investorId === initiatorInvestorId) continue;
      await this.notifications.createOnce(
        `investor-settlement:${request.id}:vote-request:${voter.investorId}`,
        voter.investorId,
        'Đề nghị tất toán sớm cần biểu quyết',
        'Nhà đầu tư đề nghị người vay tất toán khoản vay sớm. Hãy xem thông tin và biểu quyết.',
        'INVESTOR_SETTLEMENT_VOTE_REQUEST',
        {
          settlementRequestId: request.id,
          loanId: request.loanId,
          expiresAt: request.expiresAt.toISOString(),
          type: 'INVESTOR_SETTLEMENT_VOTE_REQUEST',
          targetRole: 'INVESTOR',
        },
      );
    }
  }

  private async notifyBorrower(request: InvestorSettlementRequest) {
    await this.notifications.createOnce(
      `investor-settlement:${request.id}:borrower-proposal`,
      request.borrowerId,
      'Nhà đầu tư đề nghị tất toán khoản vay sớm',
      'Nhà đầu tư đề nghị tất toán khoản vay sớm. Bạn có quyền đồng ý hoặc từ chối.',
      'INVESTOR_SETTLEMENT_BORROWER_PROPOSAL',
      {
        settlementRequestId: request.id,
        loanId: request.loanId,
        expiresAt: request.expiresAt.toISOString(),
        type: 'INVESTOR_SETTLEMENT_BORROWER_PROPOSAL',
        targetRole: 'BORROWER',
      },
    );
  }

  private async notifyInvestors(
    request: InvestorSettlementRequest,
    type: string,
    title: string,
    body: string,
    keySuffix: string,
  ) {
    const investorIds = [
      ...new Set((request.voters as any[]).map((voter) => voter.investorId)),
    ];
    for (const investorId of investorIds) {
      await this.notifications.createOnce(
        `investor-settlement:${request.id}:${keySuffix}:${investorId}`,
        investorId,
        title,
        body,
        type,
        {
          settlementRequestId: request.id,
          loanId: request.loanId,
          type,
          targetRole: 'INVESTOR',
        },
      );
    }
  }

  private appendEvidence(
    request: InvestorSettlementRequest,
    evidence: Record<string, unknown>,
  ) {
    const entries = Array.isArray(request.agreementEvidence)
      ? request.agreementEvidence
      : request.agreementEvidence
        ? [request.agreementEvidence]
        : [];
    request.agreementEvidence = [...entries, evidence] as any;
  }

  private async getRequest(requestId: string) {
    const request = await this.requests
      .findOne({ id: requestId })
      .select('+quoteToken')
      .exec();
    if (!request) throw new NotFoundException('Settlement request not found');
    return request;
  }

  private publicRequest(
    request: InvestorSettlementRequest,
    includeBorrowerQuote = false,
  ) {
    const value: any =
      typeof (request as any).toJSON === 'function'
        ? (request as any).toJSON()
        : request;
    delete value.quoteToken;
    const summary = votingSummary(
      request.ownershipSnapshot as any,
      request.voters as any,
    );
    const result = {
      ...value,
      settlementInitiator: 'INVESTOR_REQUEST',
      votingSummary: summary,
      voters: request.voters.map((voter: any) => ({
        ...voter,
        ...summary.investors.find(
          (owner) => owner.investorId === voter.investorId,
        ),
      })),
    };
    if (
      includeBorrowerQuote &&
      ['WAITING_BORROWER', 'SETTLING', 'RECONCILIATION_REQUIRED'].includes(
        request.status,
      ) &&
      request.quoteToken
    ) {
      result.quoteToken = request.quoteToken;
    }
    return result;
  }

  private hash(value: unknown) {
    return createHash('sha256')
      .update(typeof value === 'string' ? value : JSON.stringify(value))
      .digest('hex');
  }

  private assertCreateWindow(loan: Loan, now = new Date()) {
    const window = investorSettlementCreateWindow(loan, now);
    if (!window.canCreateRequest)
      throw new ConflictException({
        message: window.ineligibleReason,
        reasonCode: window.reasonCode,
      });
    return window;
  }

  private assertMovementIntent(
    movement: FinancialMovement,
    expected: {
      amount: number;
      type: string;
      fromSavingsAccountId?: string;
      toSavingsAccountId?: string;
      fromUserId?: string;
      toUserId?: string;
    },
  ) {
    if (
      decimalToSafeNumber(movement.amount) !== expected.amount ||
      movement.type !== expected.type ||
      (expected.fromSavingsAccountId !== undefined &&
        movement.fromSavingsAccountId !== expected.fromSavingsAccountId) ||
      (expected.toSavingsAccountId !== undefined &&
        movement.toSavingsAccountId !== expected.toSavingsAccountId) ||
      (expected.fromUserId !== undefined &&
        movement.fromUserId !== expected.fromUserId) ||
      (expected.toUserId !== undefined &&
        movement.toUserId !== expected.toUserId)
    ) {
      throw new ConflictException(
        'A saved idempotency key is linked to different financial intent; manual review required',
      );
    }
  }

  private async findPaymentIdByRequest(
    requestId: string,
  ): Promise<string | null> {
    const request = await this.requests
      .findOne({ id: requestId })
      .select('quoteSnapshot')
      .lean()
      .exec();
    const quoteId = (request?.quoteSnapshot as any)?.quoteId;
    if (!quoteId) return null;
    const payment = await this.payments
      .findOne({ payoffQuoteId: quoteId, repaymentMode: 'FULL_PAYOFF' })
      .select('id')
      .lean()
      .exec();
    return payment?.id ?? null;
  }
}
