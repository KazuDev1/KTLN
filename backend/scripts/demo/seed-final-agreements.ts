import 'dotenv/config';
import { createHash } from 'node:crypto';
import { ConfigService } from '@nestjs/config';
import { createConnection } from 'mongoose';
import { encodeCrockfordBase32 } from '../../src/common/utils/id-generator';
import { storageConfig } from '../../src/config/app.config';
import { ObjectStorageService } from '../../src/integrations/object-storage.service';
import { Contract, ContractSchema } from '../../src/modules/contract/schemas/contract.schema';
import type { LoanApplicationDocumentData } from '../../src/modules/contract/loan-application-document-data';
import { renderLoanApplicationContractPdf, sha256ContractPdf } from '../../src/modules/contract/loan-application-contract-pdf';
import { Investment, InvestmentSchema } from '../../src/modules/investment/schemas/investment.schema';
import { Loan, LoanSchema } from '../../src/modules/loan/schemas/loan.schema';
import { BlockchainService } from '../../src/modules/blockchain/blockchain.service';

const DEMO_CASE = 'DEMO-BORROWER-APPLICATION';
const SEED_SOURCE = 'pera-demo-customers-v1';
const FUNDING_PREFIX = 'demo:borrower-funding:v1:';

async function main() {
  const args = process.argv.slice(2);
  if (args.length > 1 || args.some((arg) => !['--apply', '--dry-run'].includes(arg))) {
    throw new Error('Use --dry-run or --apply.');
  }
  const { NODE_ENV, MONGODB_URI, MONGODB_DB_NAME } = process.env;
  if (NODE_ENV !== 'development' || !MONGODB_URI ||
      !/^mongodb:\/\/(?:[^/@]+@)?(?:127\.0\.0\.1|localhost|\[::1\])(?::\d+)?(?:[/?]|$)/i.test(MONGODB_URI) ||
      !MONGODB_DB_NAME || !/^[a-z0-9_]+$/i.test(MONGODB_DB_NAME)) {
    throw new Error('Use NODE_ENV=development and configure a local MongoDB database.');
  }
  const apply = args.includes('--apply');
  const db = await createConnection(MONGODB_URI, {
    dbName: MONGODB_DB_NAME, serverSelectionTimeoutMS: 10_000,
  }).asPromise();
  try {
    const loans = db.model(Loan.name, LoanSchema);
    const contracts = db.model(Contract.name, ContractSchema);
    const investments = db.model(Investment.name, InvestmentSchema);
    const users = db.collection<{ id: string; fullName: string }>('users');
    const funded = await loans.find({ demoCase: DEMO_CASE, fundedAt: { $ne: null } }).lean().exec();
    if (funded.length !== 3) throw new Error(`Expected 3 fully funded demo loans; found ${funded.length}.`);
    type Agreement = NonNullable<LoanApplicationDocumentData['finalAgreement']>;
    const prepared: Array<{
      loan: Loan;
      offer: Contract;
      fundedAt: Date;
      id: string;
      borrowerAcceptance: Agreement['borrowerAcceptance'];
      lenders: Agreement['lenders'];
      pdf: Buffer;
      documentHash: string;
      objectKey: string;
    }> = [];
    for (const loan of funded) {
      const existing = await contracts.findOne({ loanId: loan.id, scope: 'FUNDED' }).lean().exec();
      const id = `ctr_${encodeCrockfordBase32(createHash('sha256').update(`demo-final:${loan.id}`).digest().subarray(0, 16))}`;
      if (existing && existing.id !== id) throw new Error('A final contract from another workflow already exists.');
      if (existing) continue;
      if (loan.status !== 'FUNDED') throw new Error('A serviced demo loan is missing its final contract.');
      const offer = await contracts.findOne({
        id: loan.currentApplicationContractId, loanId: loan.id, userId: loan.borrowerId,
        scope: 'APPLICATION', status: 'ACTIVE',
      }).lean().exec();
      const contributions = await investments.find({ loanId: loan.id }).sort({ id: 1 }).lean().exec();
      const amount = Number(loan.amount.toString());
      const fundedAt = loan.fundedAt;
      if (!offer?.signedAt || offer.signedContractHash !== offer.documentHash || !fundedAt ||
          Number(loan.fundedAmount.toString()) !== amount || !contributions.length ||
          contributions.some((item) => item.status !== 'CONFIRMED' ||
            item.fundingIdempotencyKey !== `${FUNDING_PREFIX}${loan.id}:${item.investorId}` ||
            item.fundingMovementId != null) ||
          contributions.reduce((sum, item) => sum + Number(item.amount.toString()), 0) !== amount) {
        throw new Error('Demo funding and source contract do not match.');
      }
      const names = await users.find({
        id: { $in: [loan.borrowerId, ...contributions.map((item) => item.investorId)] },
        seedSource: SEED_SOURCE, seedComplete: true,
      }).toArray();
      const namesById = new Map(names.map((person) => [person.id, person.fullName]));
      if ([loan.borrowerId, ...contributions.map((item) => item.investorId)].some((userId) => !namesById.has(userId))) {
        throw new Error('A contract participant is outside the demo seed.');
      }

      const currency = loan.currency ?? 'VND';
      const terms = offer.termsSnapshot;
      const schedule = terms.repaymentSchedule as LoanApplicationDocumentData['repaymentSchedule'];
      if (!Array.isArray(schedule) || schedule.length !== loan.termMonths || Number(terms.amount) !== amount) {
        throw new Error('Source contract has invalid demo repayment terms.');
      }
      const borrowerAcceptance = {
        signatureId: offer.id, sourceDocumentId: offer.id, sourceDocumentVersion: offer.version,
        sourceDocumentHash: offer.documentHash, signedAt: offer.signedAt.toISOString(),
        verificationMethod: 'DEMO', verificationReference: null,
      };
      const lenders = contributions.map((item) => ({
        acceptanceId: `demo:${item.id}`, investmentId: item.id, investorId: item.investorId,
        displayName: namesById.get(item.investorId)!, amount: Number(item.amount.toString()), currency,
        acceptedAt: fundedAt.toISOString(), verificationMethod: 'DEMO', verificationReference: null,
      }));
      const totalInterest = schedule.reduce((sum, row) => sum + row.interest, 0);
      const platformFee = Number(terms.platformFee ?? 0);
      const purpose = 'DEMO • Hợp đồng mẫu, không chuyển tiền';
      const pdf = renderLoanApplicationContractPdf({
        contractId: id, loanId: loan.id, version: 1, generatedAt: fundedAt,
        borrower: {
          borrowerId: loan.borrowerId, fullName: namesById.get(loan.borrowerId)!, dateOfBirth: null,
          citizenIdMasked: null, phoneNumber: null, email: null, address: null, ekycStatus: 'APPROVED',
        },
        loan: {
          productId: loan.loanProductId, productName: 'Sản phẩm mẫu', productShortName: null,
          purposeCategory: null, purpose, amount, currency, termMonths: loan.termMonths,
          requestedInterestRatePerPeriod: null, annualInterestRate: Number(terms.annualInterestRate),
          interestCalculationMethod: null, amortizationType: null, interestType: null,
          expectedDisbursementDate: null, installmentCount: schedule.length,
        },
        repaymentSummary: {
          principal: amount, totalInterest, platformFee, totalFees: platformFee,
          totalCost: totalInterest + platformFee, totalRepayment: amount + totalInterest + platformFee,
        },
        repaymentSchedule: schedule, supportingDocuments: [],
        signature: {
          status: 'ACTIVE', method: null, signer: 'DEMO', signedAt: fundedAt.toISOString(),
          transactionReference: null, environment: 'DEMO', certificateStatus: null,
        },
        finalAgreement: { finalizedAt: fundedAt.toISOString(), borrowerAcceptance, lenders },
        integrity: { documentHash: null, hashAlgorithm: 'SHA-256', previewFingerprint: offer.id },
      });
      const documentHash = sha256ContractPdf(pdf);
      const objectKey = `loans/${loan.id}/contracts/demo-final/v1/${documentHash}.pdf`;
      prepared.push({ loan, offer, fundedAt, id, borrowerAcceptance, lenders, pdf, documentHash, objectKey });
    }
    if (apply && prepared.length) {
      const storage = new ObjectStorageService(new ConfigService({ storage: storageConfig() }));
      await storage.onModuleInit();
      for (const item of prepared) {
        await storage.uploadLoanContractPdf({ body: item.pdf, documentHash: item.documentHash, loanId: item.loan.id, objectKey: item.objectKey, version: 1 });
      }
      await db.transaction(async (session) => {
        for (const item of prepared) {
          const unchanged = await loans.exists({ id: item.loan.id, status: 'FUNDED', demoCase: DEMO_CASE, updatedAt: item.loan.updatedAt }).session(session);
          if (!unchanged) throw new Error('A demo loan changed while its PDF was generated.');
          await contracts.updateOne({ id: item.id, loanId: item.loan.id, scope: 'FUNDED' }, { $setOnInsert: {
            userId: item.loan.borrowerId, type: 'LOAN', version: 1, status: 'ACTIVE',
            identitySnapshot: item.offer.identitySnapshot, termsSnapshot: item.offer.termsSnapshot,
            documentObjectKey: item.objectKey, documentMimeType: 'application/pdf',
            documentHash: item.documentHash, documentSizeBytes: item.pdf.length,
            generatedAt: item.fundedAt, finalizedAt: item.fundedAt,
            borrowerAcceptance: { ...item.borrowerAcceptance, signedAt: item.offer.signedAt },
            investorAcceptancesSnapshot: item.lenders.map((lender) => ({ ...lender, acceptedAt: item.fundedAt })),
          } }, { upsert: true, session, runValidators: true }).exec();
        }
      });
    }
    console.info(`${apply ? 'Saved' : '[DRY-RUN] Prepared'} ${prepared.length} final PDFs. ${funded.length - prepared.length} already exist.`);
    if (apply && process.env.BLOCKCHAIN_ENABLED === 'true') {
      const blockchain = new BlockchainService();
      const fundedContracts = await contracts
        .find({ loanId: { $in: funded.map((loan) => loan.id) }, scope: 'FUNDED', status: 'ACTIVE' })
        .lean()
        .exec();
      const loanById = new Map(funded.map((loan) => [loan.id, loan]));
      await Promise.all(
        fundedContracts.map(async (contract) => {
          if (!contract.loanId || !contract.documentHash) return;
          const loan = loanById.get(contract.loanId);
          if (!loan) return;
          await blockchain.recordWorkflowEvent({
            aggregateType: 'LOAN',
            aggregateId: loan.id,
            eventType: 'CONTRACT_SIGNED',
            actorRole: 'BORROWER',
            actorId: loan.borrowerId,
            subjectId: loan.borrowerId,
            idempotencyKey: `final-contract-signed:${contract.id}:${contract.version}`,
            occurredAt: contract.finalizedAt ?? loan.fundedAt ?? new Date(),
            details: {
              contractHash: contract.documentHash,
              signatureMethod: 'HANDWRITTEN',
              version: String(contract.version),
            },
          });
        }),
      );
      console.info(`Fabric confirmed ${fundedContracts.length} funded contract events.`);
    }
  } finally {
    await db.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Demo final agreement seed failed.');
  process.exitCode = 1;
});
