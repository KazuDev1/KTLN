import { InjectModel } from '@nestjs/mongoose';
import { Injectable, Logger } from '@nestjs/common';
import { decimalToSafeNumber } from '@common/utils/decimal.util';
import type { FineractLoanProduct } from '@integrations/integration.types';
import {
  productChargesForSchedule,
  repaymentProduct,
} from './loan-schedule-input';
import { formatFineractDate } from './fineract-date';
import { Model, Types } from 'mongoose';
import { Loan } from './schemas/loan.schema';
import { FineractService } from '@modules/fineract/fineract.service';
import { AuditLog } from '@infra/database/schemas/audit/audit-log.schema';
import { Contract } from '@modules/contract/schemas/contract.schema';
import { coreTermsEquivalent } from './loan-disbursement.policy';
import { AppException } from '@common/exceptions/app.exception';
import { ErrorCode } from '@common/constants/error-code.constant';
@Injectable()
export class LoanProvisioningService {
  private readonly logger = new Logger(LoanProvisioningService.name);
  private platformFeeChargeInput(loan: Loan, product: FineractLoanProduct) {
    const feeAmount = loan.acceptedPlatformFee
      ? decimalToSafeNumber(loan.acceptedPlatformFee)
      : 0;
    if (feeAmount <= 0) return null;
    const productFeeCharge = (product.charges ?? []).find((charge) =>
      charge.name?.toLowerCase().includes('platform service fee'),
    );
    const chargeId =
      this.fineract.getPlatformFeeChargeId?.() ??
      (productFeeCharge?.id != null ? String(productFeeCharge.id) : null);
    if (!chargeId || !/^\d+$/.test(String(chargeId))) {
      throw new AppException(ErrorCode.LOAN_PRODUCT_CONFIGURATION_INVALID, {
        message: 'A Fineract platform fee charge ID must be configured',
      });
    }
    return {
      chargeId: Number(chargeId),
      amount: feeAmount,
      chargeTimeType: 1,
      chargeCalculationType: 1,
      chargePaymentMode: 0,
      externalId: `PLATFORM_FEE:${loan.id}:CHARGE`,
    };
  }

  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(Contract.name) private readonly contracts: Model<Contract>,
    private readonly fineract: FineractService,
    @InjectModel(AuditLog.name) private readonly auditLogs: Model<AuditLog>,
  ) {}

  async findLoanForCoreOperation(loanId: string) {
    const publicLoan = await this.loans.findOne({ id: loanId }).exec();
    if (publicLoan || !Types.ObjectId.isValid(loanId)) return publicLoan;
    return this.loans.findOne({ _id: loanId }).exec();
  }

  async provisionFineractLoan(loanId: string) {
    const loan = await this.findLoanForCoreOperation(loanId);
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);

    if (loan.status !== 'FUNDED') {
      throw new AppException(ErrorCode.LOAN_NOT_FUNDED, {
        message: 'Loan must be in FUNDED state to provision',
      });
    }

    if (loan.fundedAmount.toString() !== loan.amount.toString()) {
      throw new AppException(ErrorCode.FUNDING_INTEGRITY_FAILED);
    }

    const contract = await this.contracts
      .findOne({
        loanId: String(loan.id),
        type: 'LOAN',
        ...(loan.contractFlowVersion === 2
          ? {
              scope: 'FUNDED',
              flowVersion: 2,
              signingStatus: 'SIGNED',
              status: 'ACTIVE',
              finalizedAt: { $ne: null },
            }
          : { $or: [{ scope: 'FUNDED' }, { scope: { $exists: false } }] }),
      })
      .exec();
    if (
      !contract ||
      contract.status !== 'ACTIVE' ||
      (loan.contractFlowVersion === 2 &&
        (loan.signingStatus !== 'SIGNED' ||
          loan.refundStartedAt ||
          loan.refundBatchId))
    ) {
      throw new AppException(ErrorCode.CONTRACT_STATE_INVALID, {
        message: 'An ACTIVE contract is required before provisioning',
      });
    }

    if (
      loan.fineractLoanId &&
      loan.fineractProvisioningStatus === 'PROVISIONED'
    ) {
      return loan; // Already provisioned
    }

    const staleThreshold = new Date(Date.now() - 60000); // 1 minute stale threshold

    const lockedLoan = await this.loans
      .findOneAndUpdate(
        {
          id: loan.id,
          ...(loan.contractFlowVersion === 2 && {
            status: 'FUNDED',
            signingStatus: 'SIGNED',
            refundBatchId: null,
            refundStartedAt: null,
          }),
          $or: [
            { fineractProvisioningStatus: null },
            { fineractProvisioningStatus: 'FAILED' },
            {
              fineractProvisioningStatus: 'PROVISIONING',
              fineractProvisioningAttemptAt: { $lt: staleThreshold },
            },
          ],
        },
        {
          $set: {
            fineractProvisioningStatus: 'PROVISIONING',
            fineractProvisioningAttemptAt: new Date(),
          },
        },
        { returnDocument: 'after' },
      )
      .exec();

    if (!lockedLoan) {
      // Either it was provisioned concurrently, or deleted, or actively PROVISIONING
      const currentLoan = await this.loans.findOne({ id: loan.id }).exec();
      if (
        currentLoan &&
        currentLoan.fineractProvisioningStatus === 'PROVISIONED'
      ) {
        return currentLoan;
      }
      if (
        currentLoan &&
        currentLoan.fineractProvisioningStatus === 'PROVISIONING'
      ) {
        throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
          message: 'Loan is currently being provisioned by another process',
        });
      }
      throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
        message: 'Loan cannot be provisioned due to invalid state',
      });
    }

    const activeLoan = lockedLoan;

    try {
      const fineractClient = await this.fineract.findClient(
        activeLoan.borrowerId,
      );
      if (!fineractClient) {
        activeLoan.fineractProvisioningStatus = 'FAILED';
        await activeLoan.save();
        throw new AppException(ErrorCode.FINERACT_CLIENT_NOT_FOUND, {
          message: 'Borrower does not have a linked Fineract Client',
        });
      }

      const externalId = `p2p-loan-${String(activeLoan.id)}`;

      let coreLoanId: string;
      let coreLoanAccountNo: string;

      // Lookup in Fineract for crash recovery idempotency
      const existingFineractLoan =
        await this.fineract.findLoanByExternalId(externalId);

      if (existingFineractLoan) {
        coreLoanId = String(existingFineractLoan.id);
        coreLoanAccountNo = existingFineractLoan.accountNo;
      } else {
        const products = await this.fineract.listLoanProducts();
        const coreProduct = products.find(
          (p) => p.id === activeLoan.loanProductId,
        );
        if (!coreProduct) {
          activeLoan.fineractProvisioningStatus = 'FAILED';
          await activeLoan.save();
          throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR, {
            message: 'Accepted loan product no longer exists in Fineract core',
          });
        }

        const product = activeLoan.productAmortizationType
          ? repaymentProduct(coreProduct, activeLoan.productAmortizationType)
          : coreProduct;
        if (product.currency?.code !== activeLoan.currency) {
          activeLoan.fineractProvisioningStatus = 'FAILED';
          await activeLoan.save();
          throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
            message:
              'Core product currency does not match accepted loan currency',
          });
        }

        const repaymentEveryChanged =
          product.repaymentEvery != null &&
          activeLoan.productRepaymentEvery != null &&
          Number(product.repaymentEvery) !==
            Number(activeLoan.productRepaymentEvery);
        const acceptedRepaymentCount = activeLoan.expectedNumberOfRepayments;
        const maxRepaymentCount =
          product.maxNumberOfRepayments ?? product.numberOfRepayments;
        const repaymentCountOutsideCurrentProduct =
          acceptedRepaymentCount != null &&
          ((product.minNumberOfRepayments != null &&
            acceptedRepaymentCount < product.minNumberOfRepayments) ||
            (maxRepaymentCount != null &&
              acceptedRepaymentCount > maxRepaymentCount));
        const acceptedRate = Number(
          activeLoan.acceptedInterestRatePerPeriod?.toString() ?? NaN,
        );
        const rateOutsideCurrentProduct =
          Number.isFinite(acceptedRate) &&
          ((product.minInterestRatePerPeriod != null &&
            acceptedRate < Number(product.minInterestRatePerPeriod)) ||
            (product.maxInterestRatePerPeriod != null &&
              acceptedRate > Number(product.maxInterestRatePerPeriod)));
        const termsChanged =
          !coreTermsEquivalent(
            product.repaymentFrequencyType.code,
            activeLoan.productRepaymentFrequencyType,
          ) ||
          !coreTermsEquivalent(
            product.interestRateFrequencyType.code,
            activeLoan.productInterestRateFrequencyType,
          ) ||
          !coreTermsEquivalent(
            product.amortizationType.code,
            activeLoan.productAmortizationType,
          ) ||
          !coreTermsEquivalent(
            product.interestType.code,
            activeLoan.productInterestType,
          ) ||
          repaymentEveryChanged ||
          repaymentCountOutsideCurrentProduct ||
          rateOutsideCurrentProduct;

        if (termsChanged) {
          activeLoan.fineractProvisioningStatus = 'FAILED';
          await activeLoan.save();
          throw new AppException(ErrorCode.LOAN_STATE_INVALID, {
            message:
              'Core product terms have changed incompatibly. Cannot provision accepted terms.',
          });
        }

        const submittedOnDate = formatFineractDate(new Date());
        const expectedDisbursementDate = activeLoan.expectedDisbursementDate
          ? formatFineractDate(activeLoan.expectedDisbursementDate)
          : submittedOnDate;

        // Extract accepted terms from Phase 05 snapshot
        const payload = {
          clientId: fineractClient.id,
          productId: activeLoan.loanProductId,
          principal: Number(activeLoan.amount.toString()),
          loanTermFrequency: activeLoan.termMonths,
          loanTermFrequencyType: 2, // 2 = Months (Matches termMonths which is in months)
          loanType: 'individual',
          numberOfRepayments: activeLoan.expectedNumberOfRepayments,
          repaymentEvery: activeLoan.productRepaymentEvery,
          repaymentFrequencyType: product.repaymentFrequencyType.id,
          interestRatePerPeriod: Number(
            activeLoan.acceptedInterestRatePerPeriod?.toString() || 0,
          ),
          interestRateFrequencyType: product.interestRateFrequencyType.id,
          amortizationType: product.amortizationType.id,
          interestType: product.interestType.id,
          interestCalculationPeriodType:
            product.interestCalculationPeriodType?.id ?? 1,
          transactionProcessingStrategyCode:
            product.transactionProcessingStrategyCode ??
            'mifos-standard-strategy',
          expectedDisbursementDate,
          submittedOnDate,
          externalId,
          charges: (() => {
            const exactFeeCharge = this.platformFeeChargeInput(
              activeLoan,
              product,
            );
            return [
              ...productChargesForSchedule(product),
              ...(exactFeeCharge ? [exactFeeCharge] : []),
            ];
          })(),
          dateFormat: 'dd MMMM yyyy',
          locale: 'en',
        };

        try {
          const createdFineractLoan = await this.fineract.createLoan(payload);
          coreLoanId = String(
            createdFineractLoan.loanId || createdFineractLoan.resourceId,
          );
          coreLoanAccountNo = createdFineractLoan.loanAccountNo;
        } catch (err: unknown) {
          this.logger.error('Fineract Loan Provisioning Failed: [redacted]');
          activeLoan.fineractProvisioningStatus = 'FAILED';
          await activeLoan.save();
          await this.auditLogs.create([
            {
              action: 'FINERACT_LOAN_PROVISIONING_FAILED',
              actorUserId: 'SYSTEM',
              result: 'FAILURE',
              targetId: activeLoan.id,
              targetType: 'LOAN',
              metadata: {
                error:
                  err instanceof AppException
                    ? err.code
                    : ErrorCode.INTERNAL_SERVER_ERROR,
              },
            },
          ]);
          throw new AppException(ErrorCode.INTERNAL_SERVER_ERROR, {
            message: 'Failed to provision loan in Fineract core',
          });
        }
      }

      activeLoan.fineractLoanId = coreLoanId;
      activeLoan.fineractLoanAccountNo = coreLoanAccountNo;
      activeLoan.fineractProvisioningStatus = 'PROVISIONED';
      activeLoan.fineractProvisionedAt = new Date();
      await activeLoan.save();

      await this.auditLogs.create([
        {
          action: 'FINERACT_LOAN_PROVISIONED',
          actorUserId: 'SYSTEM',
          result: 'SUCCESS',
          targetId: activeLoan.id,
          targetType: 'LOAN',
          metadata: {
            fineractLoanId: activeLoan.fineractLoanId,
            accountNo: activeLoan.fineractLoanAccountNo,
          },
        },
      ]);

      return activeLoan;
    } catch (error: unknown) {
      if (activeLoan.fineractProvisioningStatus === 'PROVISIONING') {
        activeLoan.fineractProvisioningStatus = 'FAILED';
        await activeLoan.save().catch(() => undefined);
        await this.auditLogs
          .create([
            {
              action: 'FINERACT_LOAN_PROVISIONING_FAILED',
              actorUserId: 'SYSTEM',
              result: 'FAILURE',
              targetId: activeLoan.id,
              targetType: 'LOAN',
              metadata: {
                errorCode:
                  error instanceof AppException
                    ? error.code
                    : ErrorCode.FINERACT_UNAVAILABLE,
              },
            },
          ])
          .catch(() => undefined);
      }
      throw error;
    }
  }
}
