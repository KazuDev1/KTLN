import {
  CROCKFORD_BASE32_LOWER,
  HUMAN_SAFE_UPPER,
  generateCanonicalId,
  generateReferenceCode,
  isCanonicalId,
  isEntityIdentifier,
  isLegacyUuid,
  isReferenceCode,
} from './id-generator';

describe('ID Generator Utility (Phase 1 & 2)', () => {
  describe('generateCanonicalId', () => {
    it('should generate valid TypeID with prefix and 26-char Base32 string', () => {
      const id = generateCanonicalId('loan');
      expect(id.startsWith('loan_')).toBe(true);
      expect(id.length).toBe(5 + 26); // "loan_" is 5 chars + 26 chars = 31 chars
      expect(isCanonicalId(id, 'loan')).toBe(true);
      expect(isCanonicalId(id)).toBe(true);
    });

    it('should only contain valid lowercase Crockford Base32 characters in the ULID part', () => {
      for (let i = 0; i < 100; i++) {
        const id = generateCanonicalId('usr');
        const ulidPart = id.split('_')[1];
        expect(ulidPart.length).toBe(26);
        for (const char of ulidPart) {
          expect(CROCKFORD_BASE32_LOWER.includes(char)).toBe(true);
          expect(['i', 'l', 'o', 'u'].includes(char)).toBe(false);
        }
      }
    });

    it('should be lexicographically sortable by time', () => {
      const t1 = Date.now();
      const t2 = t1 + 1000;
      const id1 = generateCanonicalId('pay', t1);
      const id2 = generateCanonicalId('pay', t2);
      expect(id1 < id2).toBe(true);
    });

    it('should have zero collisions across 10,000 sequentially generated IDs', () => {
      const set = new Set<string>();
      const count = 10000;
      for (let i = 0; i < count; i++) {
        const id = generateCanonicalId('inv');
        set.add(id);
      }
      expect(set.size).toBe(count);
    });

    it('should throw for invalid prefixes', () => {
      expect(() => generateCanonicalId('')).toThrow();
      expect(() => generateCanonicalId('123')).toThrow();
      expect(() => generateCanonicalId('UPPER')).toThrow();
      expect(() => generateCanonicalId('too_long_prefix')).toThrow();
    });
  });

  describe('generateReferenceCode', () => {
    it('should generate human-safe reference code with date and random part', () => {
      const fixedDate = new Date('2026-08-29T10:00:00Z');
      const ref = generateReferenceCode('LN', fixedDate);
      expect(ref.startsWith('LN-260829-')).toBe(true);
      expect(ref.length).toBe(16); // "LN-260829-" (10) + 6 chars = 16
      expect(isReferenceCode(ref, 'LN')).toBe(true);
      expect(isReferenceCode(ref)).toBe(true);
    });

    it('should only contain characters from HUMAN_SAFE_UPPER (no 0, 1, I, L, O)', () => {
      for (let i = 0; i < 100; i++) {
        const ref = generateReferenceCode('TX');
        const randomPart = ref.split('-')[2];
        expect(randomPart.length).toBe(6);
        for (const char of randomPart) {
          expect(HUMAN_SAFE_UPPER.includes(char)).toBe(true);
          expect(['0', '1', 'I', 'L', 'O'].includes(char)).toBe(false);
        }
      }
    });

    it('should throw for invalid reference prefixes', () => {
      expect(() => generateReferenceCode('')).toThrow();
      expect(() => generateReferenceCode('l')).toThrow();
      expect(() => generateReferenceCode('TOOLONG')).toThrow();
    });
  });

  describe('Validator functions', () => {
    it('should validate legacy UUIDs correctly', () => {
      expect(isLegacyUuid('550e8400-e29b-41d4-a716-446655440000')).toBe(true);
      expect(isLegacyUuid('d4e5f678-90ab-4def-b234-567890abcdef')).toBe(true);
      expect(isLegacyUuid('not-a-uuid')).toBe(false);
      expect(isLegacyUuid('loan_01j7x8k2m9p4q5r6s7t8u9v0w1')).toBe(false);
    });

    it('should validate entity identifiers polymorphically', () => {
      const canonicalId = generateCanonicalId('loan');
      const referenceCode = generateReferenceCode('LN');
      const legacyUuid = '550e8400-e29b-41d4-a716-446655440000';

      expect(isEntityIdentifier(canonicalId, 'loan', 'LN')).toBe(true);
      expect(isEntityIdentifier(referenceCode, 'loan', 'LN')).toBe(true);
      expect(isEntityIdentifier(legacyUuid, 'loan', 'LN')).toBe(true);

      // Wrong prefix should fail canonical check unless legacy UUID
      expect(
        isEntityIdentifier('usr_01j7x8k2m9p4q5r6s7t8u9v0w1', 'loan', 'LN'),
      ).toBe(false);
      expect(isEntityIdentifier('invalid-random-string', 'loan', 'LN')).toBe(
        false,
      );
    });
  });
});
