import 'dotenv/config';
import { createConnection, Model, Types } from 'mongoose';
import { Pbkdf2PasswordHasher } from '../src/common/utils/pbkdf2-password-hasher.service';
import { encryptAes256Gcm } from '../src/common/utils/aes-256-gcm';
import { generateTotpSecret } from '../src/common/utils/totp';
import { generateCanonicalId, generateReferenceCode } from '../src/common/utils/id-generator';

import { User, UserSchema } from '../src/modules/users/schemas/user.schema';
import { InvestorProfile, InvestorProfileSchema } from '../src/modules/investor/schemas/investor-profile.schema';
import { BorrowerProfile, BorrowerProfileSchema } from '../src/modules/borrower/schemas/borrower-profile.schema';
import { P2pDevelopmentCredential, P2pDevelopmentCredentialSchema } from '../src/modules/auth/schemas/p2p-development-credential.schema';
import { EkycProfile, EkycProfileSchema } from '../src/modules/ekyc/schemas/ekyc-profile.schema';
import { SmartOtpCredential, SmartOtpCredentialSchema } from '../src/modules/auth/schemas/smart-otp-credential.schema';
import { SavingsAccount, SavingsAccountSchema } from '../src/modules/fineract/schemas/savings-account.schema';
import { Loan, LoanSchema } from '../src/modules/loan/schemas/loan.schema';
import { Contract, ContractSchema } from '../src/modules/contract/schemas/contract.schema';

const TEST_CONFIG = {
  investorPhone: '+84900000020',
  investorPhoneRaw: '0900000020',
  investorPassword: 'TestClient123@',
  investorName: 'Test Investor',
  investorEmail: 'test.investor.20@p2p.local',
  investorPin: '123456',

  borrowerPhone: '+84900000002',
  borrowerEmail: 'borrower@p2p.local',
  borrowerName: 'Nguyễn Văn Người Vay',

  testLoanId: 'loan_01m1dfmz6j9f4mvh9k7cln0020',
  testLoanRef: 'LN-260901-TEST20',
  testLoanAmount: 50_000_000,
  testLoanInterestRate: 15.0,
  testLoanTermMonths: 12,
};

function requireMongoUri(): string {
  let uri = process.env.MONGODB_URI;
  if (!uri) throw new Error('MONGODB_URI is required in environment');
  if (!uri.includes('directConnection=true')) {
    uri += (uri.includes('?') ? '&' : '?') + 'directConnection=true';
  }
  return uri;
}

async function seedTestInvestor() {
  console.log('====================================================');
  console.log('🚀 SEEDING TEST INVESTOR FOR LOCAL / DEV ENVIRONMENT');
  console.log('====================================================');

  const connection = await createConnection(requireMongoUri(), {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
    serverSelectionTimeoutMS: 10_000,
  }).asPromise();

  try {
    const hasher = new Pbkdf2PasswordHasher();
    const encryptionKey =
      process.env.SMART_OTP_ENCRYPTION_KEY ||
      'dnZud6kOivxdRqKv7i+r5F7iUmfTxWvkOz9ve6e/NfY=';

    // Model registrations
    const users = connection.model<User>(User.name, UserSchema);
    const investorProfiles = connection.model<InvestorProfile>(InvestorProfile.name, InvestorProfileSchema);
    const borrowerProfiles = connection.model<BorrowerProfile>(BorrowerProfile.name, BorrowerProfileSchema);
    const credentials = connection.model<P2pDevelopmentCredential>(P2pDevelopmentCredential.name, P2pDevelopmentCredentialSchema);
    const ekycProfiles = connection.model<EkycProfile>(EkycProfile.name, EkycProfileSchema);
    const smartOtpCredentials = connection.model<SmartOtpCredential>(SmartOtpCredential.name, SmartOtpCredentialSchema);
    const savingsAccounts = connection.model<SavingsAccount>(SavingsAccount.name, SavingsAccountSchema);
    const loans = connection.model<Loan>(Loan.name, LoanSchema);
    const contracts = connection.model<Contract>(Contract.name, ContractSchema);

    // -------------------------------------------------------------
    // 1. Ensure / Seed Investor User
    // -------------------------------------------------------------
    console.log(`\n[1/6] Setting up Investor User (${TEST_CONFIG.investorPhoneRaw})...`);
    const passwordHash = await hasher.hash(TEST_CONFIG.investorPassword);
    const pinHash = await hasher.hash(TEST_CONFIG.investorPin);

    let investor = await users.findOne({
      $or: [
        { phoneNumber: TEST_CONFIG.investorPhone },
        { phoneNumber: TEST_CONFIG.investorPhoneRaw },
        { email: TEST_CONFIG.investorEmail },
      ],
    });

    if (!investor) {
      investor = await users.create({
        id: generateCanonicalId('usr'),
        phoneNumber: TEST_CONFIG.investorPhone,
        email: TEST_CONFIG.investorEmail,
        fullName: TEST_CONFIG.investorName,
        username: 'investor20',
        primaryRole: 'INVESTOR',
        roles: ['INVESTOR'],
        status: 'ACTIVE',
        ekycStatus: 'APPROVED',
        phoneVerified: true,
        emailVerified: true,
        enabled: true,
        transactionPinHash: pinHash,
      });
      console.log(`   ✅ Created Investor user ID: ${investor.id}`);
    } else {
      investor = await users.findOneAndUpdate(
        { id: investor.id },
        {
          $set: {
            phoneNumber: TEST_CONFIG.investorPhone,
            email: TEST_CONFIG.investorEmail,
            fullName: TEST_CONFIG.investorName,
            username: 'investor20',
            primaryRole: 'INVESTOR',
            roles: ['INVESTOR'],
            status: 'ACTIVE',
            ekycStatus: 'APPROVED',
            phoneVerified: true,
            emailVerified: true,
            enabled: true,
            transactionPinHash: pinHash,
          },
        },
        { returnDocument: 'after' },
      ).exec();
      console.log(`   ✅ Updated existing Investor user ID: ${investor!.id}`);
    }

    const investorId = investor!.id;

    // -------------------------------------------------------------
    // 2. Setup Investor Password Credential
    // -------------------------------------------------------------
    await credentials.updateOne(
      { userId: investorId },
      { $set: { userId: investorId, passwordHash } },
      { upsert: true },
    );
    console.log(`   ✅ Password credential configured for phone: ${TEST_CONFIG.investorPhoneRaw}`);

    // -------------------------------------------------------------
    // 3. Setup Investor Profile
    // -------------------------------------------------------------
    console.log(`\n[2/6] Setting up Investor Profile...`);
    await investorProfiles.updateOne(
      { userId: investorId },
      {
        $set: {
          userId: investorId,
          bankAccount: '999988887777',
          bankName: 'MBBank',
          bankVerifiedAt: new Date(),
          riskTolerance: 'MODERATE',
          investmentTier: 'PREMIUM',
          riskAssessmentAt: new Date(),
        },
        $setOnInsert: {
          id: generateCanonicalId('invp'),
        },
      },
      { upsert: true },
    );
    console.log(`   ✅ Investor profile active with verified bank account`);

    // -------------------------------------------------------------
    // 4. Setup eKYC Approved Profile
    // -------------------------------------------------------------
    console.log(`\n[3/6] Setting up eKYC Approved record...`);
    await ekycProfiles.updateOne(
      { userId: investorId },
      {
        $set: {
          userId: investorId,
          provider: 'development',
          status: 'APPROVED',
          fullName: TEST_CONFIG.investorName,
          citizenIdMasked: '079090000020',
          citizenIdHash: await hasher.hash('079090000020'),
          documentType: 'NATIONAL_ID',
          nationality: 'VIETNAMESE',
          permanentAddress: '123 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh',
          currentAddress: '123 Nguyễn Huệ, Quận 1, TP. Hồ Chí Minh',
          gender: 'MALE',
          livenessResult: true,
          faceMatchScore: Types.Decimal128.fromString('0.98'),
          submittedAt: new Date(),
          approvedAt: new Date(),
          consentAcceptedAt: new Date(),
        },
        $setOnInsert: {
          id: generateCanonicalId('ekyc'),
          publicId: generateCanonicalId('ekyc'),
        },
      },
      { upsert: true },
    );
    console.log(`   ✅ eKYC profile marked APPROVED`);

    // -------------------------------------------------------------
    // 5. Setup Smart OTP Credential
    // -------------------------------------------------------------
    console.log(`\n[4/6] Setting up Smart OTP credential...`);
    const totpSecret = generateTotpSecret();
    const secretEncrypted = encryptAes256Gcm(totpSecret, encryptionKey);
    await smartOtpCredentials.updateOne(
      { userId: investorId },
      {
        $set: {
          userId: investorId,
          secretEncrypted,
          status: 'ACTIVE',
          algorithm: 'SHA1',
          digits: 6,
          period: 30,
          activatedAt: new Date(),
          lastVerifiedAt: new Date(),
          failedAttempts: 0,
          lockedUntil: null,
        },
        $setOnInsert: {
          id: generateCanonicalId('sotp'),
        },
      },
      { upsert: true },
    );
    console.log(`   ✅ Smart OTP credential active`);

    await savingsAccounts.deleteMany({
      $or: [{ userId: investorId }, { fineractSavingsAccountId: '1' }],
    });
    await savingsAccounts.create({
      id: generateCanonicalId('sacc'),
      userId: investorId,
      fineractClientId: '2',
      fineractSavingsAccountId: '1',
      fineractProductId: '1',
      accountNo: '000000001',
      status: 'ACTIVE',
      bankCode: 'HDB_SIM',
      bankName: 'HD Bank',
      currency: 'VND',
      isDefault: true,
      provider: 'FINERACT_SIMULATION',
      activatedAt: new Date(),
    });
    console.log(`   ✅ Default investment wallet mapping ready (HD Bank)`);

    // Ensure Fineract account 1 is funded with 500M VND if Fineract is reachable
    try {
      const fineractBase = (process.env.FINERACT_BASE_URL || 'http://127.0.0.1:8082/fineract-provider/api/v1').replace(/\/$/, '');
      const fineractTenant = process.env.FINERACT_TENANT_ID || 'default';
      const authHeader = 'Basic ' + Buffer.from(`${process.env.FINERACT_USERNAME || 'mifos'}:${process.env.FINERACT_PASSWORD || 'password'}`).toString('base64');
      const headers = {
        Authorization: authHeader,
        'Content-Type': 'application/json',
        'Fineract-Platform-TenantId': fineractTenant,
      };

      const accRes = await fetch(`${fineractBase}/savingsaccounts/1?tenantIdentifier=${encodeURIComponent(fineractTenant)}`, { headers });
      if (accRes.ok) {
        const accData = (await accRes.json()) as any;
        const available = accData?.summary?.availableBalance ?? 0;
        const targetAmount = 500_000_000;
        if (available < targetAmount) {
          const needed = targetAmount - available;
          const dateStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'long', year: 'numeric' });
          await fetch(`${fineractBase}/savingsaccounts/1/transactions?command=deposit&tenantIdentifier=${encodeURIComponent(fineractTenant)}`, {
            method: 'POST',
            headers,
            body: JSON.stringify({
              dateFormat: 'dd MMMM yyyy',
              locale: 'en',
              transactionDate: dateStr,
              transactionAmount: needed,
              paymentTypeId: 1,
            }),
          });
          console.log(`   ✅ Funded Fineract savings account #1 with ${needed.toLocaleString('vi-VN')} VND (New balance: ${targetAmount.toLocaleString('vi-VN')} VND)`);
        } else {
          console.log(`   ✅ Fineract savings account #1 already has ${available.toLocaleString('vi-VN')} VND`);
        }
      }
    } catch {
      // Fineract may be offline during dry offline seeding
    }

    // -------------------------------------------------------------
    // 7. Ensure Separate Borrower and Active Test Loan for Marketplace
    // -------------------------------------------------------------
    console.log(`\n[6/6] Ensuring Test Loan in Marketplace (status: FUNDING)...`);

    // Ensure a distinct Borrower exists (borrower != investor)
    let borrower = await users.findOne({ phoneNumber: TEST_CONFIG.borrowerPhone });
    if (!borrower) {
      borrower = await users.create({
        id: generateCanonicalId('usr'),
        phoneNumber: TEST_CONFIG.borrowerPhone,
        email: TEST_CONFIG.borrowerEmail,
        fullName: TEST_CONFIG.borrowerName,
        username: 'borrower',
        primaryRole: 'BORROWER',
        roles: ['BORROWER'],
        status: 'ACTIVE',
        ekycStatus: 'APPROVED',
        phoneVerified: true,
        emailVerified: true,
        enabled: true,
      });
      await borrowerProfiles.updateOne(
        { userId: borrower.id },
        { $setOnInsert: { id: generateCanonicalId('brwp'), userId: borrower.id } },
        { upsert: true },
      );
    }

    const borrowerId = borrower.id;
    const loanAmountDec = Types.Decimal128.fromString(`${TEST_CONFIG.testLoanAmount}.00`);
    const fundedAmountDec = Types.Decimal128.fromString('0.00');
    const annualRateDec = Types.Decimal128.fromString(`${TEST_CONFIG.testLoanInterestRate}.00`);
    const periodRateDec = Types.Decimal128.fromString('1.25');

    // Create or Reset Marketplace Loan
    const existingLoan = await loans.findOne({ id: TEST_CONFIG.testLoanId });
    if (!existingLoan) {
      await loans.create({
        id: TEST_CONFIG.testLoanId,
        referenceCode: TEST_CONFIG.testLoanRef,
        borrowerId: borrowerId,
        amount: loanAmountDec,
        fundedAmount: fundedAmountDec,
        outstandingPrincipal: loanAmountDec,
        annualInterestRate: annualRateDec,
        acceptedInterestRatePerPeriod: periodRateDec,
        termMonths: TEST_CONFIG.testLoanTermMonths,
        loanProductId: 1,
        status: 'FUNDING',
        purpose: 'Vay vốn mở rộng kinh doanh phân phối thiết bị',
        loanIntent: 'VENTURE',
        aiRiskScore: 780,
        aiRiskLevel: 'LOW',
        aiProbabilityOfDefault: 0.015,
        aiRecommendation: 'APPROVE',
        expectedDisbursementDate: new Date(Date.now() + 7 * 86400000),
      });
      console.log(`   ✅ Created test loan '${TEST_CONFIG.testLoanRef}' (50M VND, 15%/yr, 12 months)`);
    } else {
      await loans.updateOne(
        { id: TEST_CONFIG.testLoanId },
        {
          $set: {
            borrowerId: borrowerId,
            status: 'FUNDING',
            amount: loanAmountDec,
            fundedAmount: fundedAmountDec,
            outstandingPrincipal: loanAmountDec,
            annualInterestRate: annualRateDec,
            acceptedInterestRatePerPeriod: periodRateDec,
            termMonths: TEST_CONFIG.testLoanTermMonths,
            loanProductId: 1,
            purpose: 'Vay vốn mở rộng kinh doanh phân phối thiết bị',
            loanIntent: 'VENTURE',
            aiRiskScore: 780,
            aiRiskLevel: 'LOW',
            aiProbabilityOfDefault: 0.015,
            aiRecommendation: 'APPROVE',
            expectedDisbursementDate: new Date(Date.now() + 7 * 86400000),
          },
        },
      );
      console.log(`   ✅ Reset test loan '${TEST_CONFIG.testLoanRef}' to FUNDING status (0/50M funded)`);
    }

    // Ensure Application Contract exists for this loan so investor can view review
    await contracts.updateOne(
      { loanId: TEST_CONFIG.testLoanId, scope: 'APPLICATION' },
      {
        $set: {
          loanId: TEST_CONFIG.testLoanId,
          userId: borrowerId,
          type: 'LOAN',
          scope: 'APPLICATION',
          status: 'ACTIVE',
          version: 1,
          documentHash: 'hash-test-contract-0020',
          documentObjectKey: 'contracts/test-loan-contract.pdf',
          documentMimeType: 'application/pdf',
          generatedAt: new Date(),
          signedAt: new Date(),
          signatureMethod: 'HANDWRITTEN',
        },
        $setOnInsert: {
          id: generateCanonicalId('ctr'),
          referenceCode: generateReferenceCode('HD'),
        },
      },
      { upsert: true },
    );

    const appContract = await contracts.findOne({ loanId: TEST_CONFIG.testLoanId, scope: 'APPLICATION' });
    if (appContract) {
      await loans.updateOne(
        { id: TEST_CONFIG.testLoanId },
        { $set: { currentApplicationContractId: appContract.id } },
      );
    }

    console.log(`   ✅ Loan application contract attached`);

    // -------------------------------------------------------------
    // 8. End-to-End Verification Check
    // -------------------------------------------------------------
    console.log('\n====================================================');
    console.log('🔍 RUNNING END-TO-END VERIFICATION');
    console.log('====================================================');

    const verifyUser = await users.findOne({ id: investorId }).select('+transactionPinHash');
    if (!verifyUser) throw new Error('[FAIL] Investor user not found in DB');
    console.log('[PASS] Investor user exists:', verifyUser.id);

    if (verifyUser.primaryRole !== 'INVESTOR' || !verifyUser.roles.includes('INVESTOR')) {
      throw new Error(`[FAIL] Expected role INVESTOR, got ${verifyUser.primaryRole}`);
    }
    console.log('[PASS] Role is INVESTOR');

    if (verifyUser.status !== 'ACTIVE') {
      throw new Error(`[FAIL] Expected status ACTIVE, got ${verifyUser.status}`);
    }
    console.log('[PASS] Account status is ACTIVE');

    if (verifyUser.ekycStatus !== 'APPROVED') {
      throw new Error(`[FAIL] Expected ekycStatus APPROVED, got ${verifyUser.ekycStatus}`);
    }
    console.log('[PASS] eKYC status is APPROVED');

    if (!verifyUser.transactionPinHash) {
      throw new Error('[FAIL] Transaction PIN hash is missing');
    }
    console.log('[PASS] Transaction PIN configured (123456)');

    const verifyOtp = await smartOtpCredentials.findOne({ userId: investorId });
    if (!verifyOtp || verifyOtp.status !== 'ACTIVE') {
      throw new Error('[FAIL] Smart OTP credential is not ACTIVE');
    }
    console.log('[PASS] Smart OTP credential is ACTIVE');

    const verifyWallet = await savingsAccounts.findOne({ userId: investorId, isDefault: true });
    if (!verifyWallet || verifyWallet.status !== 'ACTIVE') {
      throw new Error('[FAIL] Default wallet mapping not active');
    }
    console.log('[PASS] Payment source/wallet is ACTIVE');

    const verifyLoan = await loans.findOne({ id: TEST_CONFIG.testLoanId });
    if (!verifyLoan || verifyLoan.status !== 'FUNDING') {
      throw new Error('[FAIL] Test loan is not in FUNDING status');
    }
    if (verifyLoan.borrowerId === investorId) {
      throw new Error('[FAIL] Self-investment guard violation: loan borrower is investor');
    }
    console.log(`[PASS] Marketplace Loan available (${TEST_CONFIG.testLoanRef}, capacity: 50,000,000 VND)`);
    console.log('[PASS] Self-investment guard verified (borrower != investor)');

    console.log('\n====================================================');
    console.log('🎉 SEEDING COMPLETE & VERIFIED SUCCESSFULLY!');
    console.log('====================================================');
    console.log(`Phone:    ${TEST_CONFIG.investorPhoneRaw}`);
    console.log(`Password: ${TEST_CONFIG.investorPassword}`);
    console.log(`PIN:      ${TEST_CONFIG.investorPin}`);
    console.log('Role:     INVESTOR (eKYC APPROVED, canInvest = true)');
    console.log('====================================================');
  } finally {
    await connection.close();
  }
}

seedTestInvestor().catch((err) => {
  console.error('\n❌ SEEDING FAILED:', err);
  process.exit(1);
});
