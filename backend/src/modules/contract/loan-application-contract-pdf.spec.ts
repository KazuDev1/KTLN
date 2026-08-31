import {
  renderLoanApplicationContractPdf,
  sha256ContractPdf,
} from './loan-application-contract-pdf';
import type { LoanApplicationDocumentData } from './loan-application-document-data';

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
    // Legal-contract template: parties + ĐIỀU 1-4 fill the first pages,
    // then the 60-installment schedule paginates across the remaining pages.
    expect(serialized).toContain('/Count 4');
    expect(sha256ContractPdf(pdf)).toMatch(/^[a-f0-9]{64}$/);
  });

  it.each([3, 12, 24])(
    'renders a canonical dossier with %s repayment periods',
    (periods) => {
      const data: LoanApplicationDocumentData = {
        contractId: 'contract-canonical',
        loanId: 'loan-canonical',
        version: 2,
        generatedAt: new Date('2026-08-19T00:00:00.000Z'),
        borrower: {
          borrowerId: 'borrower-canonical',
          fullName:
            'A very long borrower name used to validate wrapping in the dossier',
          dateOfBirth: '1990-01-01T00:00:00.000Z',
          citizenIdMasked: '0922******47',
          phoneNumber: '+84900000001',
          email: 'borrower@example.com',
          address:
            'A long current address that must wrap cleanly instead of overflowing the A4 page',
          ekycStatus: 'APPROVED',
        },
        loan: {
          productId: 1,
          productName: 'P2P Consumer Loan',
          productShortName: 'P2PC',
          purposeCategory: 'PERSONAL',
          purpose: 'Purchase equipment for work',
          amount: 2_000_000,
          currency: 'VND',
          termMonths: periods,
          requestedInterestRatePerPeriod: 1.5,
          annualInterestRate: 18,
          interestCalculationMethod: 'Equal installments',
          amortizationType: 'Equal installments',
          interestType: 'Flat',
          expectedDisbursementDate: '2026-08-20T00:00:00.000Z',
          installmentCount: periods,
        },
        repaymentSummary: {
          principal: 2_000_000,
          totalInterest: 60_000,
          platformFee: 20_000,
          totalFees: 20_000,
          totalCost: 80_000,
          totalRepayment: 2_080_000,
        },
        repaymentSchedule: Array.from({ length: periods }, (_, index) => ({
          installmentNumber: index + 1,
          dueDate: '2026-09-01T00:00:00.000Z',
          principal: 100_000,
          interest: 3_000,
          fee: 0,
          total: 103_000,
        })),
        supportingDocuments: [
          {
            originalFileName: 'hoa-don.pdf',
            mimeType: 'application/pdf',
            uploadedAt: '2026-08-19T00:00:00.000Z',
          },
        ],
        signature: {
          status: 'ACTIVE',
          method: 'SMART_CA',
          signer: 'borrower-canonical',
          signedAt: '2026-08-19T00:00:00.000Z',
          transactionReference: 'mock-transaction-1',
          environment: 'MOCK',
          certificateStatus: 'NOT_AVAILABLE_IN_MOCK',
        },
        integrity: {
          documentHash:
            'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789',
          hashAlgorithm: 'SHA-256',
          previewFingerprint: 'preview-canonical',
        },
      };
      const pdf = renderLoanApplicationContractPdf(data);
      const serialized = pdf.toString('ascii');
      expect(serialized).toContain('/Subtype /Type0');
      // Windows hosts embed Arial, Linux CI embeds Liberation Sans.
      expect(serialized).toMatch(/\/BaseFont \/(Arial|LiberationSans)/);
      // Word-style legal body spans two pages, appendices add one more.
      expect(serialized).toContain('/Count 3');
      expect(pdf.length).toBeGreaterThan(1_000);
    },
  );

  it('renders the no-document fallback and handwritten/pending signature states', () => {
    const pdf = renderLoanApplicationContractPdf({
      contractId: 'contract-pending',
      loanId: 'loan-pending',
      version: 1,
      generatedAt: new Date('2026-08-19T00:00:00.000Z'),
      borrower: {
        borrowerId: 'borrower-pending',
        fullName: 'Borrower Pending',
        dateOfBirth: null,
        citizenIdMasked: null,
        phoneNumber: null,
        email: null,
        address: null,
        ekycStatus: 'APPROVED',
      },
      loan: {
        productId: null,
        productName: null,
        productShortName: null,
        purposeCategory: null,
        purpose: '',
        amount: 100_000,
        currency: 'VND',
        termMonths: 3,
        requestedInterestRatePerPeriod: null,
        annualInterestRate: 18,
        interestCalculationMethod: null,
        amortizationType: null,
        interestType: null,
        expectedDisbursementDate: null,
        installmentCount: 3,
      },
      repaymentSummary: {
        principal: 100_000,
        totalInterest: 1_500,
        platformFee: 500,
        totalFees: 500,
        totalCost: 2_000,
        totalRepayment: 102_000,
      },
      repaymentSchedule: [1, 2, 3].map((installmentNumber) => ({
        installmentNumber,
        dueDate: null,
        principal: 33_333,
        interest: 500,
        fee: 0,
        total: 33_833,
      })),
      supportingDocuments: [],
      signature: {
        status: 'PENDING',
        method: 'HANDWRITTEN',
        signer: null,
        signedAt: null,
        transactionReference: null,
        environment: null,
        certificateStatus: null,
      },
      integrity: {
        documentHash: null,
        hashAlgorithm: 'SHA-256',
        previewFingerprint: 'preview-pending',
      },
    });
    const serialized = pdf.toString('ascii');
    expect(serialized).toContain('/Subtype /Type0');
    // Windows hosts embed Arial, Linux CI embeds Liberation Sans.
    expect(serialized).toMatch(/\/BaseFont \/(Arial|LiberationSans)/);
  });

  it('embeds a Unicode ToUnicode map for Vietnamese borrower data', () => {
    const pdf = renderLoanApplicationContractPdf({
      borrower: {
        citizenIdMasked: null,
        dateOfBirth: null,
        fullName: 'Nguy\u0103n V\u0103n \u00c1',
        phoneNumber: null,
      },
      contractId: 'unicode-contract',
      generatedAt: new Date('2026-08-19T00:00:00.000Z'),
      loanId: 'unicode-loan',
      terms: {
        amount: 100_000,
        annualInterestRate: 18,
        currency: 'VND',
        expectedDisbursementDate: null,
        platformFee: 0,
        previewFingerprint: 'unicode-preview',
        purpose: '',
        repaymentSchedule: [],
        termMonths: 3,
        totalInterest: 0,
        totalRepayment: 100_000,
      },
      version: 1,
    });
    expect(pdf.toString('ascii')).toContain('<0103>');
  });
});
