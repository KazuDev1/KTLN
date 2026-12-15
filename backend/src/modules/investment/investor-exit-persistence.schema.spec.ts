import { model } from 'mongoose';
import { Investment, InvestmentSchema } from './schemas/investment.schema';
import { InvestorExitRequestSchema } from './schemas/investor-exit-request.schema';
import { PaymentSchema } from '@modules/payment/schemas/payment.schema';

describe('Investor Exit Mongo persistence contracts', () => {
  it('declares one distinct named partial unique index for active exits and buyer origins', () => {
    const origins = InvestmentSchema.indexes().filter(
      ([key]) => key.transferOriginId,
    );
    const exits = InvestorExitRequestSchema.indexes().filter(
      ([key]) => key.investmentId,
    );
    expect(origins).toHaveLength(1);
    expect(exits).toHaveLength(1);
    expect(origins[0][1]).toMatchObject({
      name: 'unique_buyer_transfer_origin',
      unique: true,
    });
    expect(exits[0][1]).toMatchObject({
      name: 'unique_active_exit_per_investment',
      unique: true,
    });
  });
  it('serializes omitted secondary funding keys without an indexed null', () => {
    const InvestmentModel = model(
      'ExitPersistenceInvestment',
      InvestmentSchema,
    );
    const position = new InvestmentModel({
      investorId: 'buyer',
      loanId: 'loan',
      transferOriginId: 'exit',
    });
    (position as Partial<Investment>).fundingIdempotencyKey = undefined;
    expect(position.toObject()).not.toHaveProperty('fundingIdempotencyKey');
  });
  it('omits client intent for internal returns while preserving explicit repayment keys', () => {
    const PaymentModel = model('ExitPersistencePayment', PaymentSchema);
    const payout = new PaymentModel({
      type: 'INVESTOR_RETURN',
      idempotencyKey: 'return-key',
    });
    const repayment = new PaymentModel({
      type: 'REPAYMENT',
      clientIdempotencyKey: 'borrower-key',
    });
    expect(payout.toObject()).not.toHaveProperty('clientIdempotencyKey');
    expect(repayment.toObject().clientIdempotencyKey).toBe('borrower-key');
  });
});
