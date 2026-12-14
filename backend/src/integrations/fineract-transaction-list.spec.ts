import { ConfigService } from '@nestjs/config';
import { FineractHttpClient } from './http-adapters.service';

describe('Fineract transaction list response formats', () => {
  const originalFetch = global.fetch;
  const originalEnv = { ...process.env };
  const fetchMock = jest.fn();
  const transaction = {
    id: '193',
    amount: 899754,
    principalPortion: 779754,
    interestPortion: 120000,
  };
  beforeEach(() => {
    fetchMock.mockReset();
    global.fetch = fetchMock;
    Object.assign(process.env, {
      FINERACT_BASE_URL: 'http://localhost:8082/api/v1',
      FINERACT_TENANT_ID: 'default',
      FINERACT_USERNAME: 'test',
      FINERACT_PASSWORD: 'test',
    });
  });
  afterAll(() => {
    global.fetch = originalFetch;
    process.env = originalEnv;
  });
  const client = () =>
    new FineractHttpClient({ get: () => 'basic' } as unknown as ConfigService);
  it('maps a definitive Fineract savings balance rejection', async () => {
    Object.assign(process.env, { FINERACT_DEFAULT_OFFICE_ID: '1' });
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({ pageItems: [], totalFilteredRecords: 0 }),
      })
      .mockResolvedValueOnce({
        ok: false,
        status: 403,
        text: async () =>
          JSON.stringify({
            errors: [
              {
                userMessageGlobalisationCode:
                  'error.msg.savingsaccount.transaction.insufficient.account.balance',
              },
            ],
          }),
      });
    await expect(
      client().transferSavingsFunds({
        amount: 22000000,
        externalReference: 'verify',
        fromClientId: '6',
        toClientId: '4',
        fromSavingsAccountId: '6',
        toSavingsAccountId: '4',
        transactionDate: '2026-10-04',
      }),
    ).rejects.toMatchObject({ code: 'INSUFFICIENT_FUNDS' });
  });
  it.each([
    [transaction],
    { pageItems: [transaction] },
    { transactions: [transaction] },
    { content: [transaction], number: 0, totalPages: 1, last: true },
  ])('retains provider breakdown for %j', async (data) => {
    fetchMock.mockResolvedValue({ ok: true, json: async () => data });
    expect(await client().listLoanTransactions('29')).toEqual([transaction]);
  });
  it('reads all Spring pages so an older idempotency reference is not missed', async () => {
    fetchMock
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          content: [{ id: '1' }],
          number: 0,
          totalPages: 2,
          last: false,
        }),
      })
      .mockResolvedValueOnce({
        ok: true,
        json: async () => ({
          content: [transaction],
          number: 1,
          totalPages: 2,
          last: true,
        }),
      });
    expect(await client().listLoanTransactions('29')).toEqual([
      { id: '1' },
      transaction,
    ]);
    expect(fetchMock.mock.calls[1][0]).toContain('&page=1');
  });
});
