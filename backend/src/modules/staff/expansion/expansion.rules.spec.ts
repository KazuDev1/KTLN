import { validate } from 'class-validator';
import { plainToInstance } from 'class-transformer';
import {
  assertTransition,
  driftClassification,
  fingerprint,
  maskContact,
} from './expansion.rules';
import {
  CreateSupportDto,
  ExpansionQueryDto,
  UpdateSupportDto,
} from './expansion.dto';

describe('Admin workspace rules', () => {
  it.each([
    ['OPEN', 'IN_REVIEW'],
    ['IN_REVIEW', 'WAITING_FOR_INFORMATION'],
    ['WAITING_FOR_INFORMATION', 'IN_REVIEW'],
    ['IN_REVIEW', 'RESOLVED'],
    ['RESOLVED', 'CLOSED'],
  ] as const)('allows %s -> %s with evidence', (from, to) =>
    expect(() => assertTransition(from, to, 'Reviewed evidence')).not.toThrow(),
  );
  it.each([
    ['OPEN', 'RESOLVED'],
    ['CLOSED', 'OPEN'],
    ['REJECTED', 'IN_REVIEW'],
  ] as const)('rejects %s -> %s', (from, to) =>
    expect(() => assertTransition(from, to, 'note')).toThrow(),
  );
  it('requires evidence note for resolution', () =>
    expect(() => assertTransition('IN_REVIEW', 'RESOLVED', ' ')).toThrow());
  it('does not call timeout a mismatch', () =>
    expect(driftClassification('ACTIVE', null, false)).toBe('UNVERIFIED'));
  it('does not infer missing local data as zero', () =>
    expect(driftClassification(null, 'ACTIVE', true)).toBe('UNVERIFIED'));
  it('masks contacts', () => {
    expect(maskContact('0901234567')).toBe('***567');
    expect(maskContact('staff@example.test')).toBe('s***@example.test');
    expect(maskContact(null)).toBeNull();
  });
  it('keys acknowledgements by issue evidence and actor', () => {
    expect(fingerprint(['a', 'OPEN', 1])).not.toBe(
      fingerprint(['a', 'RESOLVED', 2]),
    );
    expect(fingerprint(['staff-a', 'issue'])).not.toBe(
      fingerprint(['staff-b', 'issue']),
    );
  });
  it.each([
    { page: 0 },
    { page: 10001 },
    { limit: 101 },
    { read: 'bad' },
    { type: 'DEBT_WRITE_OFF' },
  ])('rejects invalid query %j', async (input) =>
    expect(
      (await validate(plainToInstance(ExpansionQueryDto, input))).length,
    ).toBeGreaterThan(0),
  );
  it('rejects unsupported financial actions as ticket fields', async () =>
    expect(
      (
        await validate(
          plainToInstance(UpdateSupportDto, { version: 1, waivePenalty: true }),
          { whitelist: true, forbidNonWhitelisted: true },
        )
      ).length,
    ).toBeGreaterThan(0));
  it('rejects invalid ticket/idempotency input', async () =>
    expect(
      (
        await validate(
          plainToInstance(CreateSupportDto, {
            type: 'OTHER',
            subject: 'x',
            description: '',
            customerId: '$where',
            requestKey: 'short',
          }),
        )
      ).length,
    ).toBeGreaterThan(0));
  it('rejects whitespace-only support text after normalization', async () => {
    const dto = plainToInstance(CreateSupportDto, {
      type: 'OTHER',
      subject: '   ',
      description: '   ',
      customerId: 'customer-test',
      requestKey: 'request-key-00001',
    });
    expect((await validate(dto)).length).toBeGreaterThan(0);
  });
});
