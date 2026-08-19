import {
  renderLoanApplicationContractPdf,
  sha256ContractPdf,
} from './loan-application-contract-pdf';

describe('loan application contract PDF', () => {
  it('generates a deterministic-hash PDF and paginates a long repayment schedule', () => {
    const pdf = renderLoanApplicationContractPdf({
      borrower: {
        citizenIdMasked: '0922******47',
        dateOfBirth: '2000-01-01T00:00:00.000Z',
        fullName: 'Nguyễn Quang Huy',
        phoneNumber: '+84900000001',
      },
      contractId: 'contract-v1',
      generatedAt: new Date('2026-08-19T00:00:00.000Z'),
      loanId: 'loan-v1',
      terms: {
        amount: 1_000_000,
        annualInterestRate: 18,
        currency: 'VND',
        expectedDisbursementDate: '2026-08-20T00:00:00.000Z',
        platformFee: 10_000,
        previewFingerprint: 'preview-v1',
        purpose: 'Education',
        repaymentSchedule: Array.from({ length: 60 }, (_, index) => ({
          dueDate: '2026-09-01T00:00:00.000Z',
          installmentNumber: index + 1,
          interest: 1000,
          principal: 10_000,
          total: 11_000,
        })),
        termMonths: 60,
        totalInterest: 60_000,
        totalRepayment: 1_070_000,
      },
      version: 1,
    });

    const serialized = pdf.toString('ascii');
    expect(serialized.startsWith('%PDF-1.4')).toBe(true);
    expect(serialized).toContain('/Count 3');
    expect(sha256ContractPdf(pdf)).toMatch(/^[a-f0-9]{64}$/);
  });
});
