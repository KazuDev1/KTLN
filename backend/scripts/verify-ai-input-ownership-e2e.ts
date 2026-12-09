import { randomUUID } from 'node:crypto';
import { NestFactory } from '@nestjs/core';
import { getModelToken } from '@nestjs/mongoose';
import { ConfigService } from '@nestjs/config';
import type { Model } from 'mongoose';
import { AppModule } from '@app/app.module';
import { LoanService } from '@modules/loan/loan.service';
import { Loan } from '@modules/loan/schemas/loan.schema';
import { User } from '@modules/users/schemas/user.schema';
import { BorrowerProfile } from '@modules/borrower/schemas/borrower-profile.schema';
import { EkycProfile } from '@modules/ekyc/schemas/ekyc-profile.schema';
import { toDecimal128 } from '@common/utils/decimal.util';

function assertSafeLocalMongo(uri: string | undefined): asserts uri is string {
  if (!uri || !/^mongodb:\/\/(?:127\.0\.0\.1|localhost)(?::\d+)?(?:\/|$)/i.test(uri)) {
    throw new Error('This verifier only permits a direct localhost MongoDB URI.');
  }
}

async function main() {
  const app = await NestFactory.createApplicationContext(AppModule, {
    logger: ['error', 'warn'],
  });
  const config = app.get(ConfigService);
  assertSafeLocalMongo(config.get<string>('database.uri'));
  if (config.get<string>('integrations.creditScoringProvider') !== 'http') {
    throw new Error('Set CREDIT_SCORING_PROVIDER=http before running this verifier.');
  }

  const loans = app.get<Model<Loan>>(getModelToken(Loan.name));
  const users = app.get<Model<User>>(getModelToken(User.name));
  const profiles = app.get<Model<BorrowerProfile>>(
    getModelToken(BorrowerProfile.name),
  );
  const ekycProfiles = app.get<Model<EkycProfile>>(
    getModelToken(EkycProfile.name),
  );
  const loanService = app.get(LoanService);
  const borrowerId = `ai-input-e2e-${randomUUID()}`;
  const phoneNumber = `+849${Date.now().toString().slice(-8)}`;
  let loanId: string | undefined;

  try {
    const dateOfBirth = new Date('1990-05-12T00:00:00.000Z');
    await users.create({
      dateOfBirth,
      ekycStatus: 'APPROVED',
      enabled: true,
      fullName: 'AI input ownership verifier',
      id: borrowerId,
      phoneNumber,
      primaryRole: 'BORROWER',
      roles: ['BORROWER'],
      status: 'ACTIVE',
    });
    await ekycProfiles.create({
      approvedAt: new Date(),
      dateOfBirth,
      provider: 'local_e2e',
      status: 'APPROVED',
      userId: borrowerId,
    });
    await profiles.create({
      employmentLengthYears: 3,
      // Deliberately prove that an old self-declared value cannot change the
      // policy-v2 default feature sent to XGBoost.
      hasPriorDefault: true,
      homeOwnership: 'RENT',
      monthlyIncome: toDecimal128(15_000_000),
      userId: borrowerId,
    });
    const loan = await loans.create({
      amount: toDecimal128(10_000_000),
      annualInterestRate: toDecimal128(18),
      borrowerId,
      loanIntent: 'PERSONAL',
      loanProductId: 1,
      outstandingPrincipal: toDecimal128(10_000_000),
      status: 'APPLICATION',
      applicationStep: 'RECEIVED',
      termMonths: 12,
    });
    loanId = String(loan._id);

    await loanService.executeAiScoring(loanId);
    const scored = await loans
      .findById(loanId)
      .select('+aiInputHash +aiInputSnapshot')
      .lean()
      .exec();
    const snapshot = scored?.aiInputSnapshot;
    const features = snapshot?.features;
    if (
      scored?.aiScoringStatus !== 'COMPLETED' ||
      !scored.aiInputHash ||
      snapshot?.policyVersion !== 'loan-risk-input-v2' ||
      features?.cb_person_default_on_file?.value !== 'N' ||
      features?.cb_person_default_on_file?.source !== 'SYSTEM_ASSUMPTION' ||
      features?.cb_person_cred_hist_length?.value !== 2 ||
      features?.cb_person_cred_hist_length?.source !== 'MODEL_MINIMUM_FALLBACK' ||
      features?.loan_percent_income?.value !== 10_000_000 / (15_000_000 * 12) ||
      features?.person_age?.value !== 36 ||
      features?.person_age?.source !== 'EKYC_VERIFIED_DOB' ||
      features?.person_income?.value !== 15_000_000 ||
      features?.person_income?.source !== 'USER_DECLARED' ||
      features?.person_home_ownership?.value !== 'RENT' ||
      features?.person_emp_length?.value !== 3 ||
      features?.loan_intent?.value !== 'PERSONAL' ||
      features?.loan_amnt?.value !== 10_000_000 ||
      features?.loan_int_rate?.value !== 18 ||
      Object.hasOwn(scored, 'loanPercentIncome')
    ) {
      throw new Error('AI scoring completed without the expected policy-v2 snapshot.');
    }

    console.log(JSON.stringify({
      aiModelVersion: scored.aiModelVersion,
      aiRiskLevel: scored.aiRiskLevel,
      aiScoringStatus: scored.aiScoringStatus,
      age: features.person_age.value,
      employmentLength: features.person_emp_length.value,
      historySource: features.cb_person_cred_hist_length.source,
      historyYears: features.cb_person_cred_hist_length.value,
      homeOwnership: features.person_home_ownership.value,
      income: features.person_income.value,
      inputHashPersisted: Boolean(scored.aiInputHash),
      interestRate: features.loan_int_rate.value,
      loanAmount: features.loan_amnt.value,
      loanIntent: features.loan_intent.value,
      policyVersion: snapshot.policyVersion,
      priorDefault: features.cb_person_default_on_file.value,
      priorDefaultSource: features.cb_person_default_on_file.source,
      ratio: features.loan_percent_income.value,
      ratioSource: features.loan_percent_income.source,
    }));
  } finally {
    if (loanId) await loans.deleteOne({ _id: loanId });
    await Promise.all([
      profiles.deleteOne({ userId: borrowerId }),
      ekycProfiles.deleteOne({ userId: borrowerId }),
      users.deleteOne({ id: borrowerId }),
    ]);
    await app.close();
  }
}

void main();
