import { createConnection } from 'mongoose';
import { randomUUID } from 'node:crypto';
import { PaymentSchema } from '../payment/schemas/payment.schema';
import { InvestmentSchema } from '../investment/schemas/investment.schema';
import { LoanSchema } from './schemas/loan.schema';
import { claimDisbursement } from './disbursement-claim';

const integration = process.env.FINANCE_MONGO_TEST === '1' ? it : it.skip;
integration(
  'accepts a single payment, investment and disbursement claim under contention',
  async () => {
    const uri = process.env.MONGODB_URI!;
    if (
      !['127.0.0.1', 'localhost'].includes(new URL(uri).hostname) ||
      process.env.NODE_ENV !== 'test'
    )
      throw Error('Local tests only');
    const dbName = 'finance_test_' + randomUUID().replaceAll('-', '');
    const db = await createConnection(uri, { dbName }).asPromise();
    try {
      const payments = db.model('Payment', PaymentSchema);
      const investments = db.model('Investment', InvestmentSchema);
      const loans = db.model('Loan', LoanSchema);
      await Promise.all([payments.init(), investments.init(), loans.init()]);
      for (const [model, key] of [
        [payments, 'idempotencyKey'],
        [investments, 'fundingIdempotencyKey'],
      ] as const) {
        const results = await Promise.allSettled(
          Array.from({ length: 20 }, (_, i) =>
            model.collection.insertOne({
              id: String(i),
              referenceCode: String(i),
              [key]: 'same-operation',
            }),
          ),
        );
        expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(1);
        for (const r of results)
          if (r.status === 'rejected') {
            expect(r.reason.code).toBe(11000);
            expect(r.reason.keyPattern).toHaveProperty(key);
          }
      }
      await loans.collection.insertOne({ id: 'one' });
      const claimed = await Promise.all(
        Array.from({ length: 20 }, () => claimDisbursement(loans, 'one')),
      );
      expect(claimed.filter(Boolean)).toHaveLength(1);
      await loans.updateOne(
        { id: 'one' },
        { fineractDisbursementStatus: 'DISBURSED' },
      );
      expect(await claimDisbursement(loans, 'one')).toBeNull();
    } finally {
      if (db.name === dbName) await db.dropDatabase();
      await db.close();
    }
  },
  30000,
);
