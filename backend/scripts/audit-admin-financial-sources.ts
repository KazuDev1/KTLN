import 'reflect-metadata';
import { createConnection } from 'mongoose';
import { createHash } from 'node:crypto';
import { writeFileSync } from 'node:fs';
import { loadBackendEnvironment } from './lib/load-backend-env';

async function main() {
  loadBackendEnvironment();
  const connection = await createConnection(process.env.MONGODB_URI!, {
    dbName: process.env.MONGODB_DB_NAME ?? 'p2p_lending',
    serverSelectionTimeoutMS: 5000,
  }).asPromise();
  const db = connection.db!;
  const names = (await db.listCollections({}, { nameOnly: true }).toArray())
    .map((row) => row.name)
    .sort();
  const fingerprints = async () => {
    const result: Record<string, { count: number; hash: string }> = {};
    for (const name of names) {
      const hash = createHash('sha256');
      let count = 0;
      for await (const row of db.collection(name).find({}).sort({ _id: 1 })) {
        count++;
        hash.update(JSON.stringify(row));
      }
      result[name] = { count, hash: hash.digest('hex') };
    }
    return result;
  };
  try {
    const before = await fingerprints();
    const project = (fields: string[]) =>
      Object.fromEntries([['_id', 0], ...fields.map((field) => [field, 1])]);
    const loans = await db
      .collection('loans')
      .find(
        {},
        {
          projection: project([
            'id',
            'status',
            'repaymentStatus',
            'amount',
            'currency',
            'fineractLoanId',
            'actualDisbursementDate',
            'disbursedAt',
            'disbursementStatus',
            'fineractDisbursementStatus',
            'fineractPayoutStatus',
            'outstandingPrincipal',
            'overdueDays',
            'lastSyncedAt',
            'servicingSyncedAt',
            'updatedAt',
          ]),
        },
      )
      .toArray();
    const payments = await db
      .collection('payments')
      .find(
        {},
        {
          projection: project([
            'id',
            'loanId',
            'investmentId',
            'type',
            'status',
            'amount',
            'principalAmount',
            'interestAmount',
            'feeAmount',
            'penaltyAmount',
            'earlySettlementFeeAmount',
            'repaymentMode',
            'payoffQuoteId',
            'payoffSnapshot.earlySettlementFee',
            'payoffSnapshot.investorEarlySettlementPool',
            'payoffSnapshot.platformEarlySettlementShare',
            'settlementAllocations',
            'idempotencyKey',
            'fineractRepaymentTransactionId',
            'providerTransactionId',
            'financialMovementId',
            'borrowerRepaymentId',
            'repaymentRefunded',
            'allocationStatus',
            'completedAt',
          ]),
        },
      )
      .sort({ completedAt: 1, id: 1 })
      .toArray();
    const movements = await db
      .collection('financial_movements')
      .find(
        {},
        {
          projection: project([
            'id',
            'loanId',
            'investmentId',
            'type',
            'status',
            'amount',
            'currency',
            'idempotencyKey',
            'fineractTransactionId',
            'providerReference',
            'providerExternalReference',
            'completedAt',
            'lastAttemptAt',
          ]),
        },
      )
      .toArray();
    const fees = await db
      .collection('platform_fee_transactions')
      .find(
        {},
        {
          projection: project([
            'id',
            'loanId',
            'status',
            'grossPrincipal',
            'feeAmount',
            'netDisbursement',
            'idempotencyKey',
            'borrowerMovementIdempotencyKey',
            'fineractLoanId',
            'externalTransactionId',
            'postedAt',
            'lastFailureCode',
          ]),
        },
      )
      .toArray();
    const indexes = await db.collection('platform_fee_transactions').indexes();
    const cents = (value: unknown): bigint => {
      const match = /^(\d+)(?:\.(\d{1,2}))?$/.exec(String(value));
      if (!match) throw new Error('UNCLASSIFIED_SOURCE_AMOUNT');
      return BigInt(match[1]) * 100n + BigInt((match[2] ?? '').padEnd(2, '0'));
    };
    const vnd = (value: bigint) =>
      `${value / 100n}.${String(value % 100n).padStart(2, '0')}`;
    const grossValidation = fees.map((fee) => {
      const loan = loans.find((row) => row.id === fee.loanId);
      const borrower = movements.find(
        (row) => row.idempotencyKey === fee.borrowerMovementIdempotencyKey,
      );
      const feeMovement = movements.find(
        (row) => row.idempotencyKey === fee.idempotencyKey,
      );
      return {
        loanId: fee.loanId,
        feeStatus: fee.status,
        localCoreDisbursed: loan?.fineractDisbursementStatus === 'DISBURSED',
        borrowerMovementId: borrower?.id,
        borrowerMovementStatus: borrower?.status,
        feeMovementId: feeMovement?.id,
        feeMovementStatus: feeMovement?.status,
        amountsMatch: Boolean(
          loan &&
          borrower &&
          cents(loan.amount) === cents(fee.grossPrincipal) &&
          cents(borrower.amount) === cents(fee.netDisbursement) &&
          cents(fee.grossPrincipal) ===
            cents(fee.netDisbursement) + cents(fee.feeAmount) &&
          (cents(fee.feeAmount) === 0n ||
            (feeMovement &&
              cents(feeMovement.amount) === cents(fee.feeAmount))),
        ),
        authoritativeStatus: 'UNAVAILABLE_UNTIL_PROVIDER_READ_SUCCEEDS',
      };
    });
    const residualTrace = payments
      .filter(
        (row) =>
          row.type === 'REPAYMENT' &&
          row.status === 'COMPLETED' &&
          row.repaymentRefunded !== true,
      )
      .map((row) => {
        const early = cents(row.earlySettlementFeeAmount);
        const residual =
          cents(row.amount) -
          [
            'principalAmount',
            'interestAmount',
            'feeAmount',
            'penaltyAmount',
            'earlySettlementFeeAmount',
          ].reduce((sum, key) => sum + cents(row[key]), 0n);
        const payouts = payments.filter(
          (payout) =>
            payout.type === 'INVESTOR_RETURN' &&
            payout.status === 'COMPLETED' &&
            payout.borrowerRepaymentId === row.id,
        );
        const compensation = payouts.reduce(
          (sum, payout) => sum + cents(payout.earlySettlementFeeAmount),
          0n,
        );
        return {
          paymentId: row.id,
          loanId: row.loanId,
          eventKey: row.idempotencyKey,
          fineractRepaymentTransactionId: row.fineractRepaymentTransactionId,
          financialMovementId: row.financialMovementId,
          earlySettlementFee: vnd(early),
          investorCompensation: vnd(compensation),
          unclassifiedResidual: vnd(residual),
          persistedInvestorPool:
            row.payoffSnapshot?.investorEarlySettlementPool,
          persistedPlatformShare:
            row.payoffSnapshot?.platformEarlySettlementShare,
          snapshotAndPayoutMatch:
            early === compensation &&
            early ===
              cents(row.payoffSnapshot?.investorEarlySettlementPool ?? 0),
          payoutIds: payouts.map((payout) => payout.id),
        };
      });
    const duplicateGroups = (rows: typeof payments, key: string) => {
      const groups = new Map<string, typeof payments>();
      for (const row of rows) {
        if (!row[key]) continue;
        const value = String(row[key]);
        groups.set(value, [...(groups.get(value) ?? []), row]);
      }
      return [...groups.entries()]
        .filter(([, group]) => group.length > 1)
        .map(([eventKey, group]) => ({
          eventKey,
          ids: group.map((row) => row.id),
          statuses: group.map((row) => row.status),
          amounts: group.map((row) => String(row.amount)),
        }));
    };
    const findings = {
      grossValidation,
      postedFeeWithoutCompletedBorrowerMovement: grossValidation.filter(
        (row) =>
          row.feeStatus === 'POSTED' &&
          row.borrowerMovementStatus !== 'COMPLETED',
      ).length,
      completedDisbursementWithoutFeeLedger: movements
        .filter(
          (row) =>
            row.type === 'BORROWER_DISBURSEMENT' &&
            row.status === 'COMPLETED' &&
            !fees.some((fee) => fee.loanId === row.loanId),
        )
        .map((row) => ({ loanId: row.loanId, movementId: row.id })),
      residualTrace,
      earlySettlementFeeTotal: vnd(
        residualTrace.reduce(
          (sum, row) => sum + cents(row.earlySettlementFee),
          0n,
        ),
      ),
      investorCompensationTotal: vnd(
        residualTrace.reduce(
          (sum, row) => sum + cents(row.investorCompensation),
          0n,
        ),
      ),
      duplicatePaymentEventKeys: duplicateGroups(payments, 'idempotencyKey'),
      duplicateRepaymentProviderRefs: duplicateGroups(
        payments.filter((row) => row.type === 'REPAYMENT'),
        'fineractRepaymentTransactionId',
      ),
      duplicatePayoutTransferRefs: duplicateGroups(
        payments.filter((row) => row.type === 'INVESTOR_RETURN'),
        'providerTransactionId',
      ),
      duplicateMovementEventKeys: duplicateGroups(movements, 'idempotencyKey'),
      persistedReversedOrRefunded: [...payments, ...movements]
        .filter(
          (row) =>
            ['REVERSED', 'REFUNDED'].includes(row.status) ||
            row.repaymentRefunded === true,
        )
        .map((row) => ({ id: row.id, type: row.type, status: row.status })),
      investorRequestFees: movements
        .filter((row) => row.type === 'INVESTOR_REQUEST_PLATFORM_FEE')
        .map((row) => ({
          id: row.id,
          loanId: row.loanId,
          status: row.status,
          amount: String(row.amount),
        })),
      investorRequestBorrowerRefunds: movements
        .filter(
          (row) => row.type === 'INVESTOR_REQUEST_PLATFORM_FEE_BORROWER_REFUND',
        )
        .map((row) => ({
          id: row.id,
          loanId: row.loanId,
          status: row.status,
          amount: String(row.amount),
        })),
    };
    const provider: Record<string, unknown>[] = [];
    const base = process.env.FINERACT_BASE_URL;
    if (
      base &&
      ['localhost', '127.0.0.1', '::1', '[::1]'].includes(
        new URL(base).hostname,
      ) &&
      process.env.FINERACT_AUTH_MODE !== 'oauth'
    ) {
      const headers = {
        Authorization: `Basic ${Buffer.from(`${process.env.FINERACT_USERNAME}:${process.env.FINERACT_PASSWORD}`).toString('base64')}`,
        'Fineract-Platform-TenantId':
          process.env.FINERACT_TENANT_ID ?? 'default',
      };
      for (const loan of loans.filter((row) => row.fineractLoanId)) {
        try {
          const response = await fetch(
            `${base.replace(/\/$/, '')}/loans/${encodeURIComponent(String(loan.fineractLoanId))}?associations=transactions,repaymentSchedule`,
            { headers, signal: AbortSignal.timeout(7000) },
          );
          if (!response.ok) {
            provider.push({ loanId: loan.id, status: response.status });
            continue;
          }
          const core = (await response.json()) as Record<string, any>;
          provider.push({
            loanId: loan.id,
            status: 'REAL_FINERACT_READ_PASS',
            fineractLoanId: core.id,
            principal: core.principal,
            summary: core.summary,
            timeline: {
              actualDisbursementDate: core.timeline?.actualDisbursementDate,
            },
            transactions: (core.transactions ?? []).map(
              (row: Record<string, unknown>) =>
                Object.fromEntries(
                  [
                    'id',
                    'externalId',
                    'type',
                    'date',
                    'amount',
                    'principalPortion',
                    'interestPortion',
                    'feeChargesPortion',
                    'penaltyChargesPortion',
                    'manuallyReversed',
                    'reversed',
                    'outstandingLoanBalance',
                  ].map((key) => [key, row[key]]),
                ),
            ),
          });
        } catch (error) {
          const failure = error as { cause?: { code?: string }; name?: string };
          provider.push({
            loanId: loan.id,
            status: 'REAL_FINERACT_READ_FAIL',
            reason:
              failure.cause?.code ?? failure.name ?? 'CONNECTION_OR_TIMEOUT',
          });
        }
      }
    }
    const staff = await db
      .collection('staff_users')
      .aggregate([
        {
          $group: {
            _id: { role: '$role', status: '$status', enabled: '$enabled' },
            count: { $sum: 1 },
            passwordHashPresentCount: {
              $sum: {
                $cond: [
                  { $ne: [{ $ifNull: ['$passwordHash', null] }, null] },
                  1,
                  0,
                ],
              },
            },
          },
        },
      ])
      .toArray();
    const after = await fingerprints();
    if (JSON.stringify(before) !== JSON.stringify(after))
      throw new Error('DATABASE_CHANGED_DURING_AUDIT');
    writeFileSync(
      '../docs/admin-analytics/final-financial-source-audit.json',
      JSON.stringify(
        {
          asOf: new Date().toISOString(),
          databaseUnchanged: true,
          fingerprints: after,
          loans,
          payments,
          movements,
          fees,
          findings,
          feeIndexes: indexes.map((index) => ({
            key: index.key,
            unique: index.unique ?? false,
          })),
          provider,
          staffCounts: staff,
          staffCredentialsConfigured: Boolean(
            process.env.STAFF_ADMIN_EMAIL && process.env.STAFF_ADMIN_PASSWORD,
          ),
        },
        null,
        2,
      ),
    );
    console.log(
      'READ_ONLY_SOURCE_AUDIT_SAVED; database unchanged; secrets withheld',
    );
  } finally {
    await connection.close();
  }
}
void main().catch(() => {
  console.error('SOURCE_AUDIT_FAILED; sensitive details withheld');
  process.exitCode = 1;
});
