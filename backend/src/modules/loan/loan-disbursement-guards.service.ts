import { InjectModel } from '@nestjs/mongoose';
import { Injectable, Optional, Inject } from '@nestjs/common';
import { Model } from 'mongoose';
import {
  decimalToSafeNumber,
  decimalToScaledInteger,
} from '@common/utils/decimal.util';
import { Loan } from './schemas/loan.schema';
import { FineractService } from '@modules/fineract/fineract.service';
import { Contract } from '@modules/contract/schemas/contract.schema';
import { Investment } from '@modules/investment/schemas/investment.schema';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
import { BankingService } from '@modules/banking/banking.service';
import { FinancialMovement } from '@modules/financial-movement/schemas/financial-movement.schema';
type SavingsAccount = {
  id: string;
  active?: boolean;
  status?: string | null;
  currency?: string | null;
  currencyCode?: string | null;
  availableBalance?: number;
};

/**
 * One lender may own several positions but signs only once. Match by the
 * actual investor AND every committed investment, not just the total.
 */
function hasCompleteLenderSignatures(
  contract: Contract,
  investments: Investment[],
) {
  const signers = contract.signers ?? [];
  const lenders = signers.filter((signer) => signer.role === 'INVESTOR');
  const snapshots = contract.investorAcceptancesSnapshot ?? [];
  if (
    !investments.length ||
    signers.length !== lenders.length + 1 ||
    lenders.length !==
      new Set(investments.map((item) => item.investorId)).size ||
    snapshots.length !== investments.length ||
    new Set(signers.map((signer) => signer.id)).size !== signers.length ||
    new Set(signers.map((signer) => signer.userId)).size !== signers.length
  ) {
    return false;
  }
  const remaining = new Map(investments.map((item) => [item.id, item]));
  const snapshotById = new Map(
    snapshots.map((item) => [item.investmentId, item]),
  );
  for (const signer of lenders) {
    if (
      signer.status !== 'SIGNED' ||
      !signer.signedAt ||
      !signer.id ||
      !signer.investmentIds?.length ||
      !Number.isFinite(signer.amount)
    ) {
      return false;
    }
    let signedAmount = 0n;
    for (const investmentId of signer.investmentIds) {
      const investment = remaining.get(investmentId);
      const snapshot = snapshotById.get(investmentId);
      if (
        !investment ||
        investment.investorId !== signer.userId ||
        investment.fundingPath !== 'CUSTODY' ||
        investment.fundingState !== 'CONFIRMED' ||
        !investment.fundingAuthorizedAt ||
        snapshot?.acceptanceId !== signer.id ||
        snapshot.investorId !== signer.userId ||
        snapshot.amount !== decimalToSafeNumber(investment.amount)
      ) {
        return false;
      }
      signedAmount += decimalToScaledInteger(investment.amount);
      remaining.delete(investmentId);
    }
    if (signedAmount !== decimalToScaledInteger(signer.amount)) return false;
  }
  return remaining.size === 0;
}

@Injectable()
export class LoanDisbursementGuardsService {
  constructor(
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
    @Optional()
    @InjectModel(Investment.name)
    private readonly investmentModel: Model<Investment> | undefined,
    private readonly fineract: FineractService,
    @Optional()
    @InjectModel(FinancialMovement.name)
    private readonly financialMovementModel:
      Model<FinancialMovement> | undefined,
    @Optional()
    @Inject(BankingService)
    private readonly banking: BankingService | undefined,

    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
  ) {}

  async restoreDevelopmentCustodyFunding(loan: Loan): Promise<boolean> {
    if (
      !this.fineract.isDevelopmentProvider?.() ||
      !this.financialMovementModel ||
      !this.banking ||
      loan.fineractLoanId ||
      loan.fineractDisbursementStatus ||
      loan.fineractPayoutStatus
    )
      return false;

    const settlementId = this.fineract.getSettlementSavingsAccountId();
    if (settlementId !== 'dev-settlement-savings') return false;

    const entries = await this.financialMovementModel
      .find({ loanId: String(loan.id) })
      .limit(2)
      .lean()
      .exec();
    const [funding] = entries;
    if (
      entries.length !== 1 ||
      funding.type !== 'INVESTMENT_FUNDING' ||
      funding.status !== 'COMPLETED' ||
      funding.toSavingsAccountId !== settlementId ||
      !funding.fromSavingsAccountId.startsWith('dev-savings-') ||
      !funding.fromUserId ||
      funding.fromUserId === loan.borrowerId ||
      funding.currency !== loan.currency ||
      !funding.providerReference?.startsWith('dev-transfer-') ||
      !funding.providerExternalReference ||
      funding.fineractTransactionId !== funding.providerExternalReference ||
      decimalToScaledInteger(funding.amount) !==
        decimalToScaledInteger(loan.amount)
    )
      return false;

    const amount = decimalToSafeNumber(funding.amount);
    const externalReference = funding.providerExternalReference;
    const existing = await this.fineract.findSavingsTransfer({
      amount,
      externalReference,
      fromSavingsAccountId: funding.fromSavingsAccountId,
      toSavingsAccountId: settlementId,
    });
    if (existing) return false;

    // Replay the completed DEV transfer on the recreated wallets using the same key.
    const [wallet, settlement] = await Promise.all([
      this.banking.getDefaultBankAccount(funding.fromUserId),
      this.fineract.getSavingsAccount(settlementId),
    ]);
    if (!wallet || !settlement?.clientId) return false;
    const source = await this.fineract.getSavingsAccount(wallet.id);
    if (!source?.clientId || !source.id.startsWith('dev-savings-'))
      return false;

    await this.fineract.transferSavingsFunds({
      amount,
      externalReference,
      fromClientId: source.clientId,
      fromSavingsAccountId: source.id,
      toClientId: settlement.clientId,
      toSavingsAccountId: settlementId,
      transactionDate: new Date().toISOString().slice(0, 10),
    });
    return true;
  }

  async findFinalFundedAgreement(loanId: string) {
    return this.contracts
      .findOne({
        loanId,
        type: 'LOAN',
        scope: 'FUNDED',
        status: 'ACTIVE',
        finalizedAt: { $ne: null },
      })
      .exec();
  }

  async disbursementGuards(loan: Loan, agreement?: Contract | null) {
    const finalAgreement =
      agreement ?? (await this.findFinalFundedAgreement(String(loan.id)));
    const amount = loan.amount == null ? 0 : decimalToSafeNumber(loan.amount);
    const fullyFunded = Boolean(
      loan.amount != null &&
      loan.fundedAmount != null &&
      decimalToScaledInteger(loan.fundedAmount) ===
        decimalToScaledInteger(loan.amount),
    );
    const v2 = loan.contractFlowVersion === 2;
    const finalAgreementFinalized = Boolean(
      finalAgreement?.scope === 'FUNDED' &&
      finalAgreement.status === 'ACTIVE' &&
      finalAgreement.finalizedAt &&
      (!v2 ||
        (loan.signingStatus === 'SIGNED' &&
          finalAgreement.flowVersion === 2 &&
          finalAgreement.signingStatus === 'SIGNED' &&
          !loan.refundBatchId &&
          !loan.refundStartedAt)),
    );
    const borrowerSignatureExists = v2
      ? Boolean(
          finalAgreement?.borrowerAcceptance?.signatureId &&
          finalAgreement.signers?.some(
            (signer) =>
              signer.role === 'BORROWER' &&
              signer.userId === loan.borrowerId &&
              signer.id === finalAgreement.borrowerAcceptance?.signatureId &&
              signer.status === 'SIGNED' &&
              signer.signedAt,
          ),
        )
      : Boolean(
          loan.applicationSignatureStatus === 'SIGNED' &&
          loan.signedApplicationContractHash &&
          finalAgreement?.borrowerAcceptance?.signatureId,
        );
    const acceptanceIds = Array.isArray(finalAgreement?.investorAcceptanceIds)
      ? finalAgreement.investorAcceptanceIds
      : [];
    const acceptanceSnapshot = Array.isArray(
      finalAgreement?.investorAcceptancesSnapshot,
    )
      ? finalAgreement.investorAcceptancesSnapshot
      : [];
    const acceptedAmount = acceptanceSnapshot.reduce(
      (total: number, item) => total + Number(item?.amount ?? 0),
      0,
    );
    const committedInvestments = this.investmentModel
      ? await this.investmentModel
          .find({
            loanId: String(loan.id),
            status: { $in: ['CONFIRMED', 'ACTIVE', 'COMPLETED'] },
          })
          .select(
            'id investorId amount fundingPath fundingState fundingAuthorizedAt sourceSavingsAccountId',
          )
          .lean()
          .exec()
      : [];
    const investorAcceptancesComplete = v2
      ? Boolean(
          finalAgreement &&
          hasCompleteLenderSignatures(finalAgreement, committedInvestments),
        )
      : Boolean(
          acceptanceIds.length > 0 &&
          acceptanceSnapshot.length === acceptanceIds.length &&
          acceptanceSnapshot.every((item) =>
            acceptanceIds.includes(item?.acceptanceId),
          ) &&
          Number.isFinite(acceptedAmount) &&
          Math.abs(acceptedAmount - amount) < 0.005,
        );
    const committedInvestmentAmount = this.investmentModel
      ? committedInvestments.reduce(
          (total, investment) => total + decimalToSafeNumber(investment.amount),
          0,
        )
      : acceptedAmount;
    const directInvestments = committedInvestments.filter(
      (investment) => investment.fundingPath === 'DIRECT_SINGLE_INVESTOR',
    );
    const directSingleInvestorPath =
      !v2 &&
      directInvestments.length === 1 &&
      Math.abs(committedInvestmentAmount - amount) < 0.005;
    const settlementSavingsAccountId =
      this.fineract.getSettlementSavingsAccountId();
    const custodyMovements = this.financialMovementModel
      ? await this.financialMovementModel
          .find({
            loanId: String(loan.id),
            type: 'INVESTMENT_FUNDING',
            status: 'COMPLETED',
            toSavingsAccountId: settlementSavingsAccountId,
          })
          .select('amount investmentId fromUserId')
          .lean()
          .exec()
      : [];
    const custodyAmount = this.financialMovementModel
      ? custodyMovements.reduce(
          (total, movement) => total + decimalToSafeNumber(movement.amount),
          0,
        )
      : amount;
    const directMovement =
      directSingleInvestorPath && this.financialMovementModel
        ? await this.financialMovementModel
            .findOne({
              loanId: String(loan.id),
              investmentId: directInvestments[0]?.id,
              type: 'BORROWER_DISBURSEMENT',
              idempotencyKey: `loan-direct-payout:${String(loan.id)}`,
              status: { $in: ['PENDING', 'PROCESSING', 'COMPLETED'] },
            })
            .select(
              'amount fromSavingsAccountId toSavingsAccountId status fromUserId',
            )
            .lean()
            .exec()
        : null;
    // The real LoanModule always registers both models. The fallback keeps
    // lightweight legacy/unit containers compatible; live production paths
    // therefore remain fail-closed on the persisted custody ledger.
    const fundedPositions = new Map(
      custodyMovements.map((item) => [item.investmentId, item]),
    );
    const custodyBackingValid = v2
      ? Boolean(
          this.investmentModel &&
          this.financialMovementModel &&
          committedInvestments.length > 0 &&
          directInvestments.length === 0 &&
          committedInvestments.length === custodyMovements.length &&
          Math.abs(committedInvestmentAmount - amount) < 0.005 &&
          committedInvestments.every((item) => {
            const movement = fundedPositions.get(item.id);
            return (
              movement &&
              movement.fromUserId === item.investorId &&
              decimalToScaledInteger(movement.amount) ===
                decimalToScaledInteger(item.amount)
            );
          }),
        )
      : !this.investmentModel || !this.financialMovementModel
        ? true
        : directSingleInvestorPath
          ? Boolean(directMovement) &&
            Math.abs(committedInvestmentAmount - amount) < 0.005
          : Math.abs(committedInvestmentAmount - amount) < 0.005 &&
            Math.abs(custodyAmount - amount) < 0.005;

    let settlement: SavingsAccount | null = null;
    let borrowerSavings: SavingsAccount | null = null;
    if (!directSingleInvestorPath)
      try {
        settlement = await this.fineract.getSavingsAccount(
          this.fineract.getSettlementSavingsAccountId(),
        );
      } catch {
        settlement = null;
      }
    try {
      if (loan.receivingAccountId) {
        borrowerSavings = await this.fineract.getSavingsAccount(
          loan.receivingAccountId,
        );
        const client = await this.fineract.findClient(loan.borrowerId);
        if (
          client &&
          !(await this.fineract.verifySavingsAccountOwnership(
            String(client.id),
            loan.receivingAccountId,
          ))
        ) {
          borrowerSavings = null;
        }
      } else if (this.banking) {
        borrowerSavings = await this.banking.getDefaultBankAccount(
          loan.borrowerId,
        );
      }
    } catch {
      borrowerSavings = null;
    }

    const active = (
      account: SavingsAccount | null,
    ): account is SavingsAccount =>
      Boolean(
        account &&
        (account.active === true ||
          account.status?.toUpperCase?.() === 'ACTIVE'),
      );
    const settlementCurrency = settlement?.currencyCode ?? settlement?.currency;
    const borrowerCurrency =
      borrowerSavings?.currencyCode ?? borrowerSavings?.currency;
    const currencyMatches =
      !settlementCurrency ||
      !borrowerCurrency ||
      settlementCurrency === borrowerCurrency;
    let directSource: SavingsAccount | null = null;
    if (directSingleInvestorPath && directMovement) {
      try {
        directSource = await this.fineract.getSavingsAccount(
          directMovement.fromSavingsAccountId,
        );
        if (directMovement.fromUserId) {
          const client = await this.fineract.findClient(
            directMovement.fromUserId,
          );
          if (
            client &&
            !(await this.fineract.verifySavingsAccountOwnership(
              String(client.id),
              directMovement.fromSavingsAccountId,
            ))
          ) {
            directSource = null;
          }
        }
      } catch {
        directSource = null;
      }
    }
    const directCurrencyMatches =
      !directSource?.currencyCode ||
      !borrowerCurrency ||
      directSource.currencyCode === borrowerCurrency;
    const directBackingValid = Boolean(
      directMovement &&
      borrowerSavings &&
      String(directMovement.toSavingsAccountId) ===
        String(borrowerSavings.id) &&
      (directMovement.status === 'COMPLETED' ||
        (active(directSource) &&
          directCurrencyMatches &&
          (directSource.availableBalance ?? 0) >= amount)),
    );
    const settlementBackingValid = directSingleInvestorPath
      ? directBackingValid
      : Boolean(
          active(settlement) &&
          currencyMatches &&
          custodyBackingValid &&
          (settlement.availableBalance ?? 0) >= amount,
        );
    const borrowerSavingsAccountExists = Boolean(
      active(borrowerSavings) && currencyMatches,
    );
    const ready = Boolean(
      loan.status === 'FUNDED' &&
      fullyFunded &&
      finalAgreementFinalized &&
      borrowerSignatureExists &&
      investorAcceptancesComplete &&
      settlementBackingValid &&
      borrowerSavingsAccountExists,
    );

    return {
      fullyFunded,
      finalAgreementFinalized,
      borrowerSignatureExists,
      investorAcceptancesComplete,
      committedInvestmentAmount,
      custodyAmount,
      custodyBackingValid,
      settlementBackingValid,
      borrowerSavingsAccountExists,
      ready,
    };
  }

  async assertDisbursementReady(loan: Loan, isRetry = false) {
    await this.assertNoDefaultedLoan(loan.borrowerId);
    let guards = await this.disbursementGuards(loan);
    if (
      isRetry &&
      guards.fullyFunded &&
      guards.finalAgreementFinalized &&
      guards.borrowerSignatureExists &&
      guards.investorAcceptancesComplete &&
      guards.custodyBackingValid &&
      guards.borrowerSavingsAccountExists &&
      (await this.restoreDevelopmentCustodyFunding(loan))
    ) {
      guards = await this.disbursementGuards(loan);
    }
    if (!guards.ready) {
      throw new AppException(ErrorCode.LOAN_NOT_READY_FOR_DISBURSEMENT, {
        message:
          'Funding, final agreement, signatures, savings accounts, and settlement backing must all be valid',
      });
    }
    return guards;
  }

  async assertNoDefaultedLoan(borrowerId: string) {
    const count = await this.countActiveDefaultedLoans(borrowerId);
    if (count > 0) {
      throw new AppException(ErrorCode.ELIGIBILITY_CHANGED, {
        message:
          'Bạn đang có khoản vay chuyển sang trạng thái thu hồi nợ và chưa thể vay mới.',
        details: { reasons: ['DEFAULTED_LOAN'] },
      });
    }
  }

  private async countActiveDefaultedLoans(borrowerId: string): Promise<number> {
    const model = this.loans;
    if (typeof model.countDocuments !== 'function') return 0;
    const query = model.countDocuments({
      borrowerId,
      repaymentStatus: 'DEFAULTED',
      status: { $in: ['ACTIVE', 'OVERDUE'] },
    });
    const result =
      typeof query?.exec === 'function' ? await query.exec() : await query;
    return Number.isFinite(Number(result)) ? Number(result) : 0;
  }
}
