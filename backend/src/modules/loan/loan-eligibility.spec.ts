import { AppException } from '@common/exceptions/app.exception';

import { createLoanFixture, baseUser, baseProfile } from './loan-test-fixture';
type Fixture = Awaited<ReturnType<typeof createLoanFixture>>;
describe('LoanService eligibility', () => {
  let service: Fixture['service'];
  let userModel: Fixture['userModel'];
  let profileModel: Fixture['profileModel'];
  let loanModel: Fixture['loanModel'];
  beforeEach(async () => {
    ({ service, userModel, profileModel, loanModel } =
      await createLoanFixture());
  });
  describe('checkEligibility', () => {
    it('1. BORROWER + VERIFIED + PIN + no severe debt + valid score => eligible', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({
        ...baseProfile,
        creditScore: 500,
      });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(true);
      expect(result.reasons).toHaveLength(0);
    });

    it('2. score = 500 => eligible', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile, creditScore: 500 });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(true);
    });

    it('3. score = 454 => not eligible because the limit is zero', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile, creditScore: 454 });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(false);
      expect(result.reasons).toContain('CREDIT_SCORE_INSUFFICIENT');
    });

    it('4. INVESTOR => not eligible', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser, roles: ['INVESTOR'] });
      profileModel.exec.mockResolvedValue({ ...baseProfile });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(false);
      expect(result.reasons).toContain('NOT_BORROWER');
    });

    it('5. eKYC NOT_VERIFIED => not eligible', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser, ekycStatus: 'PENDING' });
      profileModel.exec.mockResolvedValue({ ...baseProfile });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(false);
      expect(result.reasons).toContain('EKYC_NOT_VERIFIED');
    });

    it('6. PIN not configured => not eligible', async () => {
      userModel.exec.mockResolvedValue({
        ...baseUser,
        transactionPinHash: null,
      });
      profileModel.exec.mockResolvedValue({ ...baseProfile });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(false);
      expect(result.reasons).toContain('TRANSACTION_PIN_NOT_CONFIGURED');
    });

    it('7. current Debt Group 3 => not eligible', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile, debtGroup: 3 });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(false);
      expect(result.reasons).toContain('SEVERE_DELINQUENCY');
    });

    it('8. current Debt Group 4 => not eligible', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile, debtGroup: 4 });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(false);
      expect(result.reasons).toContain('SEVERE_DELINQUENCY');
    });

    it('9. current Debt Group 5 => not eligible', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile, debtGroup: 5 });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(false);
      expect(result.reasons).toContain('SEVERE_DELINQUENCY');
    });

    it('10. current Debt Group 2 => does not trigger severe-debt block', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile, debtGroup: 2 });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(true);
      expect(result.reasons).not.toContain('SEVERE_DELINQUENCY');
    });

    it('11. new borrower without current debt treats missing debtGroup as clean baseline', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile, debtGroup: null });
      loanModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(0),
      });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(true);
      expect(result.reasons).not.toContain('RISK_DATA_UNAVAILABLE');
    });

    it('11b. active loan with missing debtGroup fails closed', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({ ...baseProfile, debtGroup: null });
      loanModel.countDocuments.mockReturnValue({
        exec: jest.fn().mockResolvedValue(1),
      });
      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(false);
      expect(result.reasons).toContain('RISK_DATA_UNAVAILABLE');
    });

    it('blocks an unverified group 1 even when the previous score was sufficient', async () => {
      userModel.exec.mockResolvedValue(baseUser);
      profileModel.exec.mockResolvedValue({
        ...baseProfile,
        debtGroupVerificationPending: true,
      });
      await expect(service.checkEligibility('user-1')).resolves.toMatchObject({
        eligible: false,
        reasons: ['RISK_DATA_UNAVAILABLE'],
      });
    });

    it('12. missing credit score defaults to the neutral score', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser });
      profileModel.exec.mockResolvedValue({
        ...baseProfile,
        creditScore: null,
      });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(true);
    });

    it('13. disabled user => correct behavior if applicable', async () => {
      userModel.exec.mockResolvedValue({ ...baseUser, status: 'BANNED' });
      profileModel.exec.mockResolvedValue({ ...baseProfile });

      const result = await service.checkEligibility('user-1');
      expect(result.eligible).toBe(false);
      expect(result.reasons).toContain('ACCOUNT_NOT_ACTIVE');
    });

    it('14. user not found throws AppException', async () => {
      userModel.exec.mockResolvedValue(null);

      await expect(service.checkEligibility('user-1')).rejects.toThrow(
        AppException,
      );
    });
  });
});
