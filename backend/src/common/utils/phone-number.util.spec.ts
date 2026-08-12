import { BadRequestException } from '@nestjs/common';
import { normalizeVietnamesePhoneNumber } from './phone-number.util';
import { AppException } from '@common/exceptions/app.exception';

describe('normalizeVietnamesePhoneNumber', () => {
  it.each([
    ['0399614016', '+84399614016'],
    ['+84399614016', '+84399614016'],
    ['84399614016', '+84399614016'],
    ['0399 614 016', '+84399614016'],
  ])('normalizes %s into canonical E.164 form', (input, expected) => {
    expect(normalizeVietnamesePhoneNumber(input)).toBe(expected);
  });

  it('rejects an invalid phone number', () => {
    expect(() => normalizeVietnamesePhoneNumber('012345')).toThrow(
      AppException,
    );
  });
});
