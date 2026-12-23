import { ErrorCode } from '@common/constants/error-code.constant';
import { AppException } from '@common/exceptions/app.exception';
import { decimalToSafeNumber } from '@common/utils/decimal.util';
import { ObjectStorageService } from '@integrations/object-storage.service';
import { EkycProfile } from '@modules/ekyc/schemas/ekyc-profile.schema';
import { borrowerLoanQuery } from '@modules/loan/borrower-loan.repository';
import type { LoanProductResponse } from '@modules/loan/dto/loan-product.dto';
import { LoanService } from '@modules/loan/loan.service';
import { LoanSupportingDocument } from '@modules/loan/schemas/loan-supporting-document.schema';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { User } from '@modules/users/schemas/user.schema';
import { Injectable } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import type { LoanApplicationDocumentData } from './loan-application-document-data';
import { Contract } from './schemas/contract.schema';
type ContractTerms = {
  amount: number;
  grossPrincipal: number;
  netDisbursementAmount: number;
  annualInterestRate: number;
  currency: string;
  expectedDisbursementDate: string | null;
  platformFee: number;
  platformFeeSnapshot: Record<string, unknown>;
  earlySettlementPolicy?:
    | import('@modules/loan/early-settlement.policy').EarlySettlementPolicy
    | null;
  platformFeeBreakdown: Record<string, unknown>;
  totalFees: number;
  totalCost: number;
  previewFingerprint: string;
  purpose: string;
  repaymentSchedule: Array<{
    dueDate: string | null;
    installmentNumber: number;
    interest: number;
    principal: number;
    total: number;
  }>;
  termMonths: number;
  totalInterest: number;
  totalRepayment: number;
};
type ContractIdentity = {
  fullName: string;
  dateOfBirth: string | null;
  phoneNumber: string | null;
  citizenIdMasked: string | null;
};

const iso = (value: unknown): string | null => {
  if (!value) return null;
  const date = new Date(value as string | Date);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
};

@Injectable()
export class ContractDocumentData {
  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(EkycProfile.name)
    private readonly ekycProfiles: Model<EkycProfile>,
    @InjectModel(LoanSupportingDocument.name)
    private readonly supportingDocuments: Model<LoanSupportingDocument>,
    private readonly storage: ObjectStorageService,
    private readonly loanService: LoanService,
  ) {}

  async buildFinalAgreementDocumentData(
    loan: Loan,
    offer: Contract,
    borrowerAcceptance: NonNullable<Contract['borrowerAcceptance']>,
    lenders: Array<{
      acceptanceId: string;
      investmentId: string;
      investorId: string;
      displayName: string;
      amount: number;
      currency: string;
      acceptedAt: Date;
      verificationMethod: string;
      verificationReference: string | null;
      signatureMethod?:
        'HANDWRITTEN' | 'SMART_CA' | 'AUTO_INVEST_MANDATE' | null;
      signatureHash?: string | null;
      signatureObjectKey?: string | null;
    }>,
    finalizedAt: Date,
    finalContractId: string,
  ): Promise<LoanApplicationDocumentData> {
    const terms = offer.termsSnapshot ?? {};
    const identity = offer.identitySnapshot ?? {};
    const schedule = Array.isArray(terms.repaymentSchedule)
      ? terms.repaymentSchedule
      : [];
    const amount = Number(terms.amount ?? decimalToSafeNumber(loan.amount));
    const platformFee = Number(terms.platformFee ?? 0);
    const totalInterest = Number(terms.totalInterest ?? 0);
    const totalRepayment = Number(
      terms.totalRepayment ?? amount + totalInterest + platformFee,
    );
    return {
      contractId: finalContractId,
      loanId: loan.id,
      version: 1,
      // The final agreement is generated at finalization time. The borrower
      // offer timestamp remains available through borrowerAcceptance.
      generatedAt: finalizedAt,
      borrower: {
        borrowerId: loan.borrowerId,
        fullName: String(identity.fullName ?? ''),
        dateOfBirth: iso(identity.dateOfBirth),
        citizenIdMasked: identity.citizenIdMasked ?? null,
        phoneNumber: identity.phoneNumber ?? null,
        email: null,
        address: identity.permanentAddress ?? null,
        ekycStatus: null,
      },
      loan: {
        productId: Number(terms.loanProductId ?? loan.loanProductId),
        productName: null,
        productShortName: null,
        purposeCategory: null,
        purpose: String(terms.purpose ?? loan.purpose ?? ''),
        amount,
        currency: String(terms.currency ?? loan.currency ?? 'VND'),
        termMonths: Number(terms.termMonths ?? loan.termMonths),
        requestedInterestRatePerPeriod:
          loan.acceptedInterestRatePerPeriod == null
            ? null
            : decimalToSafeNumber(loan.acceptedInterestRatePerPeriod),
        annualInterestRate: Number(
          terms.annualInterestRate ??
            decimalToSafeNumber(loan.annualInterestRate),
        ),
        interestCalculationMethod: null,
        amortizationType: null,
        interestType: null,
        expectedDisbursementDate: iso(terms.expectedDisbursementDate),
        installmentCount: schedule.length,
      },
      repaymentSummary: {
        principal: amount,
        earlySettlementPolicy: (terms.earlySettlementPolicy ??
          null) as ContractTerms['earlySettlementPolicy'],
        grossPrincipal: Number(terms.grossPrincipal ?? amount),
        netDisbursementAmount: Number(
          terms.netDisbursementAmount ?? amount - platformFee,
        ),
        totalInterest,
        platformFee,
        totalFees: Number(terms.totalFees ?? platformFee),
        totalCost: Number(terms.totalCost ?? totalInterest + platformFee),
        totalRepayment,
      },
      repaymentSchedule: schedule.map(
        (row: Record<string, any>, index: number) => ({
          installmentNumber: Number(row.installmentNumber ?? index + 1),
          dueDate: iso(row.dueDate),
          principal: Number(row.principal ?? 0),
          interest: Number(row.interest ?? 0),
          fee: Number(row.fee ?? 0),
          total: Number(row.total ?? 0),
        }),
      ),
      supportingDocuments: [],
      signature: {
        status: 'ACTIVE',
        method: offer.signatureMethod,
        signatureImage: offer.signatureObjectKey
          ? Buffer.from(
              (
                await this.storage.readLoanContractSignature(
                  offer.signatureObjectKey,
                )
              ).body,
            )
          : null,
        signer: String(identity.fullName ?? loan.borrowerId),
        signedAt: iso(borrowerAcceptance.signedAt),
        transactionReference: borrowerAcceptance.verificationReference,
        environment: null,
        certificateStatus: offer.smartCaCertificateStatus,
      },
      finalAgreement: {
        finalizedAt: finalizedAt.toISOString(),
        borrowerAcceptance: {
          ...borrowerAcceptance,
          signedAt: borrowerAcceptance.signedAt.toISOString(),
        },
        lenders: await Promise.all(
          lenders.map(async (lender) => ({
            ...lender,
            acceptedAt: lender.acceptedAt.toISOString(),
            signatureImage: lender.signatureObjectKey
              ? Buffer.from(
                  (
                    await this.storage.readLoanContractSignature(
                      lender.signatureObjectKey,
                    )
                  ).body,
                )
              : null,
          })),
        ),
      },
      integrity: {
        documentHash: null,
        hashAlgorithm: 'SHA-256',
        previewFingerprint: String(terms.previewFingerprint ?? ''),
      },
    };
  }

  async buildApplicationSignedDocumentData(
    contract: Contract,
  ): Promise<LoanApplicationDocumentData> {
    const terms = contract.termsSnapshot ?? {};
    const identity = contract.identitySnapshot ?? {};
    const schedule = Array.isArray(terms.repaymentSchedule)
      ? terms.repaymentSchedule
      : [];
    const amount = Number(terms.amount ?? 0);
    const platformFee = Number(terms.platformFee ?? 0);
    const totalInterest = Number(terms.totalInterest ?? 0);
    return {
      contractId: contract.id,
      loanId: contract.loanId ?? '',
      version: contract.version,
      // The immutable signed representation is dated at the commit point,
      // not when the unsigned offer happened to be generated.
      generatedAt: contract.signedAt ?? contract.generatedAt ?? new Date(),
      borrower: {
        borrowerId: contract.userId,
        fullName: String(identity.fullName ?? contract.userId),
        dateOfBirth: iso(identity.dateOfBirth),
        citizenIdMasked: identity.citizenIdMasked ?? null,
        phoneNumber: identity.phoneNumber ?? null,
        email: null,
        address: identity.permanentAddress ?? null,
        ekycStatus: null,
      },
      loan: {
        productId:
          terms.loanProductId == null ? null : Number(terms.loanProductId),
        productName: null,
        productShortName: null,
        purposeCategory: null,
        purpose: String(terms.purpose ?? ''),
        amount,
        currency: String(terms.currency ?? 'VND'),
        termMonths: Number(terms.termMonths ?? 0),
        requestedInterestRatePerPeriod: null,
        annualInterestRate: Number(terms.annualInterestRate ?? 0),
        interestCalculationMethod: null,
        amortizationType: null,
        interestType: null,
        expectedDisbursementDate: iso(terms.expectedDisbursementDate),
        installmentCount: schedule.length,
      },
      repaymentSummary: {
        earlySettlementPolicy: (terms.earlySettlementPolicy ??
          null) as ContractTerms['earlySettlementPolicy'],
        principal: amount,
        grossPrincipal: Number(terms.grossPrincipal ?? amount),
        netDisbursementAmount: Number(
          terms.netDisbursementAmount ?? amount - platformFee,
        ),
        totalInterest,
        platformFee,
        totalFees: Number(terms.totalFees ?? platformFee),
        totalCost: Number(terms.totalCost ?? totalInterest + platformFee),
        totalRepayment: Number(
          terms.totalRepayment ?? amount + totalInterest + platformFee,
        ),
      },
      repaymentSchedule: schedule.map(
        (row: Record<string, any>, index: number) => ({
          installmentNumber: Number(row.installmentNumber ?? index + 1),
          dueDate: iso(row.dueDate),
          principal: Number(row.principal ?? 0),
          interest: Number(row.interest ?? 0),
          fee: Number(row.fee ?? 0),
          total: Number(row.total ?? 0),
        }),
      ),
      supportingDocuments: [],
      signature: {
        status: contract.status === 'ACTIVE' ? 'ACTIVE' : 'PENDING',
        method: contract.signatureMethod,
        signatureImage: contract.signatureObjectKey
          ? Buffer.from(
              (
                await this.storage.readLoanContractSignature(
                  contract.signatureObjectKey,
                )
              ).body,
            )
          : null,
        signer: contract.signedByUserId ?? null,
        signedAt: iso(contract.signedAt),
        transactionReference:
          contract.smartCaProviderTransactionId ??
          contract.smartCaTransactionId ??
          (contract.signatureMethod ? contract.id : null),
        environment: null,
        certificateStatus: contract.smartCaCertificateStatus,
      },
      integrity: {
        documentHash: contract.documentHash,
        hashAlgorithm: 'SHA-256',
        previewFingerprint:
          contract.previewFingerprint ?? String(terms.previewFingerprint ?? ''),
      },
    };
  }

  async loadApplicationContext(
    userId: string,
    loanId: string,
    signingFlow = false,
  ) {
    const loan = await this.findOwnedLoan(userId, loanId);
    if (
      signingFlow
        ? loan.contractFlowVersion !== 2 ||
          !['APPLICATION', 'FUNDED'].includes(loan.status)
        : loan.contractFlowVersion === 2 ||
          loan.status !== 'APPLICATION' ||
          !['DRAFT', 'SIGNATURE', 'RECEIVED'].includes(
            loan.applicationStep ?? '',
          )
    )
      throw new AppException(ErrorCode.LOAN_CONTRACT_NOT_READY);
    const [user, ekyc, products, supportingDocuments] = await Promise.all([
      this.users.findOne({ id: userId }).exec(),
      this.ekycProfiles.findOne({ userId, status: 'APPROVED' }).exec(),
      this.loanService
        .listProducts(userId)
        .catch((): LoanProductResponse[] => []),
      this.supportingDocuments
        .find({ loanId: loan.id, borrowerId: userId, status: 'UPLOADED' })
        .sort({ uploadedAt: 1, createdAt: 1 })
        .lean()
        .exec(),
    ]);
    if (!user || !ekyc) throw new AppException(ErrorCode.EKYC_NOT_APPROVED);
    if (
      loan.amount == null ||
      loan.termMonths == null ||
      loan.annualInterestRate == null ||
      loan.acceptedInterestRatePerPeriod == null ||
      loan.loanProductId == null
    ) {
      throw new AppException(ErrorCode.LOAN_CONTRACT_INPUT_INCOMPLETE);
    }
    let preview =
      loan.draftRepaymentPreview ?? loan.acceptedRepaymentPreview ?? null;
    if (!preview || typeof preview !== 'object') {
      if (loan.status !== 'APPLICATION' || loan.applicationStep !== 'DRAFT') {
        throw new AppException(ErrorCode.LOAN_CONTRACT_INPUT_INCOMPLETE);
      }
      try {
        // Older DRAFT records predate draftRepaymentPreview. Rebuild the
        // preview through LoanService's canonical Fineract path, then persist
        // it so subsequent generation requests are idempotent.
        preview = (await this.loanService.previewRepayment(
          userId,
          loan.id,
        )) as unknown as Record<string, unknown>;
        await this.loans
          .findOneAndUpdate(
            {
              id: loan.id,
              borrowerId: userId,
              status: 'APPLICATION',
              applicationStep: { $in: ['DRAFT', 'SIGNATURE', 'RECEIVED'] },
            },
            {
              $set: {
                draftRepaymentPreview: {
                  ...preview,
                  currency: loan.currency ?? 'VND',
                },
              },
            },
          )
          .exec();
      } catch (error: unknown) {
        if (error instanceof AppException) throw error;
        throw new AppException(ErrorCode.LOAN_CONTRACT_INPUT_INCOMPLETE, {
          cause: error,
        });
      }
    }
    const data = preview;
    const installments = Array.isArray(data.installments)
      ? data.installments
      : [];
    const product = products.find(
      (item) => String(item.id) === String(loan.loanProductId),
    );
    const identity: ContractIdentity = {
      fullName: ekyc.fullName ?? user.fullName,
      dateOfBirth: iso(ekyc.dateOfBirth ?? user.dateOfBirth),
      phoneNumber: user.phoneNumber ?? null,
      citizenIdMasked: ekyc.citizenIdMasked ?? null,
    };
    const terms: ContractTerms = {
      amount: decimalToSafeNumber(loan.amount),
      annualInterestRate: decimalToSafeNumber(loan.annualInterestRate),
      grossPrincipal: Number(data.grossPrincipal ?? loan.amount.toString()),
      netDisbursementAmount: Number(
        data.netDisbursementAmount ??
          decimalToSafeNumber(loan.amount) - Number(data.platformFee ?? 0),
      ),
      currency: String(data.currency ?? loan.currency ?? 'VND'),
      expectedDisbursementDate: iso(loan.expectedDisbursementDate),
      platformFee: Number(data.platformFee ?? 0),
      platformFeeSnapshot: (data.platformFeeSnapshot ?? {}) as Record<
        string,
        unknown
      >,
      earlySettlementPolicy: (data.earlySettlementPolicy ??
        loan.earlySettlementPolicySnapshot ??
        null) as ContractTerms['earlySettlementPolicy'],
      platformFeeBreakdown: (data.platformFeeBreakdown ?? {}) as Record<
        string,
        unknown
      >,
      totalFees: Number(data.totalFees ?? data.platformFee ?? 0),
      totalCost: Number(
        data.totalCost ??
          Number(data.totalInterest ?? 0) + Number(data.platformFee ?? 0),
      ),
      previewFingerprint: String(data.previewFingerprint ?? ''),
      purpose: loan.purpose ?? '',
      repaymentSchedule: installments.map((item, index) => {
        const row = item as Record<string, unknown>;
        return {
          installmentNumber: Number(row.installmentNumber ?? index + 1),
          dueDate: iso(row.dueDate),
          principal: Number(row.principal ?? 0),
          interest: Number(row.interest ?? 0),
          total: Number(row.total ?? 0),
        };
      }),
      termMonths: loan.termMonths,
      totalInterest: Number(data.totalInterest ?? 0),
      totalRepayment: Number(data.totalRepayment ?? 0),
    };
    if (!terms.previewFingerprint || !Number.isFinite(terms.totalRepayment)) {
      throw new AppException(ErrorCode.LOAN_CONTRACT_INPUT_INCOMPLETE);
    }
    const documentContext = {
      identity,
      borrowerId: userId,
      email: user.email ?? null,
      address: ekyc.currentAddress ?? ekyc.permanentAddress ?? null,
      ekycStatus: ekyc.status ?? null,
      loan: {
        productId: product?.id ?? loan.loanProductId ?? null,
        productName: product?.name ?? null,
        productShortName: product?.shortName ?? null,
        purposeCategory: product?.purposeCategory ?? null,
        purpose: loan.purpose ?? '',
        amount: terms.amount,
        currency: terms.currency,
        termMonths: terms.termMonths,
        requestedInterestRatePerPeriod:
          loan.acceptedInterestRatePerPeriod == null
            ? null
            : decimalToSafeNumber(loan.acceptedInterestRatePerPeriod),
        annualInterestRate: terms.annualInterestRate,
        interestCalculationMethod:
          loan.productInterestType ?? product?.interestType ?? null,
        amortizationType:
          loan.productAmortizationType ?? product?.amortizationType ?? null,
        interestType: loan.productInterestType ?? product?.interestType ?? null,
        expectedDisbursementDate: terms.expectedDisbursementDate,
        installmentCount: terms.repaymentSchedule.length,
      },
      repaymentSummary: {
        principal: terms.amount,
        earlySettlementPolicy: terms.earlySettlementPolicy,
        grossPrincipal: terms.grossPrincipal,
        netDisbursementAmount: terms.netDisbursementAmount,
        totalInterest: terms.totalInterest,
        platformFee: terms.platformFee,
        totalFees: terms.totalFees,
        totalCost: terms.totalCost,
        totalRepayment: terms.totalRepayment,
      },
      repaymentSchedule: terms.repaymentSchedule.map((row) => ({
        ...row,
        fee: 0,
      })),
      supportingDocuments: supportingDocuments.map((document) => ({
        originalFileName: document.originalFileName,
        mimeType: document.mimeType,
        uploadedAt: iso(document.uploadedAt),
      })),
      previewFingerprint: terms.previewFingerprint,
    };
    return { identity, loan, terms, documentContext };
  }

  async findOwnedLoan(userId: string, loanId: string) {
    const loan = await borrowerLoanQuery(this.loans, loanId, userId).exec();
    if (!loan) throw new AppException(ErrorCode.LOAN_NOT_FOUND);
    return loan;
  }
}
