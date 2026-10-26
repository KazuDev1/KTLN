import { Types } from 'mongoose';
import {
  mapDirectoryEkyc,
  toDirectoryNumber,
} from './staff-customer-directory.mapper';

describe('staff directory eKYC read mapper', () => {
  it('preserves null and missing record behavior', () => {
    expect(mapDirectoryEkyc(null)).toBeNull();
    expect(mapDirectoryEkyc(undefined)).toBeNull();
    const empty = mapDirectoryEkyc({});
    expect(empty?.retryCount).toBe(0);
    expect(
      Object.values(empty ?? {}).filter((value) => value !== null),
    ).toEqual([0]);
  });

  it('preserves selected fields, types and dates without exposing extra data', () => {
    const date = new Date('2026-01-01T00:00:00Z');
    const source = Object.freeze({
      id: 'ekyc-example',
      fullName: 'Example',
      citizenIdMasked: '********1234',
      citizenIdHash: 'private-hash',
      providerSessionId: 'private-session',
      livenessResult: false,
      retryCount: 0,
      faceMatchScore: Types.Decimal128.fromString('99.125'),
      submittedAt: date,
    });
    const result = mapDirectoryEkyc(source);
    expect(result).toEqual({
      id: 'ekyc-example',
      status: null,
      documentType: null,
      citizenIdMasked: '********1234',
      fullName: 'Example',
      dateOfBirth: null,
      gender: null,
      nationality: null,
      permanentAddress: null,
      currentAddress: null,
      livenessResult: false,
      faceMatchScore: 99.125,
      submittedAt: date,
      reviewedAt: null,
      approvedAt: null,
      expiredAt: null,
      retryCount: 0,
      createdAt: null,
      updatedAt: null,
    });
    expect(result?.submittedAt).toBe(date);
    expect(source.citizenIdHash).toBe('private-hash');
    expect(source.faceMatchScore.toString()).toBe('99.125');
  });

  it.each([
    [null, null],
    [undefined, null],
    ['', null],
    [' ', 0],
    ['12.50', 12.5],
    ['invalid', null],
    [Infinity, null],
    [NaN, null],
    [false, null],
    [Types.Decimal128.fromString('123.45'), 123.45],
  ])('retains legacy number conversion for %p', (input, expected) => {
    expect(toDirectoryNumber(input)).toBe(expected);
    expect(mapDirectoryEkyc({ faceMatchScore: input })?.faceMatchScore).toBe(
      expected,
    );
  });

  it('preserves empty strings and supplied legacy defaults without mutation', () => {
    const source = Object.freeze({ fullName: '', retryCount: -1 });
    expect(mapDirectoryEkyc(source)).toMatchObject({
      fullName: '',
      retryCount: -1,
    });
  });
});
