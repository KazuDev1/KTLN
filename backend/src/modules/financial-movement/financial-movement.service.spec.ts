import { FinancialMovementService } from './financial-movement.service';
import { toDecimal128 } from '@common/utils/decimal.util';

describe('FinancialMovementService', () => {
  const query = (value: unknown) => ({
    exec: jest.fn().mockResolvedValue(value),
  });

  it('executes one provider transfer and is idempotent after completion', async () => {
    const movement: any = {
      amount: toDecimal128(100_000),
      fromSavingsAccountId: 'investor-savings',
      idempotencyKey: 'investment-funding:1',
      status: 'PENDING',
      toSavingsAccountId: 'settlement-savings',
    };
    const completed = { ...movement, status: 'COMPLETED' };
    const model: any = jest.fn().mockImplementation(() => movement);
    model.findOne = jest
      .fn()
      .mockReturnValueOnce(query(movement))
      .mockReturnValueOnce(query(completed));
    model.findOneAndUpdate = jest
      .fn()
      .mockReturnValueOnce(query(movement))
      .mockReturnValueOnce(query(completed));
    // Production Mongoose updateOne is a query: supports both await and exec().
    model.updateOne = jest.fn().mockReturnValue({
      exec: jest.fn().mockResolvedValue({ acknowledged: true }),
      then: (resolve: any) =>
        Promise.resolve({ acknowledged: true }).then(resolve),
    });

    const fineract: any = {
      findSavingsTransfer: jest.fn().mockResolvedValue(null),
      getSavingsAccount: jest
        .fn()
        .mockResolvedValueOnce({
          active: true,
          availableBalance: 500_000,
          clientId: 'investor-client',
          currencyCode: 'VND',
          id: 'investor-savings',
          status: 'ACTIVE',
        })
        .mockResolvedValueOnce({
          active: true,
          availableBalance: 0,
          clientId: 'settlement-client',
          currencyCode: 'VND',
          id: 'settlement-savings',
          status: 'ACTIVE',
        }),
      transferSavingsFunds: jest.fn().mockResolvedValue({
        providerReference: 'provider-transfer-1',
        transactionId: 'provider-transfer-1',
      }),
    };

    const service = new FinancialMovementService(model, fineract);
    const first = await service.execute(movement.idempotencyKey);

    expect(first.completed).toBe(true);
    expect(fineract.transferSavingsFunds).toHaveBeenCalledTimes(1);
    expect(model.findOneAndUpdate).toHaveBeenCalledTimes(2);

    model.findOne.mockReturnValueOnce(query(completed));
    const second = await service.execute(movement.idempotencyKey);
    expect(second.completed).toBe(true);
    expect(fineract.transferSavingsFunds).toHaveBeenCalledTimes(1);
  });
});
