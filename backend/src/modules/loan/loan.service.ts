import { Injectable, NotFoundException } from '@nestjs/common';
import { InjectModel } from '@nestjs/mongoose';
import { Model } from 'mongoose';
import { decimalToSafeNumber, toDecimal128 } from '@common/utils/decimal.util';
import { Loan } from './schemas/loan.schema';
import { CreateLoanDto } from './dto/create-loan.dto';
import { ReducingBalanceService } from './reducing-balance.service';
import { LoanEligibilityResponse } from './dto/loan-eligibility.dto';
import { LoanProductResponse } from './dto/loan-product.dto';
import { User } from '@modules/users/schemas/user.schema';
import { BorrowerProfile } from '../borrower/schemas/borrower-profile.schema';
import { FineractService } from '@modules/fineract/fineract.service';

@Injectable()
export class LoanService {
  constructor(
    @InjectModel(Loan.name) private readonly loans: Model<Loan>,
    @InjectModel(User.name) private readonly users: Model<User>,
    @InjectModel(BorrowerProfile.name) private readonly borrowerProfiles: Model<BorrowerProfile>,
    private readonly reducingBalance: ReducingBalanceService,
    private readonly fineract: FineractService,
  ) { }

  create(borrowerId: string, input: CreateLoanDto) {
    const amount = toDecimal128(input.amount);
    return this.loans.create({
      amount,
      annualInterestRate: toDecimal128(0, 4),
      borrowerId,
      outstandingPrincipal: amount,
      purpose: input.purpose.trim(),
      status: 'SUBMITTED',
      submittedAt: new Date(),
      termMonths: input.termMonths,
    });
  }

  async checkEligibility(borrowerId: string): Promise<LoanEligibilityResponse> {
    const reasons: string[] = [];

    const user = await this.users.findOne({ id: borrowerId }).select('+transactionPinHash').lean().exec();
    if (!user) {
      throw new NotFoundException({
        error: 'USER_NOT_FOUND',
        message: 'User was not found',
      });
    }

    if (!user.roles.includes('BORROWER')) {
      reasons.push('NOT_BORROWER');
    }

    if (user.status !== 'ACTIVE') {
      reasons.push('ACCOUNT_NOT_ACTIVE');
    }

    if (user.ekycStatus !== 'APPROVED') {
      reasons.push('EKYC_NOT_VERIFIED');
    }

    if (!user.transactionPinHash) {
      reasons.push('TRANSACTION_PIN_NOT_CONFIGURED');
    }

    const profile = await this.borrowerProfiles.findOne({ userId: borrowerId }).lean().exec();

    // Debt Group 3+ / Severe current delinquency
    if (!profile || profile.debtGroup === null || profile.debtGroup === undefined) {
      reasons.push('RISK_DATA_UNAVAILABLE');
    } else if (profile.debtGroup >= 3) {
      reasons.push('SEVERE_DELINQUENCY');
    }

    if (!profile || profile.creditScore === null || profile.creditScore === undefined) {
      reasons.push('CREDIT_SCORE_UNAVAILABLE');
    } else if (profile.creditScore < 322) {
      reasons.push('CREDIT_SCORE_TOO_LOW');
    }

    return {
      eligible: reasons.length === 0,
      reasons,
    };
  }

  async listProducts(borrowerId: string): Promise<LoanProductResponse[]> {
    const eligibility = await this.checkEligibility(borrowerId);
    if (!eligibility.eligible) {
      // Return empty products if borrower is not eligible. 
      // This protects the backend from exposing financial configs to ineligible users.
      return [];
    }

    try {
      const fineractProducts = await this.fineract.listLoanProducts();
      return fineractProducts.map(p => ({
        id: p.id,
        name: p.name,
        shortName: p.shortName,
        description: p.description,
        currency: p.currency,
        principal: {
          default: p.principal,
          min: p.minPrincipal,
          max: p.maxPrincipal,
        },
        term: {
          default: p.numberOfRepayments,
          min: p.minNumberOfRepayments,
          max: p.maxNumberOfRepayments,
        },
        termFrequencyType: p.repaymentFrequencyType.value,
        interest: {
          default: p.interestRatePerPeriod,
          min: p.minInterestRatePerPeriod,
          max: p.maxInterestRatePerPeriod,
        },
        interestFrequencyType: p.interestRateFrequencyType.value,
        amortizationType: p.amortizationType.value,
        interestType: p.interestType.value,
      }));
    } catch (error: any) {
      // Map Fineract errors properly as requested
      // Wait, fineractService already throws ServiceUnavailableException
      throw error;
    }
  }

  listMine(borrowerId: string) {
    return this.loans.find({ borrowerId }).sort({ createdAt: -1 }).exec();
  }

  marketplace() {
    return this.loans
      .find({ status: { $in: ['APPROVED', 'FUNDING'] } })
      .select(
        'amount annualInterestRate fundedAmount id purpose status termMonths -_id',
      )
      .sort({ createdAt: -1 })
      .exec();
  }

  async scheduleForBorrower(borrowerId: string, loanId: string) {
    const loan = await this.loans.findOne({ borrowerId, id: loanId }).exec();
    if (!loan) {
      throw new NotFoundException({
        error: 'LOAN_NOT_FOUND',
        message: 'Loan was not found',
      });
    }
    return this.reducingBalance.calculate(
      decimalToSafeNumber(loan.amount),
      decimalToSafeNumber(loan.annualInterestRate),
      loan.termMonths,
      loan.approvedAt ?? loan.createdAt,
    );
  }
}
