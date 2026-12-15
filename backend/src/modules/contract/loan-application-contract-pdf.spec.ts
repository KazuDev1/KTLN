import {
  renderLoanApplicationContractPdf,
  sha256ContractPdf,
} from './loan-application-contract-pdf';
import type { LoanApplicationDocumentData } from './loan-application-document-data';
import { DEFAULT_EARLY_SETTLEMENT_POLICY } from '@modules/loan/early-settlement.policy';
import { LEGAL_PAGE_SPEC } from './pdf/pdf-engine';

async function readBodyPages(pdf: Buffer): Promise<string[]> {
  const { getDocument } = require('pdfjs-dist/legacy/build/pdf.js');
  const document = await getDocument({
    data: new Uint8Array(pdf),
    disableWorker: true,
  }).promise;
  try {
    const pages: string[] = [];
    for (let page = 1; page <= document.numPages; page++) {
      const content = await (await document.getPage(page)).getTextContent();
      // A page footer can interrupt a sentence that continues on the next page.
      const body: string[] = [];
      const footer: string[] = [];
      for (const item of content.items) {
        if (!item.str) continue;
        const target =
          item.transform[5] <= LEGAL_PAGE_SPEC.footerY + 1 ? footer : body;
        target.push(item.str);
      }
      expect(footer.join(' ')).toContain(
        `Trang ${page} / ${document.numPages}`,
      );
      pages.push(body.join(' ').replace(/\s+/g, ' ').trim());
    }
    return pages;
  } finally {
    await document.destroy();
  }
}

describe('loan application contract PDF', () => {
  it('renders accepted early settlement terms in new application and final agreements', async () => {
    const data: LoanApplicationDocumentData = {
      contractId: 'early-policy-contract',
      loanId: 'loan-1',
      version: 1,
      generatedAt: new Date('2026-01-01'),
      borrower: {
        borrowerId: 'borrower',
        fullName: 'Borrower',
        dateOfBirth: null,
        citizenIdMasked: null,
        phoneNumber: null,
        email: null,
        address: null,
        ekycStatus: 'APPROVED',
      },
      loan: {
        productId: 1,
        productName: 'Loan',
        productShortName: 'Loan',
        purposeCategory: null,
        purpose: 'Education',
        amount: 100_000_000,
        currency: 'VND',
        termMonths: 12,
        requestedInterestRatePerPeriod: 1,
        annualInterestRate: 12,
        interestCalculationMethod: null,
        amortizationType: null,
        interestType: null,
        expectedDisbursementDate: '2026-01-01',
        installmentCount: 1,
      },
      repaymentSummary: {
        principal: 100_000_000,
        totalInterest: 12_000_000,
        platformFee: 0,
        totalFees: 0,
        totalCost: 12_000_000,
        totalRepayment: 112_000_000,
        earlySettlementPolicy: DEFAULT_EARLY_SETTLEMENT_POLICY,
      },
      repaymentSchedule: [
        {
          installmentNumber: 1,
          dueDate: '2027-01-01',
          principal: 100_000_000,
          interest: 12_000_000,
          fee: 0,
          total: 112_000_000,
        },
      ],
      supportingDocuments: [],
      signature: {
        status: 'PENDING',
        method: null,
        signer: null,
        signedAt: null,
        transactionReference: null,
        environment: null,
        certificateStatus: null,
      },
      integrity: {
        documentHash: null,
        hashAlgorithm: 'SHA-256',
        previewFingerprint: 'accepted-preview',
      },
    };
    for (const final of [false, true]) {
      if (final)
        data.finalAgreement = {
          finalizedAt: '2026-01-01',
          lenders: [],
          borrowerAcceptance: {
            signatureId: 'sig',
            sourceDocumentId: 'signed',
            sourceDocumentVersion: 1,
            sourceDocumentHash: 'hash',
            signedAt: '2026-01-01',
            verificationMethod: null,
            verificationReference: null,
          },
        };
      const pdf = renderLoanApplicationContractPdf(data);
      const text = (await readBodyPages(pdf)).join(' ');
      expect(text).toContain('Bên B có quyền tất toán trước hạn');
      expect(text).toContain('dư nợ gốc còn lại tại ngày tất toán');
      expect(text).toContain('Phí trả nợ trước hạn');
      expect(text).toContain('lãi chậm trả trên tiền lãi');
      expect(text).toContain('Điều chỉnh kỳ hạn trả nợ');
      expect(text).toContain('Gia hạn nợ (Loan Extension)');
      expect(text).toContain('chính sách nợ xấu/default nội bộ');
      expect(text).not.toContain('phí phạt khi trả chậm');
      expect(text).toContain('Chính sách phiên bản 1');
      expect(text).toContain('>75–100%: 5%');
      expect(text).toContain('>50–75%: 3%');
      expect(text).toContain('>25–50%: 2%');
      expect(text).toContain('>0–25%: 1%');
      expect(text).toContain('chính sách/thỏa thuận của sản phẩm');
      expect(text).toContain('từ ngày đáo hạn trở đi không thu phí');
      expect(text).toContain('100% cho nhà đầu tư');
    }
  });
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
    // Formal legal layout puts Phụ lục A cleanly on its own page and paginates
    // the 60-installment schedule cleanly with repeating headers.
    expect(serialized).toMatch(/\/Count [4-7]/);
    expect(sha256ContractPdf(pdf)).toMatch(/^[a-f0-9]{64}$/);
  });

  it('formats floating-point interest rates cleanly without IEEE-754 noise', async () => {
    const pdf = renderLoanApplicationContractPdf({
      borrower: {
        citizenIdMasked: '079094****82',
        dateOfBirth: '1994-05-18T00:00:00.000Z',
        fullName: 'Nguyễn Văn Kiểm Thử',
        phoneNumber: '+84901234567',
      },
      contractId: 'float-contract',
      generatedAt: new Date('2026-12-02T08:00:00.000Z'),
      loanId: 'float-loan',
      terms: {
        amount: 50_000_000,
        annualInterestRate: 14.399999999999999,
        currency: 'VND',
        expectedDisbursementDate: '2026-12-05T00:00:00.000Z',
        platformFee: 750_000,
        previewFingerprint: 'float-fp',
        purpose: 'Education',
        repaymentSchedule: [],
        termMonths: 12,
        totalInterest: 3_960_000,
        totalRepayment: 53_960_000,
      },
      version: 1,
    });
    const text = (await readBodyPages(pdf)).join(' ');
    expect(text).toContain('14,4%/năm');
    expect(text).not.toContain('14.399999999999999');
  });

  it.each([3, 12, 24])(
    'renders a canonical dossier with %s repayment periods',
    async (periods) => {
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
          amount: periods * 100_000,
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
          principal: periods * 100_000,
          totalInterest: periods * 3_000,
          platformFee: 20_000,
          totalFees: 20_000,
          totalCost: periods * 3_000 + 20_000,
          totalRepayment: periods * 103_000,
        },
        repaymentSchedule: Array.from({ length: periods }, (_, index) => ({
          installmentNumber: index + 1,
          dueDate: new Date(Date.UTC(2026, 8 + index, 1)).toISOString(),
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
      // Windows hosts embed Times New Roman (legal serif), Linux CI embeds Liberation/DejaVu.
      expect(serialized).toMatch(
        /\/BaseFont \/(TimesNewRoman|LiberationSerif|DejaVuSerif|Arial|LiberationSans)/,
      );
      const pages = await readBodyPages(pdf);
      expect([3, 4]).toContain(pages.length);
      expect(pages[1]).toContain('Đã ký điện tử bằng SmartCA');
      expect(pages[1]).toContain('borrower-canonical');
      expect(pages[2]).toMatch(/^PHỤ LỤC A/);
      const appendices = pages.slice(2).join(' ');
      const schedule = appendices.split('Tổng cộng')[0];
      expect(schedule.match(/103\.000 VND/g)).toHaveLength(periods);
      expect(appendices).toContain('Tổng cộng');
      expect(appendices).toContain('PHỤ LỤC B');
      expect(appendices).toContain('hoa-don.pdf');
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
    // Windows hosts embed Times New Roman (legal serif), Linux CI embeds Liberation/DejaVu.
    expect(serialized).toMatch(
      /\/BaseFont \/(TimesNewRoman|LiberationSerif|DejaVuSerif|Arial|LiberationSans)/,
    );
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
