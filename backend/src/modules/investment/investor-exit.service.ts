import { Injectable, Optional } from '@nestjs/common';
import { createHash } from 'crypto';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import {
  decimalToScaledInteger,
  decimalToSafeNumber,
  toDecimal128,
} from '@common/utils/decimal.util';
import { generateCanonicalId } from '@common/utils/id-generator';
import { BankingService } from '@modules/banking/banking.service';
import { FinancialMovementService } from '@modules/financial-movement/financial-movement.service';
import { FinancialMovement } from '@modules/financial-movement/schemas/financial-movement.schema';
import { FineractService } from '@modules/fineract/fineract.service';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { Payment } from '@modules/payment/schemas/payment.schema';
import { User } from '@modules/users/schemas/user.schema';
import { AutoInvestConfig } from '@modules/auto-invest/schemas/auto-invest-config.schema';
import { Investment } from './schemas/investment.schema';
import { InvestorExitRequest } from './schemas/investor-exit-request.schema';
import type { InvestorExitStatus } from './schemas/investor-exit-request.schema';
import { InvestmentTransfer } from './schemas/investment-transfer.schema';
import { buildInvestmentTransferAgreement } from './investment-transfer-agreement';
import {
  centsToMoney,
  decimalFromCents,
  outstandingOwnershipCents,
} from './investment-ownership';
import {
  isEligibleTransferBuyer,
  isExitQuoteCurrent,
  investmentExitEligibilityError,
  ownershipReconciles,
  requestedAmountIsFullExit,
  transferIdempotencyKeys,
} from './investment-exit.policy';

const LOCK_PREFIX = 'INVESTMENT_TRANSFER:';
const LIST_LOCK_PREFIX = 'INVESTOR_EXIT_LIST:';
const LOCK_STALE_MS = 2 * 60_000;
const LISTING_TTL_MS = 24 * 60 * 60_000;
const ACTIVE_OWNERSHIP_STATUSES = ['CONFIRMED', 'ACTIVE'] as const;
const REQUEST_IN_PROGRESS = [
  'MATCHED',
  'PAYMENT_PENDING',
  'TRANSFER_PENDING',
] as const;

export type InvestmentExitAcceptance = {
  acceptedAt: Date;
  termsVersion: 'INVESTOR_TRANSFER_MVP_V1';
  termsHash: string;
  securityMethod: 'TRANSACTION_PIN_AND_SMART_OTP';
  verificationReference: string | null;
  accruedInterestWaiverAccepted?: boolean;
};

@Injectable()
export class InvestorExitService {
  constructor(
    @InjectModel(Investment.name)
    private readonly investments: Model<Investment>,
    @InjectModel(InvestorExitRequest.name)
    private readonly exits: Model<InvestorExitRequest>,
    @InjectModel(InvestmentTransfer.name)
    private readonly transfers: Model<InvestmentTransfer>,
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(Payment.name) private readonly payments: Model<Payment>,
    @InjectModel(FinancialMovement.name)
    private readonly movements: Model<FinancialMovement>,
    private readonly banking: BankingService,
    private readonly fineract: FineractService,
    private readonly financialMovements: FinancialMovementService,
    @Optional()
    @InjectModel(AutoInvestConfig.name)
    private readonly autoInvestConfigs?: Model<AutoInvestConfig>,
  ) {}

  async preview(investorId: string, investmentId: string) {
    const investment = await this.ownedInvestment(investorId, investmentId);
    const loan = await this.loan(investment.loanId);
    await this.assertExitEligibility(investment, loan);
    const outstanding = outstandingOwnershipCents(investment);
    if (outstanding <= 0n)
      throw new AppException(ErrorCode.INVESTMENT_EXIT_NOT_ELIGIBLE);
    await this.assertOwnershipReconciles(loan);
    return {
      annualInterestRate: loan.annualInterestRate?.toString?.() ?? null,
      accruedInterestHandling: 'WAIVED_TO_BUYER' as const,
      currency: loan.currency ?? 'VND',
      eligiblePrincipal: centsToMoney(outstanding),
      fee: 0,
      interestReceived: decimalToSafeNumber(investment.interestReceived),
      investmentId,
      loanId: loan.id,
      loanReferenceCode: loan.referenceCode,
      maturityDate: this.maturityDate(
        loan.actualDisbursementDate ?? loan.expectedDisbursementDate,
        loan.termMonths,
      ),
      remainingDays: this.remainingDays(
        this.maturityDate(
          loan.actualDisbursementDate ?? loan.expectedDisbursementDate,
          loan.termMonths,
        ),
      ),
      status: 'ELIGIBLE',
      termMonths: loan.termMonths,
      transferPrice: centsToMoney(outstanding),
    };
  }

  async createRequest(
    investorId: string,
    investmentId: string,
    acceptance: InvestmentExitAcceptance,
    requestedPrincipal?: string,
  ) {
    const investment = await this.ownedInvestment(investorId, investmentId);
    const loan = await this.loan(investment.loanId);
    const lockKey = `${LIST_LOCK_PREFIX}${investmentId}:${generateCanonicalId('lock')}`;
    return this.withLoanLock(loan, lockKey, async () => {
      const current = await this.ownedInvestment(investorId, investmentId);
      const currentLoan = await this.loan(current.loanId);
      await this.assertExitEligibility(current, currentLoan, lockKey);
      const outstanding = outstandingOwnershipCents(current);
      if (outstanding <= 0n)
        throw new AppException(ErrorCode.INVESTMENT_EXIT_NOT_ELIGIBLE);
      if (
        !requestedAmountIsFullExit(
          requestedPrincipal === undefined
            ? undefined
            : this.moneyCents(requestedPrincipal),
          outstanding,
        )
      ) {
        throw new AppException(ErrorCode.PARTIAL_INVESTMENT_EXIT_NOT_SUPPORTED);
      }
      await this.assertOwnershipReconciles(currentLoan);
      if (acceptance.accruedInterestWaiverAccepted !== true) {
        throw new AppException(ErrorCode.INVESTMENT_EXIT_NOT_ELIGIBLE, {
          message: 'Explicit accrued interest waiver is required',
        });
      }
      if (current.openExitRequestId) {
        const existing = await this.exits
          .findOne({ id: current.openExitRequestId })
          .exec();
        if (
          existing &&
          ['REQUESTED', 'LISTED', ...REQUEST_IN_PROGRESS].includes(
            existing.status,
          )
        ) {
          throw new AppException(ErrorCode.ACTIVE_EXIT_REQUEST_EXISTS);
        }
        await this.investments
          .updateOne(
            {
              id: current.id,
              investorId,
              openExitRequestId: current.openExitRequestId,
            },
            { $set: { openExitRequestId: null } },
          )
          .exec();
      }

      const id = generateCanonicalId('exit');
      const reserved = await this.investments
        .findOneAndUpdate(
          {
            id: current.id,
            investorId,
            status: { $in: [...ACTIVE_OWNERSHIP_STATUSES] },
            $or: [
              { openExitRequestId: null },
              { openExitRequestId: { $exists: false } },
            ],
          },
          { $set: { openExitRequestId: id } },
          { returnDocument: 'after' },
        )
        .exec();
      if (!reserved)
        throw new AppException(ErrorCode.ACTIVE_EXIT_REQUEST_EXISTS);

      const now = new Date();
      try {
        const request = new this.exits({
          buyerInvestorId: null,
          currency: currentLoan.currency ?? 'VND',
          eligiblePrincipal: decimalFromCents(outstanding),
          expiresAt: new Date(now.getTime() + LISTING_TTL_MS),
          id,
          investmentId: current.id,
          investmentVersion: current.updatedAt?.getTime?.() ?? 0,
          loanId: currentLoan.id,
          loanVersion: currentLoan.updatedAt?.getTime?.() ?? 0,
          listedAt: now,
          repaymentVersion: currentLoan.updatedAt?.getTime?.() ?? null,
          requestedAt: now,
          requestedPrincipal: decimalFromCents(outstanding),
          sellerAcceptance: {
            ...acceptance,
            accruedInterestHandling: 'WAIVED_TO_BUYER',
            eligiblePrincipal: centsToMoney(outstanding),
            investmentId: current.id,
            sellerInvestorId: investorId,
            termsHash: this.acceptanceHash(
              acceptance.termsHash,
              investorId,
              current.id,
              centsToMoney(outstanding),
            ),
            transferPrice: centsToMoney(outstanding),
          },
          sellerInvestorId: investorId,
          status: 'LISTED',
          transferPrice: decimalFromCents(outstanding),
        });
        await request.save();
        return this.presentRequest(request);
      } catch (error) {
        await this.investments
          .updateOne(
            { id: current.id, openExitRequestId: id },
            { $set: { openExitRequestId: null } },
          )
          .exec();
        throw error;
      }
    });
  }

  async cancelRequest(investorId: string, exitRequestId: string) {
    const request = await this.exits
      .findOne({ id: exitRequestId, sellerInvestorId: investorId })
      .exec();
    if (!request) throw new AppException(ErrorCode.INVESTMENT_EXIT_NOT_FOUND);
    if (request.status === 'CANCELLED') {
      await this.investments
        .updateOne(
          {
            id: request.investmentId,
            investorId,
            openExitRequestId: request.id,
          },
          { $set: { openExitRequestId: null } },
        )
        .exec();
      return this.presentRequest(request);
    }
    if (!['REQUESTED', 'LISTED'].includes(request.status)) {
      throw new AppException(ErrorCode.EXIT_REQUEST_NOT_CANCELLABLE);
    }
    const cancelled = await this.exits
      .findOneAndUpdate(
        {
          id: exitRequestId,
          sellerInvestorId: investorId,
          status: { $in: ['REQUESTED', 'LISTED'] },
        },
        { $set: { cancelledAt: new Date(), status: 'CANCELLED' } },
        { returnDocument: 'after' },
      )
      .exec();
    if (!cancelled)
      throw new AppException(ErrorCode.EXIT_REQUEST_NOT_CANCELLABLE);
    await this.investments
      .updateOne(
        { id: request.investmentId, investorId, openExitRequestId: request.id },
        { $set: { openExitRequestId: null } },
      )
      .exec();
    return this.presentRequest(cancelled);
  }

  async listings(investorId: string) {
    await this.expireListings();
    const items = await this.exits
      .find({
        status: 'LISTED',
        expiresAt: { $gt: new Date() },
        sellerInvestorId: { $ne: investorId },
      })
      .sort({ listedAt: -1, id: 1 })
      .limit(100)
      .lean()
      .exec();
    const loans = await this.loans
      .find({ id: { $in: items.map((item) => item.loanId) } })
      .select(
        'id referenceCode status overdueType repaymentStatus overdueDays defaultedAt annualInterestRate termMonths actualDisbursementDate expectedDisbursementDate currency -_id',
      )
      .lean()
      .exec();
    const loanMap = new Map(loans.map((loan) => [loan.id, loan]));
    return items.flatMap((item) => {
      const loan = loanMap.get(item.loanId);
      if (
        !loan ||
        loan.status !== 'ACTIVE' ||
        loan.overdueType ||
        loan.overdueDays > 0 ||
        loan.defaultedAt ||
        loan.repaymentStatus === 'OVERDUE' ||
        loan.repaymentStatus === 'DEFAULTED'
      )
        return [];
      const maturityDate = this.maturityDate(
        loan.actualDisbursementDate ?? loan.expectedDisbursementDate,
        loan.termMonths,
      );
      return [
        {
          exitRequestId: item.id,
          loan: {
            id: loan.id,
            referenceCode: loan.referenceCode,
            annualInterestRate: loan.annualInterestRate?.toString?.() ?? null,
            termMonths: loan.termMonths,
            maturityDate,
            performanceStatus: 'PERFORMING',
            status: 'ACTIVE',
          },
          outstandingPrincipal: decimalToSafeNumber(item.eligiblePrincipal),
          transferPrice: decimalToSafeNumber(item.transferPrice),
          currency: item.currency,
          listedAt: item.listedAt,
          expiresAt: item.expiresAt,
        },
      ];
    });
  }

  async accept(
    buyerId: string,
    exitRequestId: string,
    buyerAcceptance: InvestmentExitAcceptance,
  ) {
    let request = await this.exits.findOne({ id: exitRequestId }).exec();
    if (!request) throw new AppException(ErrorCode.INVESTMENT_EXIT_NOT_FOUND);
    if (
      request.expiresAt &&
      request.expiresAt <= new Date() &&
      request.status === 'LISTED'
    ) {
      await this.expireOne(request);
      throw new AppException(ErrorCode.INVESTMENT_EXIT_NOT_FOUND);
    }
    if (request.sellerInvestorId === buyerId)
      throw new AppException(ErrorCode.INVESTMENT_TRANSFER_NOT_ELIGIBLE);

    if (request.status === 'LISTED') {
      await this.assertBuyerEligible(buyerId, request);
      const loanSnapshot = await this.loan(request.loanId);
      request = await this.exits
        .findOneAndUpdate(
          {
            id: exitRequestId,
            status: 'LISTED',
            expiresAt: { $gt: new Date() },
          },
          {
            $set: {
              buyerAcceptance: {
                ...buyerAcceptance,
                buyerInvestorId: buyerId,
                loanSnapshot: {
                  annualInterestRate:
                    loanSnapshot.annualInterestRate?.toString?.() ?? null,
                  loanId: request.loanId,
                  performanceStatus: 'PERFORMING',
                  status: 'ACTIVE',
                  termMonths: loanSnapshot.termMonths,
                },
                principalTransferred: decimalToSafeNumber(
                  request.eligiblePrincipal,
                ),
                termsHash: this.acceptanceHash(
                  buyerAcceptance.termsHash,
                  buyerId,
                  request.id,
                  decimalToSafeNumber(request.eligiblePrincipal),
                  decimalToSafeNumber(request.transferPrice),
                ),
                transferPrice: decimalToSafeNumber(request.transferPrice),
              },
              buyerInvestorId: buyerId,
              matchedAt: new Date(),
              status: 'MATCHED',
            },
          },
          { returnDocument: 'after' },
        )
        .exec();
      if (!request)
        throw new AppException(ErrorCode.EXIT_REQUEST_ALREADY_MATCHED);
    } else if (
      !REQUEST_IN_PROGRESS.includes(
        request.status as (typeof REQUEST_IN_PROGRESS)[number],
      ) ||
      request.buyerInvestorId !== buyerId
    ) {
      if (
        request.status === 'COMPLETED' &&
        request.buyerInvestorId === buyerId
      ) {
        await this.loans
          .updateOne(
            {
              id: request.loanId,
              repaymentOperationKey: `${LOCK_PREFIX}${request.id}:${buyerId}`,
            },
            { $unset: { repaymentOperationKey: 1, repaymentOperationAt: 1 } },
          )
          .exec();
        return this.getTransfer(exitRequestId, buyerId);
      }
      throw new AppException(ErrorCode.EXIT_REQUEST_ALREADY_MATCHED);
    }

    const loan = await this.loan(request.loanId);
    const durableTransfer = await this.transfers
      .findOne({ exitRequestId: request.id })
      .exec();
    const lockKey = `${LOCK_PREFIX}${request.id}:${buyerId}`;
    try {
      return await this.withLoanLock(
        loan,
        lockKey,
        async (retain) => {
          if (durableTransfer) retain();
          const currentRequest = await this.exits
            .findOne({ id: request.id })
            .exec();
          if (!currentRequest || currentRequest.buyerInvestorId !== buyerId)
            throw new AppException(ErrorCode.INVESTMENT_EXIT_CONFLICT);
          const investment = await this.investments
            .findOne({
              id: currentRequest.investmentId,
              investorId: currentRequest.sellerInvestorId,
            })
            .exec();
          if (!investment)
            throw new AppException(ErrorCode.INVESTMENT_NOT_FOUND);
          const freshLoan = await this.loan(currentRequest.loanId);
          const priorTransfer = await this.transfers
            .findOne({ exitRequestId: currentRequest.id })
            .exec();
          if (!priorTransfer) {
            try {
              if (
                currentRequest.sellerAcceptance
                  ?.accruedInterestWaiverAccepted !== true
              ) {
                throw new AppException(ErrorCode.INVESTMENT_EXIT_NOT_ELIGIBLE, {
                  message: 'Relist with explicit accrued interest consent',
                });
              }
              await this.assertExitEligibility(investment, freshLoan, lockKey);
              await this.assertOwnershipReconciles(freshLoan);
            } catch (error) {
              if (
                error instanceof AppException &&
                error.code ===
                  ErrorCode.INVESTMENT_OWNERSHIP_RECONCILIATION_FAILED
              ) {
                await this.exits
                  .updateOne(
                    { id: currentRequest.id, status: 'MATCHED' },
                    { $set: { failureCode: error.code, status: 'FAILED' } },
                  )
                  .exec();
                await this.investments
                  .updateOne(
                    { id: investment.id, openExitRequestId: currentRequest.id },
                    { $set: { openExitRequestId: null } },
                  )
                  .exec();
              } else if (
                error instanceof AppException &&
                error.code === ErrorCode.REPAYMENT_IN_PROGRESS
              ) {
                await this.exits
                  .updateOne(
                    {
                      id: currentRequest.id,
                      buyerInvestorId: buyerId,
                      status: 'MATCHED',
                      paymentStartedAt: null,
                    },
                    {
                      $set: {
                        buyerAcceptance: null,
                        buyerInvestorId: null,
                        matchedAt: null,
                        status: 'LISTED',
                      },
                    },
                  )
                  .exec();
              } else {
                await this.failMatchedRequest(
                  currentRequest,
                  investment,
                  freshLoan,
                  error instanceof AppException
                    ? error.code
                    : ErrorCode.EXIT_QUOTE_STALE,
                );
              }
              throw error;
            }
            const liveOutstanding = outstandingOwnershipCents(investment);
            const quoted = decimalToScaledInteger(
              currentRequest.eligiblePrincipal,
              2,
            );
            if (!isExitQuoteCurrent(quoted, liveOutstanding)) {
              await this.failMatchedRequest(
                currentRequest,
                investment,
                freshLoan,
              );
              throw new AppException(ErrorCode.EXIT_QUOTE_STALE);
            }
          }
          if (priorTransfer)
            this.assertTransferRecoveryEligibility(
              currentRequest,
              priorTransfer,
              investment,
              buyerId,
            );
          else if (freshLoan.status !== 'ACTIVE')
            throw new AppException(ErrorCode.INVESTMENT_EXIT_NOT_ELIGIBLE);
          if (priorTransfer && freshLoan.status !== 'ACTIVE') {
            const paymentEvidence = await this.movements
              .findOne({
                idempotencyKey: transferIdempotencyKeys(
                  currentRequest.id,
                  buyerId,
                ).payment,
              })
              .exec();
            const providerDebit =
              paymentEvidence && paymentEvidence.status !== 'COMPLETED'
                ? await this.fineract.findSavingsTransfer({
                    amount: decimalToSafeNumber(priorTransfer.transferPrice),
                    externalReference:
                      paymentEvidence.providerExternalReference ??
                      paymentEvidence.idempotencyKey,
                    fromSavingsAccountId: priorTransfer.buyerSavingsAccountId,
                    toSavingsAccountId:
                      this.fineract.getSettlementSavingsAccountId(),
                  })
                : null;
            if (paymentEvidence?.status !== 'COMPLETED' && !providerDebit) {
              throw new AppException(ErrorCode.INVESTMENT_EXIT_NOT_ELIGIBLE);
            }
          }
          if (!priorTransfer)
            await this.assertBuyerEligible(buyerId, currentRequest);

          const defaultBuyerAccount = priorTransfer
            ? null
            : await this.banking.getDefaultBankAccount(buyerId);
          if (
            !priorTransfer &&
            (!defaultBuyerAccount || defaultBuyerAccount.status !== 'ACTIVE')
          )
            throw new AppException(ErrorCode.SAVINGS_ACCOUNT_NOT_ACTIVE);
          const sellerAccounts = priorTransfer
            ? null
            : await this.banking.listAccounts(currentRequest.sellerInvestorId);
          const sellerAccount = priorTransfer
            ? { id: priorTransfer.sellerSavingsAccountId }
            : sellerAccounts!.accounts.find(
                (account) =>
                  account.id === investment.sourceSavingsAccountId &&
                  account.status === 'ACTIVE',
              );
          if (!sellerAccount)
            throw new AppException(ErrorCode.SAVINGS_ACCOUNT_NOT_ACTIVE);
          const settlementAccountId =
            this.fineract.getSettlementSavingsAccountId();
          const buyerAccountId =
            priorTransfer?.buyerSavingsAccountId ?? defaultBuyerAccount!.id;
          const buyerCore = priorTransfer
            ? null
            : await this.fineract.getSavingsAccount(buyerAccountId);
          if (
            !priorTransfer &&
            (!buyerCore ||
              (buyerCore.active !== true &&
                buyerCore.status?.toUpperCase() !== 'ACTIVE'))
          ) {
            throw new AppException(ErrorCode.SAVINGS_ACCOUNT_NOT_ACTIVE);
          }
          if (
            !priorTransfer &&
            (buyerCore!.availableBalance ?? 0) <
              decimalToSafeNumber(currentRequest.transferPrice)
          ) {
            throw new AppException(ErrorCode.INSUFFICIENT_BALANCE);
          }

          retain();
          const transfer =
            priorTransfer ??
            (await this.createTransferSnapshot(
              currentRequest,
              investment,
              buyerId,
              (currentRequest.buyerAcceptance ??
                buyerAcceptance) as InvestmentExitAcceptance,
              buyerAccountId,
              sellerAccount.id,
            ));
          await this.exits
            .updateOne(
              {
                id: currentRequest.id,
                buyerInvestorId: buyerId,
                status: { $in: [...REQUEST_IN_PROGRESS] },
              },
              {
                $set: {
                  paymentStartedAt:
                    currentRequest.paymentStartedAt ?? new Date(),
                  status: 'PAYMENT_PENDING',
                  transferId: transfer.id,
                },
              },
            )
            .exec();

          const idempotency = transferIdempotencyKeys(
            currentRequest.id,
            buyerId,
          );
          const paymentKey = idempotency.payment;
          const payment = await this.financialMovements.createPending({
            amount: decimalToSafeNumber(transfer.transferPrice),
            currency: transfer.currency,
            fromSavingsAccountId: transfer.buyerSavingsAccountId,
            fromUserId: buyerId,
            idempotencyKey: paymentKey,
            investmentId: investment.id,
            loanId: currentRequest.loanId,
            providerExternalReference: paymentKey,
            toSavingsAccountId: settlementAccountId,
            toUserId: null,
            type: 'INVESTMENT_TRANSFER_PAYMENT',
          });
          await this.transfers
            .updateOne(
              { id: transfer.id },
              { $set: { paymentMovementId: payment.id } },
            )
            .exec();
          const buyerPaymentResult =
            await this.financialMovements.execute(paymentKey);
          if (!buyerPaymentResult.completed) {
            await this.transfers
              .updateOne(
                { id: transfer.id },
                { $set: { status: 'PAYMENT_PENDING' } },
              )
              .exec();
            await this.exits
              .updateOne(
                { id: currentRequest.id },
                { $set: { status: 'PAYMENT_PENDING' } },
              )
              .exec();
            throw new AppException(
              ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
            );
          }

          const payoutKey = idempotency.payout;
          const payout = await this.financialMovements.createPending({
            amount: decimalToSafeNumber(transfer.transferPrice),
            currency: transfer.currency,
            fromSavingsAccountId: settlementAccountId,
            fromUserId: null,
            idempotencyKey: payoutKey,
            investmentId: investment.id,
            loanId: currentRequest.loanId,
            providerExternalReference: payoutKey,
            toSavingsAccountId: sellerAccount.id,
            toUserId: currentRequest.sellerInvestorId,
            type: 'INVESTMENT_TRANSFER_PAYOUT',
          });
          await this.transfers
            .updateOne(
              { id: transfer.id },
              {
                $set: {
                  payoutMovementId: payout.id,
                  status: 'TRANSFER_PENDING',
                },
              },
            )
            .exec();
          await this.exits
            .updateOne(
              { id: currentRequest.id },
              { $set: { status: 'TRANSFER_PENDING' } },
            )
            .exec();
          const sellerPayoutResult =
            await this.financialMovements.execute(payoutKey);
          if (!sellerPayoutResult.completed) {
            throw new AppException(
              ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
            );
          }

          // Persist the effective time once, immediately before applying ownership.
          await this.transfers
            .updateOne(
              { id: transfer.id, effectiveAt: null },
              { $set: { effectiveAt: new Date() } },
            )
            .exec();
          const effectiveTransfer = await this.transfers
            .findOne({ id: transfer.id })
            .exec();
          if (!effectiveTransfer?.effectiveAt)
            throw new AppException(ErrorCode.INVESTMENT_EXIT_CONFLICT);
          const buyerPosition = await this.applyOwnershipTransfer(
            currentRequest,
            effectiveTransfer,
            investment,
            buyerId,
            transfer.buyerSavingsAccountId,
          );
          await this.adjustSellerAutoInvestExposure(
            effectiveTransfer,
            investment,
          );
          const paymentMovement = await this.movements
            .findOne({ idempotencyKey: paymentKey })
            .exec();
          const payoutMovement = await this.movements
            .findOne({ idempotencyKey: payoutKey })
            .exec();
          const effectiveAt = effectiveTransfer.effectiveAt;
          await this.transfers
            .updateOne(
              { id: transfer.id },
              {
                $set: {
                  buyerInvestmentId: buyerPosition.id,
                  completedAt: effectiveAt,
                  effectiveAt,
                  failureCode: null,
                  providerReference: `${paymentMovement?.fineractTransactionId ?? paymentMovement?.providerReference ?? ''}|${payoutMovement?.fineractTransactionId ?? payoutMovement?.providerReference ?? ''}`,
                  status: 'COMPLETED',
                },
              },
            )
            .exec();
          const loanForAgreement = await this.loan(currentRequest.loanId);
          const agreement = buildInvestmentTransferAgreement({
            buyerAcceptance: transfer.buyerAcceptance,
            effectiveAt,
            fromInvestorId: transfer.fromInvestorId,
            investmentId: transfer.investmentId,
            exitRequestId: transfer.exitRequestId,
            loanId: transfer.loanId,
            loanReferenceCode: loanForAgreement.referenceCode,
            principalTransferred: decimalToSafeNumber(
              transfer.principalTransferred,
            ),
            sellerAcceptance: transfer.sellerAcceptance,
            toInvestorId: transfer.toInvestorId,
            transferId: transfer.id,
            transferPrice: decimalToSafeNumber(transfer.transferPrice),
            currency: transfer.currency,
            paymentMovementId: paymentMovement?.id ?? null,
            payoutMovementId: payoutMovement?.id ?? null,
            accruedInterestHandling:
              transfer.accruedInterestHandling ?? 'WAIVED_TO_BUYER',
            sellerWaiverAccepted:
              transfer.sellerAcceptance?.accruedInterestWaiverAccepted === true,
          });
          await this.transfers
            .updateOne(
              { id: transfer.id, agreementSnapshot: null },
              { $set: { agreementSnapshot: agreement } },
            )
            .exec();
          const completed = await this.exits
            .findOneAndUpdate(
              { id: currentRequest.id, buyerInvestorId: buyerId },
              {
                $set: {
                  completedAt: effectiveAt,
                  status: 'COMPLETED',
                  transferId: transfer.id,
                  failureCode: null,
                  failureReason: null,
                },
              },
              { returnDocument: 'after' },
            )
            .exec();
          await this.loans
            .updateOne(
              { id: freshLoan.id, repaymentOperationKey: lockKey },
              { $unset: { repaymentOperationKey: 1, repaymentOperationAt: 1 } },
            )
            .exec();
          return {
            request: this.presentRequest(completed ?? currentRequest),
            transfer: await this.getTransfer(transfer.id, buyerId),
            buyerInvestmentId: buyerPosition.id,
          };
        },
        Boolean(durableTransfer),
      );
    } catch (error) {
      await this.transfers
        .updateOne(
          { exitRequestId: request.id, status: { $ne: 'COMPLETED' } },
          {
            $set: {
              failureCode:
                error instanceof AppException
                  ? error.code
                  : ErrorCode.FINANCIAL_TRANSFER_PENDING_RECONCILIATION,
            },
          },
        )
        .exec();
      if (
        error instanceof AppException &&
        [ErrorCode.INSUFFICIENT_FUNDS, ErrorCode.INSUFFICIENT_BALANCE].includes(
          error.code as any,
        )
      ) {
        const payment = await this.movements
          .findOne({
            idempotencyKey: transferIdempotencyKeys(request.id, buyerId)
              .payment,
          })
          .exec();
        if (payment?.status === 'FAILED' && payment.errorCode === error.code) {
          await this.transfers
            .updateOne(
              { exitRequestId: request.id },
              { $set: { status: 'FAILED', failureCode: error.code } },
            )
            .exec();
          await this.exits
            .updateOne(
              { id: request.id, buyerInvestorId: buyerId },
              { $set: { status: 'FAILED', failureCode: error.code } },
            )
            .exec();
          await this.investments
            .updateOne(
              { id: request.investmentId, openExitRequestId: request.id },
              { $set: { openExitRequestId: null } },
            )
            .exec();
          await this.loans
            .updateOne(
              { id: loan.id, repaymentOperationKey: lockKey },
              { $unset: { repaymentOperationKey: 1, repaymentOperationAt: 1 } },
            )
            .exec();
        }
      }
      await this.releaseUnpaidReservation(
        loan.id,
        lockKey,
        request.id,
        buyerId,
      );
      throw error;
    }
  }

  async mine(investorId: string) {
    const [requests, transfers] = await Promise.all([
      this.exits
        .find({
          $or: [
            { sellerInvestorId: investorId },
            { buyerInvestorId: investorId },
          ],
        })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean()
        .exec(),
      this.transfers
        .find({
          $or: [{ fromInvestorId: investorId }, { toInvestorId: investorId }],
        })
        .sort({ createdAt: -1 })
        .limit(100)
        .lean()
        .exec(),
    ]);
    return {
      requests: requests.map((request) => ({
        ...this.presentRequest(request as any),
        side: request.sellerInvestorId === investorId ? 'SELLER' : 'BUYER',
      })),
      transfers: transfers.map((transfer) =>
        this.presentTransfer(transfer as any),
      ),
    };
  }

  async listForStaff(status?: InvestorExitStatus) {
    const filter = status ? { status } : {};
    const requests = await this.exits
      .find(filter)
      .sort({ createdAt: -1 })
      .limit(250)
      .lean()
      .exec();
    return requests.map((request) => this.presentRequest(request as any));
  }

  async detailForStaff(exitRequestId: string) {
    const request = await this.exits
      .findOne({ id: exitRequestId })
      .lean()
      .exec();
    if (!request) throw new AppException(ErrorCode.INVESTMENT_EXIT_NOT_FOUND);
    const [transfer, movements] = await Promise.all([
      this.transfers.findOne({ exitRequestId }).lean().exec(),
      this.movements
        .find({
          idempotencyKey: {
            $regex: `^INVESTMENT_TRANSFER:${this.escapeRegex(exitRequestId)}:`,
          },
        })
        .sort({ createdAt: 1 })
        .lean()
        .exec(),
    ]);
    return {
      request: this.presentRequest(request as any),
      transfer: transfer
        ? {
            ...this.presentTransfer(transfer as any),
            sellerAcceptance: this.acceptanceEvidence(
              transfer.sellerAcceptance,
            ),
            buyerAcceptance: this.acceptanceEvidence(transfer.buyerAcceptance),
          }
        : null,
      sellerAcceptance: this.acceptanceEvidence(request.sellerAcceptance),
      buyerAcceptance: this.acceptanceEvidence(request.buyerAcceptance),
      timeline: movements.map((movement) => ({
        id: movement.id,
        type: movement.type,
        status: movement.status,
        amount: decimalToSafeNumber(movement.amount),
        fromUserId: movement.fromUserId,
        toUserId: movement.toUserId,
        idempotencyKey: movement.idempotencyKey,
        providerReference: movement.providerReference,
        errorCode: movement.errorCode,
        createdAt: movement.createdAt,
        completedAt: movement.completedAt,
      })),
    };
  }

  async reconcileForStaff(exitRequestId: string) {
    const request = await this.exits.findOne({ id: exitRequestId }).exec();
    if (
      !request ||
      !request.buyerInvestorId ||
      !REQUEST_IN_PROGRESS.includes(
        request.status as (typeof REQUEST_IN_PROGRESS)[number],
      )
    ) {
      throw new AppException(ErrorCode.INVESTMENT_EXIT_CONFLICT);
    }
    const acceptance = (request.buyerAcceptance ?? {
      acceptedAt: request.matchedAt ?? new Date(),
      termsVersion: 'INVESTOR_TRANSFER_MVP_V1',
      termsHash: 'RECOVERY',
      securityMethod: 'TRANSACTION_PIN_AND_SMART_OTP',
      verificationReference: null,
    }) as InvestmentExitAcceptance;
    return this.continueTransferForBuyer(
      request.buyerInvestorId,
      request.id,
      acceptance,
    );
  }

  private async continueTransferForBuyer(
    buyerId: string,
    requestId: string,
    acceptance: InvestmentExitAcceptance,
  ) {
    return this.accept(buyerId, requestId, acceptance);
  }

  private async createTransferSnapshot(
    request: InvestorExitRequest,
    sellerPosition: Investment,
    buyerId: string,
    buyerAcceptance: InvestmentExitAcceptance,
    buyerSavingsAccountId: string,
    sellerSavingsAccountId: string,
  ) {
    const existing = await this.transfers
      .findOne({ exitRequestId: request.id })
      .exec();
    if (existing) return existing;
    const buyerPositions = await this.investments
      .find({
        loanId: request.loanId,
        investorId: buyerId,
        status: { $in: [...ACTIVE_OWNERSHIP_STATUSES] },
      })
      .exec();
    const buyerBefore = buyerPositions.reduce(
      (sum, position) => sum + outstandingOwnershipCents(position),
      0n,
    );
    const transferId = request.transferId ?? generateCanonicalId('xfer');
    await this.exits
      .updateOne({ id: request.id }, { $set: { buyerAcceptance, transferId } })
      .exec();
    const transfer = new this.transfers({
      buyerAcceptance,
      buyerSavingsAccountId,
      buyerOutstandingAfter: decimalFromCents(
        buyerBefore + decimalToScaledInteger(request.eligiblePrincipal, 2),
      ),
      buyerOutstandingBefore: decimalFromCents(buyerBefore),
      effectiveAt: null,
      accruedInterestHandling: 'WAIVED_TO_BUYER',
      exitRequestId: request.id,
      fromInvestorId: request.sellerInvestorId,
      id: transferId,
      idempotencyKey: `${LOCK_PREFIX}${request.id}:${buyerId}`,
      investmentId: sellerPosition.id,
      loanId: request.loanId,
      principalTransferred: request.eligiblePrincipal,
      sellerAcceptance: request.sellerAcceptance ?? {},
      sellerSavingsAccountId,
      sellerAccruedInterestCutoff: null,
      sellerOutstandingAfter: toDecimal128(0),
      sellerOutstandingBefore: request.eligiblePrincipal,
      status: 'PAYMENT_PENDING',
      toInvestorId: buyerId,
      transferPrice: request.transferPrice,
      currency: request.currency,
    });
    try {
      return await transfer.save();
    } catch (error) {
      if ((error as { code?: number }).code !== 11000) throw error;
      const concurrent = await this.transfers
        .findOne({ exitRequestId: request.id })
        .exec();
      if (!concurrent) throw error;
      return concurrent;
    }
  }

  private async applyOwnershipTransfer(
    request: InvestorExitRequest,
    transfer: InvestmentTransfer,
    sellerPosition: Investment,
    buyerId: string,
    buyerSavingsAccountId: string,
  ) {
    let buyerPosition = await this.investments
      .findOne({ transferOriginId: request.id })
      .exec();
    if (
      buyerPosition &&
      (buyerPosition.investorId !== buyerId ||
        buyerPosition.loanId !== request.loanId ||
        buyerPosition.transferFromInvestmentId !== sellerPosition.id ||
        buyerPosition.sourceSavingsAccountId !== buyerSavingsAccountId ||
        decimalToScaledInteger(buyerPosition.amount) !==
          decimalToScaledInteger(transfer.principalTransferred))
    ) {
      throw new AppException(ErrorCode.INVESTMENT_EXIT_CONFLICT);
    }
    if (!buyerPosition) {
      buyerPosition = new this.investments({
        acceptedAt: transfer.effectiveAt,
        ownershipEffectiveAt: transfer.effectiveAt,
        amount: transfer.principalTransferred,
        authorizationMethod: 'SMART_OTP',
        autoInvestConfigId: null,
        autoInvestExecutionId: null,
        borrowerId: sellerPosition.borrowerId,
        contractStatus: 'ACTIVE',
        fundingPath: 'CUSTODY',
        investorAcceptanceId: null,
        investorId: buyerId,
        loanId: request.loanId,
        loanOfferHash: sellerPosition.loanOfferHash,
        loanOfferId: sellerPosition.loanOfferId,
        loanOfferVersion: sellerPosition.loanOfferVersion,
        mandateId: null,
        origin: 'MANUAL',
        principalReturned: toDecimal128(0),
        refundedAmount: toDecimal128(0),
        sourceSavingsAccountId: buyerSavingsAccountId,
        status: 'ACTIVE',
        totalReceived: toDecimal128(0),
        transferFromInvestmentId: sellerPosition.id,
        transferOriginId: request.id,
        transferredPrincipal: toDecimal128(0),
      });
      // Secondary ownership has no primary funding key. Omit the field: a sparse
      // unique Mongo index still indexes an explicit null and rejects a second buyer.
      (buyerPosition as Partial<Investment>).fundingIdempotencyKey = undefined;
      try {
        await buyerPosition.save();
      } catch (error) {
        if ((error as { code?: number }).code !== 11000) throw error;
        buyerPosition = await this.investments
          .findOne({ transferOriginId: request.id })
          .exec();
        if (!buyerPosition) throw error;
      }
    }
    const transferCents = decimalToScaledInteger(
      transfer.principalTransferred,
      2,
    );
    const currentSeller = await this.investments
      .findOne({ id: sellerPosition.id })
      .exec();
    if (!currentSeller) throw new AppException(ErrorCode.INVESTMENT_NOT_FOUND);
    const sellerOutstanding = outstandingOwnershipCents(currentSeller);
    if (
      sellerOutstanding < 0n ||
      (sellerOutstanding === 0n && currentSeller.status !== 'TRANSFERRED')
    ) {
      throw new AppException(ErrorCode.INVESTMENT_EXIT_CONFLICT);
    }
    if (sellerOutstanding > 0n) {
      if (sellerOutstanding !== transferCents)
        throw new AppException(ErrorCode.EXIT_QUOTE_STALE);
      const closed = await this.investments
        .updateOne(
          {
            id: sellerPosition.id,
            investorId: request.sellerInvestorId,
            status: { $in: [...ACTIVE_OWNERSHIP_STATUSES] },
            openExitRequestId: request.id,
          },
          {
            $inc: { transferredPrincipal: transfer.principalTransferred },
            $set: {
              openExitRequestId: null,
              status: 'TRANSFERRED',
              ownershipEffectiveAt: transfer.effectiveAt,
            },
          },
        )
        .exec();
      if (!closed.modifiedCount) {
        const refreshed = await this.investments
          .findOne({ id: sellerPosition.id })
          .exec();
        if (!refreshed || refreshed.status !== 'TRANSFERRED')
          throw new AppException(ErrorCode.INVESTMENT_EXIT_CONFLICT);
      }
    }
    return buyerPosition;
  }

  private async assertBuyerEligible(
    buyerId: string,
    request: InvestorExitRequest,
  ) {
    const [buyer, loan] = await Promise.all([
      this.users
        .findOne({ id: buyerId })
        .select('id status enabled ekycStatus primaryRole roles')
        .lean()
        .exec(),
      this.loan(request.loanId),
    ]);
    if (
      !buyer ||
      !isEligibleTransferBuyer({
        buyerId,
        sellerId: request.sellerInvestorId,
        borrowerId: loan.borrowerId,
        enabled: buyer.enabled,
        userStatus: buyer.status,
        ekycStatus: buyer.ekycStatus,
        primaryRole: buyer.primaryRole,
        roles: buyer.roles,
      })
    ) {
      throw new AppException(ErrorCode.INVESTMENT_TRANSFER_NOT_ELIGIBLE);
    }
    const account = await this.banking.getDefaultBankAccount(buyerId);
    if (!account || account.status !== 'ACTIVE')
      throw new AppException(ErrorCode.SAVINGS_ACCOUNT_NOT_ACTIVE);
    return account;
  }

  private assertTransferRecoveryEligibility(
    request: InvestorExitRequest,
    transfer: InvestmentTransfer,
    seller: Investment,
    buyerId: string,
  ) {
    if (
      transfer.exitRequestId !== request.id ||
      transfer.loanId !== request.loanId ||
      transfer.investmentId !== seller.id ||
      transfer.fromInvestorId !== request.sellerInvestorId ||
      transfer.toInvestorId !== buyerId ||
      !transfer.buyerSavingsAccountId ||
      !transfer.sellerSavingsAccountId ||
      transfer.idempotencyKey !== `${LOCK_PREFIX}${request.id}:${buyerId}` ||
      decimalToScaledInteger(transfer.principalTransferred) !==
        decimalToScaledInteger(request.eligiblePrincipal) ||
      decimalToScaledInteger(transfer.transferPrice) !==
        decimalToScaledInteger(request.transferPrice)
    ) {
      throw new AppException(ErrorCode.INVESTMENT_EXIT_CONFLICT);
    }
  }

  private async adjustSellerAutoInvestExposure(
    transfer: InvestmentTransfer,
    seller: Investment,
  ) {
    if (!seller.autoInvestConfigId) return;
    if (!this.autoInvestConfigs)
      throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
    const key = `INVESTMENT_TRANSFER:${transfer.id}:EXPOSURE`;
    for (let attempt = 0; attempt < 3; attempt++) {
      const config = await this.autoInvestConfigs
        .findOne({
          id: seller.autoInvestConfigId,
          investorId: seller.investorId,
        })
        .exec();
      if (!config) throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
      if (config.transferExposureAppliedKeys?.includes(key)) return;
      const amount = decimalToScaledInteger(transfer.principalTransferred);
      const active = decimalToScaledInteger(config.activePrincipal);
      if (amount > active)
        throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
      const capacity =
        decimalToScaledInteger(config.totalBudget) -
        (active - amount) -
        decimalToScaledInteger(config.reservedAmount);
      const requested =
        decimalToScaledInteger(config.eligibleAmount) +
        (config.autoReinvest ? amount : 0n);
      const eligible =
        capacity <= 0n ? 0n : requested < capacity ? requested : capacity;
      // The accounting marker and monetary change commit atomically on the same document.
      const result = await this.autoInvestConfigs
        .updateOne(
          {
            id: config.id,
            investorId: seller.investorId,
            activePrincipal: config.activePrincipal,
            reservedAmount: config.reservedAmount,
            eligibleAmount: config.eligibleAmount,
            totalBudget: config.totalBudget,
            autoReinvest: config.autoReinvest,
            transferExposureAppliedKeys: { $ne: key },
          },
          {
            $set: {
              activePrincipal: decimalFromCents(active - amount),
              eligibleAmount: decimalFromCents(eligible),
            },
            $addToSet: { transferExposureAppliedKeys: key },
          },
        )
        .exec();
      if (result.modifiedCount) return;
    }
    throw new AppException(ErrorCode.INVESTMENT_EXIT_CONFLICT);
  }

  private async assertExitEligibility(
    investment: Investment,
    loan: Loan,
    ownLockKey?: string,
  ) {
    const eligibilityError = investmentExitEligibilityError({
      loanStatus: loan.status,
      loanRepaymentStatus: loan.repaymentStatus,
      loanOverdueType: loan.overdueType,
      loanOverdueDays: loan.overdueDays,
      loanDefaultedAt: loan.defaultedAt,
      investmentStatus: investment.status,
      investmentFundingPath: investment.fundingPath,
      refundMovementId: investment.refundMovementId,
      outstandingOwnershipCents: outstandingOwnershipCents(investment),
    });
    if (
      investment.investorId === loan.borrowerId ||
      investment.loanId !== loan.id
    ) {
      throw new AppException(ErrorCode.INVESTMENT_EXIT_NOT_ELIGIBLE);
    }
    if (eligibilityError) throw new AppException(eligibilityError);
    const repaymentProcessing = await this.payments
      .exists({
        loanId: loan.id,
        type: 'REPAYMENT',
        $or: [
          { status: { $in: ['PENDING', 'PROCESSING'] } },
          { status: 'COMPLETED', allocationStatus: { $ne: 'COMPLETED' } },
        ],
      })
      .exec();
    if (repaymentProcessing)
      throw new AppException(
        ErrorCode.INVESTMENT_EXIT_BLOCKED_BY_PENDING_PAYOUT,
      );
    const unresolvedReturn = await this.payments
      .exists({
        loanId: loan.id,
        investmentId: investment.id,
        type: 'INVESTOR_RETURN',
        status: { $ne: 'COMPLETED' },
      })
      .exec();
    if (unresolvedReturn)
      throw new AppException(
        ErrorCode.INVESTMENT_EXIT_BLOCKED_BY_PENDING_PAYOUT,
      );
    if (
      loan.repaymentOperationKey &&
      loan.repaymentOperationKey !== ownLockKey
    ) {
      throw new AppException(ErrorCode.REPAYMENT_IN_PROGRESS);
    }
  }

  private async assertOwnershipReconciles(loan: Loan) {
    const positions = await this.investments
      .find({
        loanId: loan.id,
        status: { $in: [...ACTIVE_OWNERSHIP_STATUSES] },
      })
      .exec();
    const ownership: bigint[] = [];
    for (const position of positions) {
      const outstanding = outstandingOwnershipCents(position);
      ownership.push(outstanding);
    }
    const loanOutstanding = decimalToScaledInteger(
      loan.outstandingPrincipal,
      2,
    );
    if (!ownershipReconciles(ownership, loanOutstanding)) {
      throw new AppException(
        ErrorCode.INVESTMENT_OWNERSHIP_RECONCILIATION_FAILED,
        {
          message: `Investor ownership ${ownership.reduce((sum, amount) => sum + amount, 0n).toString()} cents does not equal loan outstanding ${loanOutstanding.toString()} cents`,
        },
      );
    }
  }

  private async failMatchedRequest(
    request: InvestorExitRequest,
    investment: Investment,
    loan: Loan,
    failureCode: string = ErrorCode.EXIT_QUOTE_STALE,
  ) {
    // The seller accepted the original quote. Repricing it in place would
    // silently change that acceptance, so close the stale request and require
    // a fresh seller confirmation at the new amount.
    const error = investmentExitEligibilityError({
      loanStatus: loan.status,
      loanRepaymentStatus: loan.repaymentStatus,
      loanOverdueType: loan.overdueType,
      loanOverdueDays: loan.overdueDays,
      loanDefaultedAt: loan.defaultedAt,
      investmentStatus: investment.status,
      investmentFundingPath: investment.fundingPath,
      refundMovementId: investment.refundMovementId,
      outstandingOwnershipCents: outstandingOwnershipCents(investment),
    });
    const finalFailureCode = error ?? failureCode;
    await this.exits
      .updateOne(
        { id: request.id, status: 'MATCHED' },
        {
          $set: {
            buyerAcceptance: null,
            buyerInvestorId: null,
            failureCode: finalFailureCode,
            failureReason: finalFailureCode,
            status: 'FAILED',
          },
        },
      )
      .exec();
    await this.investments
      .updateOne(
        { id: investment.id, openExitRequestId: request.id },
        { $set: { openExitRequestId: null } },
      )
      .exec();
  }

  private async releaseUnpaidReservation(
    loanId: string,
    lockKey: string,
    requestId: string,
    buyerId: string,
  ) {
    const [loan, request, transfer] = await Promise.all([
      this.loans
        .findOne({ id: loanId })
        .select('repaymentOperationKey status')
        .lean()
        .exec(),
      this.exits.findOne({ id: requestId }).exec(),
      this.transfers
        .findOne({ exitRequestId: requestId })
        .select('id')
        .lean()
        .exec(),
    ]);
    if (
      !request ||
      request.status !== 'MATCHED' ||
      request.paymentStartedAt ||
      transfer
    )
      return;

    if (!loan || loan.status !== 'ACTIVE') {
      const failureCode = ErrorCode.INVESTMENT_EXIT_NOT_ELIGIBLE;
      await this.exits
        .updateOne(
          {
            id: requestId,
            buyerInvestorId: buyerId,
            status: 'MATCHED',
            paymentStartedAt: null,
          },
          {
            $set: {
              buyerAcceptance: null,
              buyerInvestorId: null,
              failureCode,
              failureReason: failureCode,
              status: 'FAILED',
            },
          },
        )
        .exec();
      await this.investments
        .updateOne(
          {
            id: request.investmentId,
            investorId: request.sellerInvestorId,
            openExitRequestId: requestId,
          },
          { $set: { openExitRequestId: null } },
        )
        .exec();
      return;
    }
    if (loan.repaymentOperationKey === lockKey) return;

    // A reservation that failed before its first durable transfer/debit must
    // not strand the listing (e.g. insufficient balance or changed buyer eligibility).
    await this.exits
      .updateOne(
        {
          id: requestId,
          buyerInvestorId: buyerId,
          status: 'MATCHED',
          paymentStartedAt: null,
        },
        {
          $set: {
            buyerAcceptance: null,
            buyerInvestorId: null,
            matchedAt: null,
            status: 'LISTED',
          },
        },
      )
      .exec();
  }

  private async acquireLoanLock(loan: Loan, lockKey: string, recovery = false) {
    const now = new Date();
    const statusFilter: { status?: 'ACTIVE' } = recovery
      ? {}
      : { status: 'ACTIVE' };
    const acquired = await this.loans
      .findOneAndUpdate(
        {
          id: loan.id,
          borrowerId: loan.borrowerId,
          ...statusFilter,
          $and: [
            {
              $or: [
                { investorSettlementRequestId: null },
                { investorSettlementRequestId: { $exists: false } },
              ],
            },
          ],
          $or: [
            { repaymentOperationKey: null },
            { repaymentOperationKey: { $exists: false } },
          ],
        },
        { $set: { repaymentOperationKey: lockKey, repaymentOperationAt: now } },
        { returnDocument: 'after' },
      )
      .exec();
    if (acquired) return;
    const current = await this.loans.findOne({ id: loan.id }).exec();
    if (!current || (!recovery && current.status !== 'ACTIVE'))
      throw new AppException(ErrorCode.INVESTMENT_EXIT_NOT_ELIGIBLE);
    const lockedAt = current.repaymentOperationAt?.getTime?.() ?? 0;
    if (!lockedAt || lockedAt > Date.now() - LOCK_STALE_MS) {
      throw new AppException(
        current.repaymentOperationKey?.startsWith(LOCK_PREFIX)
          ? ErrorCode.INVESTMENT_TRANSFER_IN_PROGRESS
          : ErrorCode.REPAYMENT_IN_PROGRESS,
      );
    }
    if (
      current.repaymentOperationKey !== lockKey &&
      !current.repaymentOperationKey?.startsWith(LIST_LOCK_PREFIX)
    ) {
      throw new AppException(
        current.repaymentOperationKey?.startsWith(LOCK_PREFIX)
          ? ErrorCode.INVESTMENT_TRANSFER_IN_PROGRESS
          : ErrorCode.REPAYMENT_IN_PROGRESS,
      );
    }
    const recovered = await this.loans
      .findOneAndUpdate(
        {
          id: loan.id,
          ...statusFilter,
          repaymentOperationKey: current.repaymentOperationKey,
          repaymentOperationAt: current.repaymentOperationAt,
        },
        { $set: { repaymentOperationKey: lockKey, repaymentOperationAt: now } },
        { returnDocument: 'after' },
      )
      .exec();
    if (!recovered)
      throw new AppException(ErrorCode.INVESTMENT_TRANSFER_IN_PROGRESS);
  }

  private async withLoanLock<T>(
    loan: Loan,
    lockKey: string,
    operation: (retain: () => void) => Promise<T>,
    recovery = false,
  ): Promise<T> {
    await this.acquireLoanLock(loan, lockKey, recovery);
    let retain = false;
    let keepLock = false;
    const heartbeat = setInterval(() => {
      void this.loans
        .updateOne(
          { id: loan.id, repaymentOperationKey: lockKey },
          { $set: { repaymentOperationAt: new Date() } },
        )
        .exec()
        .catch(() => undefined);
    }, 30_000);
    (heartbeat as unknown as { unref?: () => void }).unref?.();
    try {
      return await operation(() => {
        retain = true;
      });
    } catch (error) {
      keepLock = retain;
      throw error;
    } finally {
      clearInterval(heartbeat);
      if (!keepLock) {
        await this.loans
          .updateOne(
            { id: loan.id, repaymentOperationKey: lockKey },
            { $unset: { repaymentOperationKey: 1, repaymentOperationAt: 1 } },
          )
          .exec();
      }
    }
  }

  private async expireListings() {
    const expired = await this.exits
      .find({ status: 'LISTED', expiresAt: { $lte: new Date() } })
      .select('id investmentId sellerInvestorId')
      .limit(100)
      .lean()
      .exec();
    for (const item of expired) await this.expireOne(item);
  }

  private async expireOne(
    request: Pick<
      InvestorExitRequest,
      'id' | 'investmentId' | 'sellerInvestorId'
    >,
  ) {
    const expired = await this.exits
      .updateOne(
        { id: request.id, status: 'LISTED', expiresAt: { $lte: new Date() } },
        { $set: { expiredAt: new Date(), status: 'EXPIRED' } },
      )
      .exec();
    if (expired.modifiedCount) {
      await this.investments
        .updateOne(
          {
            id: request.investmentId,
            investorId: request.sellerInvestorId,
            openExitRequestId: request.id,
          },
          { $set: { openExitRequestId: null } },
        )
        .exec();
    }
  }

  private async ownedInvestment(investorId: string, investmentId: string) {
    const investment = await this.investments
      .findOne({ id: investmentId, investorId })
      .exec();
    if (!investment) throw new AppException(ErrorCode.INVESTMENT_NOT_FOUND);
    return investment;
  }

  private async loan(loanId: string) {
    const loan = await this.loans.findOne({ id: loanId }).exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    return loan;
  }

  private moneyCents(
    value: string | number | import('mongoose').Types.Decimal128,
  ) {
    return decimalToScaledInteger(value, 2);
  }

  private acceptanceHash(baseHash: string, ...parts: Array<string | number>) {
    return createHash('sha256')
      .update([baseHash, ...parts].join(':'))
      .digest('hex');
  }

  private maturityDate(
    disbursement: Date | string | null | undefined,
    termMonths: number,
  ) {
    if (!disbursement || !Number.isSafeInteger(termMonths) || termMonths <= 0)
      return null;
    const date = new Date(disbursement);
    date.setMonth(date.getMonth() + termMonths);
    return date.toISOString();
  }

  private remainingDays(maturityDate: string | null) {
    if (!maturityDate) return null;
    return Math.max(
      0,
      Math.ceil((new Date(maturityDate).getTime() - Date.now()) / 86_400_000),
    );
  }

  private presentRequest(request: InvestorExitRequest | Record<string, any>) {
    return {
      id: request.id,
      loanId: request.loanId,
      investmentId: request.investmentId,
      sellerInvestorId: request.sellerInvestorId,
      buyerInvestorId: request.buyerInvestorId ?? null,
      requestedPrincipal: decimalToSafeNumber(request.requestedPrincipal),
      eligiblePrincipal: decimalToSafeNumber(request.eligiblePrincipal),
      transferPrice: decimalToSafeNumber(request.transferPrice),
      currency: request.currency,
      status: request.status,
      requestedAt: request.requestedAt,
      listedAt: request.listedAt,
      matchedAt: request.matchedAt,
      paymentStartedAt: request.paymentStartedAt,
      completedAt: request.completedAt,
      cancelledAt: request.cancelledAt,
      expiredAt: request.expiredAt,
      expiresAt: request.expiresAt,
      transferId: request.transferId,
      failureCode: request.failureCode,
      failureReason: request.failureReason,
    };
  }

  private presentTransfer(transfer: InvestmentTransfer | Record<string, any>) {
    return {
      id: transfer.id,
      exitRequestId: transfer.exitRequestId,
      loanId: transfer.loanId,
      investmentId: transfer.investmentId,
      fromInvestorId: transfer.fromInvestorId,
      toInvestorId: transfer.toInvestorId,
      principalTransferred: decimalToSafeNumber(transfer.principalTransferred),
      transferPrice: decimalToSafeNumber(transfer.transferPrice),
      sellerOutstandingBefore: decimalToSafeNumber(
        transfer.sellerOutstandingBefore,
      ),
      sellerOutstandingAfter: decimalToSafeNumber(
        transfer.sellerOutstandingAfter,
      ),
      buyerOutstandingBefore: decimalToSafeNumber(
        transfer.buyerOutstandingBefore,
      ),
      buyerOutstandingAfter: decimalToSafeNumber(
        transfer.buyerOutstandingAfter,
      ),
      currency: transfer.currency,
      effectiveAt: transfer.effectiveAt,
      status: transfer.status,
      failureCode: transfer.failureCode ?? null,
      paymentMovementId: transfer.paymentMovementId,
      payoutMovementId: transfer.payoutMovementId,
      providerReference: transfer.providerReference,
      buyerInvestmentId: transfer.buyerInvestmentId,
      agreementSnapshot: transfer.agreementSnapshot ?? null,
      completedAt: transfer.completedAt,
    };
  }

  private async getTransfer(idOrExitId: string, investorId: string) {
    const transfer = await this.transfers
      .findOne({
        $and: [
          { $or: [{ id: idOrExitId }, { exitRequestId: idOrExitId }] },
          {
            $or: [{ fromInvestorId: investorId }, { toInvestorId: investorId }],
          },
        ],
      })
      .exec();
    if (!transfer) throw new AppException(ErrorCode.INVESTMENT_EXIT_NOT_FOUND);
    return this.presentTransfer(transfer);
  }

  private escapeRegex(value: string) {
    return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  }

  private acceptanceEvidence(value: unknown) {
    if (!value || typeof value !== 'object') return null;
    const evidence = value as Record<string, unknown>;
    return {
      acceptedAt: evidence.acceptedAt ?? null,
      termsVersion: evidence.termsVersion ?? null,
      termsHash: evidence.termsHash ?? null,
      securityMethod: evidence.securityMethod ?? null,
    };
  }
}
