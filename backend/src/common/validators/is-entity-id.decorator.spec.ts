import { validate } from 'class-validator';
import { IsEntityId } from './is-entity-id.decorator';
import {
  generateCanonicalId,
  generateReferenceCode,
} from '../utils/id-generator';

class TestDto {
  @IsEntityId('loan', 'LN')
  loanId!: string;

  @IsEntityId()
  genericId!: string;
}

describe('IsEntityId Decorator (Phase 3)', () => {
  it('should validate canonical TypeID, reference code, and legacy UUID', async () => {
    const dto = new TestDto();
    dto.loanId = generateCanonicalId('loan');
    dto.genericId = '550e8400-e29b-41d4-a716-446655440000';

    const errors = await validate(dto);
    expect(errors.length).toBe(0);
  });

  it('should accept valid reference code for entity', async () => {
    const dto = new TestDto();
    dto.loanId = generateReferenceCode('LN');
    dto.genericId = generateCanonicalId('usr');

    const errors = await validate(dto);
    expect(errors.length).toBe(0);
  });

  it('should reject invalid format or wrong prefix', async () => {
    const dto = new TestDto();
    dto.loanId = 'usr_01j7x8k2m9p4q5r6s7t8u9v0w1'; // Wrong prefix for loan
    dto.genericId = 'invalid-not-an-id';

    const errors = await validate(dto);
    expect(errors.length).toBe(2);
  });
});
