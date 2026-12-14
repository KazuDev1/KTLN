import { BadRequestException, ValidationPipe } from '@nestjs/common';
import { BorrowerLoanListQueryDto } from './borrower-loan-list-query.dto';

describe('BorrowerLoanListQueryDto', () => {
  const pipe = new ValidationPipe({ transform: true, whitelist: true });

  it('uses page 1 and limit 10 by default', async () => {
    const result = await pipe.transform(
      {},
      {
        type: 'query',
        metatype: BorrowerLoanListQueryDto,
        data: '',
      },
    );
    expect(result).toMatchObject({ page: 1, limit: 10 });
  });

  it.each([
    { page: '0', limit: '10' },
    { page: '1', limit: '0' },
    { page: '1', limit: '51' },
    { page: 'not-a-number', limit: '10' },
  ])('rejects invalid query %j', async (query) => {
    await expect(
      pipe.transform(query, {
        type: 'query',
        metatype: BorrowerLoanListQueryDto,
        data: '',
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('transforms numeric query parameters and accepts status filters', async () => {
    const result = await pipe.transform(
      { page: '2', limit: '50', status: 'ACTIVE' },
      {
        type: 'query',
        metatype: BorrowerLoanListQueryDto,
        data: '',
      },
    );
    expect(result).toMatchObject({ page: 2, limit: 50, status: 'ACTIVE' });
  });
});
