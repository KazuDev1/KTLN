import { createHash } from 'crypto';

export type LoanApplicationContractPdfInput = {
  borrower: {
    dateOfBirth: string | null;
    fullName: string;
    phoneNumber: string | null;
    citizenIdMasked: string | null;
  };
  contractId: string;
  generatedAt: Date;
  loanId: string;
  terms: {
    amount: number;
    annualInterestRate: number;
    currency: string;
    expectedDisbursementDate: string | null;
    platformFee: number;
    previewFingerprint: string;
    purpose: string;
    repaymentSchedule: Array<{
      dueDate: string | null;
      installmentNumber: number;
      interest: number;
      principal: number;
      total: number;
    }>;
    termMonths: number;
    totalInterest: number;
    totalRepayment: number;
  };
  version: number;
};

const toAscii = (value: string) =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/đ/g, 'd')
    .replace(/Đ/g, 'D')
    .replace(/\u0111/g, 'd')
    .replace(/\u0110/g, 'D')
    .replace(/[^\x20-\x7e]/g, '?');

const pdfText = (value: string) =>
  toAscii(value).replace(/\\/g, '\\\\').replace(/\(/g, '\\(').replace(/\)/g, '\\)');

const money = (value: number, currency: string) =>
  `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(value)} ${currency}`;

const date = (value: Date | string | null) =>
  value ? new Date(value).toISOString().slice(0, 10) : 'Not available';

/**
 * Small self-contained PDF writer for the KLTN contract. It intentionally
 * avoids a document-engine dependency while producing a real, immutable PDF.
 */
export function renderLoanApplicationContractPdf(input: LoanApplicationContractPdfInput): Buffer {
  const terms = input.terms;
  const lines = [
    'P2P LENDING - LOAN APPLICATION CONTRACT',
    `Contract ID: ${input.contractId}    Version: ${input.version}`,
    `Loan application ID: ${input.loanId}`,
    `Generated at: ${date(input.generatedAt)}`,
    '',
    'BORROWER',
    `Full name: ${input.borrower.fullName}`,
    `Date of birth: ${date(input.borrower.dateOfBirth)}`,
    `Phone: ${input.borrower.phoneNumber ?? 'Not available'}`,
    `Citizen ID (masked): ${input.borrower.citizenIdMasked ?? 'Not available'}`,
    '',
    'LOAN TERMS',
    `Principal: ${money(terms.amount, terms.currency)}`,
    `Purpose: ${terms.purpose || 'Personal loan'}`,
    `Term: ${terms.termMonths} months`,
    `Annual interest rate: ${terms.annualInterestRate}%`,
    `Expected disbursement date: ${date(terms.expectedDisbursementDate)}`,
    `Platform fee: ${money(terms.platformFee, terms.currency)}`,
    `Estimated total interest: ${money(terms.totalInterest, terms.currency)}`,
    `Estimated total repayment: ${money(terms.totalRepayment, terms.currency)}`,
    '',
    'ESTIMATED REPAYMENT SCHEDULE',
    'No. | Due date | Principal | Interest | Total',
    ...terms.repaymentSchedule.map((item) =>
      `${item.installmentNumber} | ${date(item.dueDate)} | ${money(item.principal, terms.currency)} | ${money(item.interest, terms.currency)} | ${money(item.total, terms.currency)}`,
    ),
    '',
    'ELECTRONIC CONSENT',
    'By signing, the borrower confirms they have reviewed and agree to this contract version.',
    'This KLTN electronic consent is not a qualified PKI or CA digital signature.',
  ];

  const pageLines = 42;
  const pages = Array.from(
    { length: Math.max(1, Math.ceil(lines.length / pageLines)) },
    (_, index) => lines.slice(index * pageLines, (index + 1) * pageLines),
  );
  const pageObjectIds = pages.map((_, index) => 3 + index * 2);
  const fontObjectId = 3 + pages.length * 2;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${pages.length} >>`,
  ];
  for (let index = 0; index < pages.length; index += 1) {
    const content = [
      'BT',
      '/F1 10 Tf',
      '50 790 Td',
      '14 TL',
      ...pages[index].flatMap((line, lineIndex) => [
        `(${pdfText(line)}) Tj`,
        ...(lineIndex === pages[index].length - 1 ? [] : ['T*']),
      ]),
      'ET',
    ].join('\n');
    const contentObjectId = pageObjectIds[index] + 1;
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 ${fontObjectId} 0 R >> >> /Contents ${contentObjectId} 0 R >>`,
      `<< /Length ${Buffer.byteLength(content, 'ascii')} >>\nstream\n${content}\nendstream`,
    );
  }
  objects.push('<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>');
  let pdf = '%PDF-1.4\n';
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(Buffer.byteLength(pdf, 'ascii'));
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
  });
  const xrefOffset = Buffer.byteLength(pdf, 'ascii');
  pdf += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n`;
  for (let index = 1; index < offsets.length; index += 1) {
    pdf += `${String(offsets[index]).padStart(10, '0')} 00000 n \n`;
  }
  pdf += `trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
  return Buffer.from(pdf, 'ascii');
}

export function sha256ContractPdf(pdf: Buffer): string {
  return createHash('sha256').update(pdf).digest('hex');
}
