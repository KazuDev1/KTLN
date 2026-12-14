import 'reflect-metadata';
import { validate } from 'class-validator';
import { StaffLoanReviewQueryDto } from './staff-loan-review.dto';
import { P2P_CREDIT_RATINGS } from '@modules/credit-score/policies/credit-score.policy';
describe('canonical staff credit rating query', () => {
  it.each(P2P_CREDIT_RATINGS)('accepts %s', async (rating) => {
    expect(
      await validate(
        Object.assign(new StaffLoanReviewQueryDto(), { creditRating: rating }),
      ),
    ).toEqual([]);
  });
  it.each(['A', 'B', 'C', 'D', 'E'])(
    'rejects obsolete %s vocabulary',
    async (rating) => {
      const errors = await validate(
        Object.assign(new StaffLoanReviewQueryDto(), { creditRating: rating }),
      );
      expect(errors.some((error) => error.property === 'creditRating')).toBe(
        true,
      );
    },
  );
});
