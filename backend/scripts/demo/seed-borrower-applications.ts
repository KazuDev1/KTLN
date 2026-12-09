import 'dotenv/config';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ConfigService } from '@nestjs/config';
import { createConnection } from 'mongoose';
import { encodeCrockfordBase32 } from '../../src/common/utils/id-generator';
import { toDecimal128 } from '../../src/common/utils/decimal.util';
import { storageConfig } from '../../src/config/app.config';
import { ObjectStorageService } from '../../src/integrations/object-storage.service';
import { BorrowerProfile, BorrowerProfileSchema } from '../../src/modules/borrower/schemas/borrower-profile.schema';
import { Contract, ContractSchema } from '../../src/modules/contract/schemas/contract.schema';
import type { LoanApplicationDocumentData } from '../../src/modules/contract/loan-application-document-data';
import { renderLoanApplicationContractPdf, sha256ContractPdf } from '../../src/modules/contract/loan-application-contract-pdf';
import { P2P_CREDIT_SCORE_MAX } from '../../src/modules/credit-score/policies/credit-score.policy';
import { Loan, LoanSchema } from '../../src/modules/loan/schemas/loan.schema';
import {
  BlockchainService,
  buildLoanApplicationEvidenceInput,
} from '../../src/modules/blockchain/blockchain.service';

const source = 'pera-demo-customers-v1';
const demoCase = 'DEMO-BORROWER-APPLICATION';
const termMonths = 12;
const monthlyRate = 1.2;
const annualRate = monthlyRate * 12;

function stableId(prefix: string, borrowerId: string) {
  const digest = createHash('sha256').update(`${demoCase}:${prefix}:${borrowerId}`).digest();
  return `${prefix}_${encodeCrockfordBase32(digest.subarray(0, 16))}`;
}

type DemoUser = { id: string; fullName: string; createdAt: Date };

function makeApplication(user: DemoUser, index: number, productId: number, signature: Buffer) {
  const loanId = stableId('loan', user.id);
  const contractId = stableId('ctr', user.id);
  const signedAt = new Date(user.createdAt);
  const amount = (index + 2) * 6_000_000;
  const monthlyPrincipal = amount / termMonths;
  const repaymentSchedule = Array.from({ length: termMonths }, (_, month) => {
    const interest = Math.round((amount - monthlyPrincipal * month) * monthlyRate / 100);
    const dueDate = new Date(signedAt.getTime() + (2 + (month + 1) * 30) * 86_400_000);
    return { installmentNumber: month + 1, dueDate: dueDate.toISOString(), principal: monthlyPrincipal, interest, fee: 0, total: monthlyPrincipal + interest };
  });
  const totalInterest = repaymentSchedule.reduce((sum, row) => sum + row.interest, 0);
  const purpose = 'DEMO • Hồ sơ vay mẫu, không giải ngân';
  const terms = {
    loanProductId: productId, purpose, amount, currency: 'VND', termMonths,
    annualInterestRate: annualRate, repaymentSchedule, platformFee: 0,
    totalInterest, totalRepayment: amount + totalInterest,
  };
  const document: LoanApplicationDocumentData = {
    contractId, loanId, version: 1, generatedAt: signedAt,
    borrower: { borrowerId: user.id, fullName: user.fullName, dateOfBirth: null, citizenIdMasked: null, phoneNumber: null, email: null, address: null, ekycStatus: 'APPROVED' },
    loan: {
      productId, productName: 'Sản phẩm mẫu', productShortName: null, purposeCategory: null,
      purpose, amount, currency: 'VND', termMonths, requestedInterestRatePerPeriod: monthlyRate,
      annualInterestRate: annualRate, interestCalculationMethod: null, amortizationType: null,
      interestType: null, expectedDisbursementDate: null, installmentCount: termMonths,
    },
    repaymentSummary: {
      principal: amount, totalInterest, platformFee: 0, totalFees: 0,
      totalCost: totalInterest, totalRepayment: amount + totalInterest,
    },
    repaymentSchedule, supportingDocuments: [],
    signature: {
      status: 'ACTIVE', method: 'HANDWRITTEN', signatureImage: signature,
      signer: 'DEMO', signedAt: signedAt.toISOString(), transactionReference: null,
      environment: 'DEMO', certificateStatus: null,
    },
    integrity: { documentHash: null, hashAlgorithm: 'SHA-256', previewFingerprint: contractId },
  };
  const pdf = renderLoanApplicationContractPdf(document);
  const documentHash = sha256ContractPdf(pdf);
  const signatureHash = createHash('sha256').update(signature).digest('hex');
  const baseKey = `loans/${loanId}/contracts/demo/v1`;
  return {
    pdf, documentHash, signatureHash, loanId, contractId, signedAt, amount, purpose, terms,
    pdfKey: `${baseKey}/${documentHash}.pdf`,
    signatureKey: `${baseKey}/${signatureHash}.png`,
  };
}

async function main() {
  const args = process.argv.slice(2);
  if (args.length > 1 || args.some((arg) => !['--apply', '--dry-run'].includes(arg))) {
    throw new Error('Use --dry-run or --apply.');
  }
  const signature = readFileSync(join(__dirname, 'demo-signature.png'));
  const productId = Number(process.env.DEMO_LOAN_PRODUCT_ID ?? '2');
  if (!Number.isSafeInteger(productId) || productId < 1) throw new Error('Invalid DEMO_LOAN_PRODUCT_ID');
  if (!args.includes('--apply')) {
    const previews = Array.from({ length: 6 }, (_, i) =>
      makeApplication({ id: `preview-${i}`, fullName: `Người vay mẫu ${i + 1}`, createdAt: new Date() }, i, productId, signature),
    );
    console.info(`[DRY-RUN] ${previews.length} applications and PDFs; credit score ${P2P_CREDIT_SCORE_MAX}.`);
    return;
  }

  const uri = process.env.MONGODB_URI;
  if (process.env.NODE_ENV !== 'development' || !uri) {
    throw new Error('This fixture requires NODE_ENV=development and MONGODB_URI.');
  }
  const db = await createConnection(uri, {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
    serverSelectionTimeoutMS: 10_000,
  }).asPromise();
  try {
    const users = await db.collection<DemoUser>('users').find({
      seedSource: source, seedComplete: true, primaryRole: 'BORROWER', ekycStatus: 'APPROVED',
      enabled: true, deletedAt: null,
    }).sort({ createdAt: 1, id: 1 }).toArray();
    if (users.length !== 6) throw new Error(`Expected 6 completed, approved demo borrowers; found ${users.length}.`);
    const userIds = users.map((user) => user.id);
    const approved = await db.collection('ekyc_profiles').countDocuments({ userId: { $in: userIds }, status: 'APPROVED' });
    const borrowers = db.model(BorrowerProfile.name, BorrowerProfileSchema);
    if (approved !== 6 || await borrowers.countDocuments({ userId: { $in: userIds } }) !== 6) {
      throw new Error('Each demo borrower must have an approved eKYC profile and a borrower profile.');
    }
    const storage = new ObjectStorageService(new ConfigService({ storage: storageConfig() }));
    await storage.onModuleInit();
    const loans = db.model(Loan.name, LoanSchema);
    const contracts = db.model(Contract.name, ContractSchema);
    const blockchain = process.env.BLOCKCHAIN_ENABLED === 'true' ? new BlockchainService() : null;
    for (const [index, user] of users.entries()) {
      const item = makeApplication(user, index, productId, signature);
      if (await loans.exists({ id: item.loanId, demoCase, borrowerId: user.id })) continue;
      await storage.uploadLoanContractPdf({ body: item.pdf, documentHash: item.documentHash, loanId: item.loanId, objectKey: item.pdfKey, version: 1 });
      await storage.uploadLoanContractSignature({ body: signature, contractId: item.contractId, loanId: item.loanId, objectKey: item.signatureKey, signatureHash: item.signatureHash, version: 1 });
      await db.transaction(async (session) => {
        await borrowers.updateOne({ userId: user.id }, { $set: {
          creditScore: P2P_CREDIT_SCORE_MAX, debtGroup: 1, hasPriorDefault: false,
          creditHistoryLengthYears: 8, creditScoreUpdatedAt: new Date(),
        } }, { session, runValidators: true }).exec();
        await contracts.updateOne({ id: item.contractId, loanId: item.loanId, userId: user.id }, { $setOnInsert: {
          scope: 'APPLICATION', type: 'LOAN', version: 1, status: 'ACTIVE',
          identitySnapshot: { fullName: user.fullName }, termsSnapshot: item.terms,
          documentMimeType: 'application/pdf', documentSizeBytes: item.pdf.length, documentObjectKey: item.pdfKey,
          documentHash: item.documentHash, signedContractHash: item.documentHash, signedContractVersion: 1,
          signatureMethod: 'HANDWRITTEN', signatureObjectKey: item.signatureKey, signatureHash: item.signatureHash,
          signedAt: item.signedAt, generatedAt: item.signedAt, signedByUserId: user.id,
        } }, { upsert: true, session, runValidators: true }).exec();
        await loans.updateOne({ id: item.loanId, demoCase, borrowerId: user.id }, { $setOnInsert: {
          amount: toDecimal128(item.amount), outstandingPrincipal: toDecimal128(item.amount),
          annualInterestRate: toDecimal128(annualRate), acceptedInterestRatePerPeriod: toDecimal128(monthlyRate),
          termMonths, loanProductId: productId, purpose: item.purpose, currency: 'VND',
          status: 'APPLICATION', applicationStep: 'RECEIVED', submittedAt: item.signedAt, termsSnapshottedAt: item.signedAt,
          decisionMode: 'MANUAL', requiresHumanDecision: true, applicationSignatureStatus: 'SIGNED',
          currentApplicationContractId: item.contractId, currentApplicationContractVersion: 1,
          signedApplicationContractHash: item.documentHash, applicationContractSignedAt: item.signedAt,
        } }, { upsert: true, session, runValidators: true }).exec();
      });
      console.info(`Created demo application ${index + 1}/6.`);
    }
    if (blockchain) {
      await Promise.all(
        users.map(async (user, index) => {
          const filter = { id: stableId('loan', user.id), demoCase, borrowerId: user.id };
          const loan = await loans.findOne(filter).exec();
          const input = buildLoanApplicationEvidenceInput(loan);
          if (!input) throw new Error(`Missing evidence input for demo application ${index + 1}.`);

          const evidence = await blockchain.recordLoanApplicationSubmitted(input);
          if (evidence.status !== 'CONFIRMED' || !evidence.transactionId || !evidence.recordedAt) {
            throw new Error(`Fabric evidence was not confirmed for demo application ${index + 1}.`);
          }
          const update = await loans.updateOne(filter, { $set: {
            blockchainStatus: evidence.status,
            blockchainEventId: evidence.eventId,
            blockchainTxId: evidence.transactionId,
            blockchainRecordedAt: new Date(evidence.recordedAt),
            blockchainLastError: null,
            ...(evidence.blockNumber ? { blockchainBlockNumber: evidence.blockNumber } : {}),
          } }, { runValidators: true }).exec();
          if (update.matchedCount !== 1) throw new Error('Demo loan disappeared before evidence could be saved.');
          const contract = loan!.currentApplicationContractId
            ? await contracts.findOne({ id: loan!.currentApplicationContractId }).lean().exec()
            : null;
          const itemAmount = String(Math.round(Number(loan!.amount.toString())));
          const currency = String(loan!.currency ?? 'VND');
          const contractHash = contract?.signedContractHash ?? contract?.documentHash ?? loan!.signedApplicationContractHash;
          const workflowCalls: Array<Promise<unknown>> = [
            blockchain.recordWorkflowEvent({
              aggregateType: 'LOAN',
              aggregateId: loan!.id,
              eventType: 'LOAN_DRAFT_CREATED',
              actorRole: 'BORROWER',
              actorId: user.id,
              subjectId: user.id,
              idempotencyKey: 'draft-created',
              occurredAt: loan!.createdAt ?? loan!.submittedAt ?? user.createdAt,
              details: {
                amount: itemAmount,
                currency,
                termMonths: String(loan!.termMonths),
                annualInterestRate: String(loan!.annualInterestRate?.toString() ?? annualRate),
              },
            }),
            blockchain.recordWorkflowEvent({
              aggregateType: 'LOAN',
              aggregateId: loan!.id,
              eventType: 'LOAN_APPLICATION_SUBMITTED',
              actorRole: 'BORROWER',
              actorId: user.id,
              subjectId: user.id,
              idempotencyKey: 'application-submitted',
              occurredAt: input.submittedAt,
              details: {
                amount: input.principalAmount,
                currency: input.currency,
                termMonths: String(input.termMonths),
                annualInterestRate: String(loan!.annualInterestRate?.toString() ?? annualRate),
                applicationHash: input.applicationHash,
              },
            }),
          ];
          if (contractHash) {
            const contractIdVal = contract?.id ?? loan!.currentApplicationContractId ?? stableId('ctr', user.id);
            const contractVersion = String(contract?.version ?? loan!.currentApplicationContractVersion ?? 1);
            workflowCalls.push(
              blockchain.recordWorkflowEvent({
                aggregateType: 'LOAN',
                aggregateId: loan!.id,
                eventType: 'CONTRACT_SIGNED',
                actorRole: 'BORROWER',
                actorId: user.id,
                subjectId: user.id,
                idempotencyKey: `contract-signed:${contractIdVal}:${contractVersion}`,
                occurredAt: contract?.signedAt ?? loan!.applicationContractSignedAt ?? input.submittedAt,
                details: {
                  contractHash,
                  ...(contract?.signatureHash ? { signatureHash: contract.signatureHash } : {}),
                  signatureMethod: 'HANDWRITTEN',
                  version: contractVersion,
                },
              }),
            );
          }
          await Promise.all(workflowCalls);
          console.info(`Fabric confirmed demo application ${index + 1}/6: ${evidence.transactionId}`);
        }),
      );
    }
    console.info('Six demo applications are ready. No payments or funded loans were created.');
  } finally {
    await db.close();
  }
}

void main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : 'Demo application seed failed.');
  process.exitCode = 1;
});
