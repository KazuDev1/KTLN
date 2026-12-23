import { createHash } from 'crypto';

import type { LoanApplicationDocumentData } from './loan-application-document-data';
import { PdfDocumentBuilder } from './pdf/pdf-engine';
import {
  cleanFloat,
  formatAmountInWords,
  formatCurrency,
  formatDate,
  formatDateTime,
  formatInterestRate,
  formatPercentage,
} from './pdf/pdf-formatting';

/** Kept for compatibility with the first PDF renderer API. */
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

type PdfInput = LoanApplicationDocumentData | LoanApplicationContractPdfInput;

function categoryLabel(value: string | null): string {
  const labels: Record<string, string> = {
    PERSONAL: 'Chi tiêu cá nhân',
    HOMEIMPROVEMENT: 'Cải thiện nhà ở',
    VENTURE: 'Kinh doanh',
  };
  return value ? (labels[value] ?? value) : 'Chưa phân loại';
}

function interestMethodLabel(value: string | null): string {
  if (!value) return 'Theo lịch trả nợ tại Phụ lục A';
  const labels: Record<string, string> = {
    'Equal installments': 'Trả góp đều hàng tháng',
    'Reducing balance': 'Tính trên dư nợ giảm dần',
    Flat: 'Lãi tính trên số gốc',
    'amortizationType.equal.installments': 'Trả góp đều hàng tháng',
    'amortizationType.equal.principal': 'Trả gốc đều hàng tháng',
    'interestType.declining.balance': 'Tính trên dư nợ giảm dần',
    'interestType.flat': 'Lãi tính trên số gốc',
  };
  return labels[value] ?? value;
}

function normalizeInput(input: PdfInput): LoanApplicationDocumentData {
  if ('loan' in input && 'repaymentSummary' in input) return input;
  const legacy = input;
  return {
    contractId: legacy.contractId,
    loanId: legacy.loanId,
    version: legacy.version,
    generatedAt: legacy.generatedAt,
    borrower: {
      borrowerId: '',
      fullName: legacy.borrower.fullName,
      dateOfBirth: legacy.borrower.dateOfBirth,
      citizenIdMasked: legacy.borrower.citizenIdMasked,
      phoneNumber: legacy.borrower.phoneNumber,
      email: null,
      address: null,
      ekycStatus: null,
    },
    loan: {
      productId: null,
      productName: null,
      productShortName: null,
      purposeCategory: null,
      purpose: legacy.terms.purpose,
      amount: legacy.terms.amount,
      currency: legacy.terms.currency,
      termMonths: legacy.terms.termMonths,
      requestedInterestRatePerPeriod: null,
      annualInterestRate: legacy.terms.annualInterestRate,
      interestCalculationMethod: null,
      amortizationType: null,
      interestType: null,
      expectedDisbursementDate: legacy.terms.expectedDisbursementDate,
      installmentCount: legacy.terms.repaymentSchedule.length,
    },
    repaymentSummary: {
      principal: legacy.terms.amount,
      totalInterest: legacy.terms.totalInterest,
      platformFee: legacy.terms.platformFee,
      totalFees: legacy.terms.platformFee,
      totalCost: legacy.terms.totalInterest + legacy.terms.platformFee,
      totalRepayment: legacy.terms.totalRepayment,
    },
    repaymentSchedule: legacy.terms.repaymentSchedule.map((row) => ({
      installmentNumber: row.installmentNumber,
      dueDate: row.dueDate,
      principal: row.principal,
      interest: row.interest,
      fee: 0,
      total: row.total,
    })),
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
      previewFingerprint: legacy.terms.previewFingerprint,
    },
  };
}

function renderSignatureColumns(
  doc: PdfDocumentBuilder,
  data: LoanApplicationDocumentData,
) {
  doc.gap(10);
  doc.ensure(150);

  const half = doc.contentWidth / 2;
  const leftCenter = doc.leftX + half / 2;
  const rightCenter = doc.leftX + half + half / 2;
  const topY = doc.currentY;

  const drawCentered = (
    value: string,
    center: number,
    y: number,
    size: number,
    style: 'regular' | 'bold' | 'italic' = 'regular',
    color = doc.palette.ink,
  ) => {
    const font =
      style === 'bold'
        ? doc.boldFont
        : style === 'italic'
          ? doc.italicFont
          : doc.regularFont;
    const width = font.measure(value, size);
    doc.drawText(value, center - width / 2, y, size, { style, color });
  };

  drawCentered('BÊN CHO VAY (BÊN A)', leftCenter, topY, 10.5, 'bold');
  drawCentered('BÊN VAY (BÊN B)', rightCenter, topY, 10.5, 'bold');

  drawCentered(
    data.finalAgreement
      ? '(Xác nhận tham gia của từng nhà đầu tư)'
      : '(Ký tên, ghi rõ họ tên)',
    leftCenter,
    topY - 15,
    8.5,
    'italic',
    doc.palette.muted,
  );
  drawCentered(
    '(Ký tên, ghi rõ họ tên)',
    rightCenter,
    topY - 15,
    8.5,
    'italic',
    doc.palette.muted,
  );

  // Left signature details
  let leftBottom = topY - 46;
  if (data.finalAgreement) {
    drawCentered(
      'Xem chi tiết xác nhận từng nhà đầu tư bên dưới',
      leftCenter,
      topY - 38,
      8.5,
      'regular',
      doc.palette.muted,
    );
    leftBottom = topY - 56;
  } else {
    drawCentered(
      'Xác định sau khi hoàn tất gọi vốn',
      leftCenter,
      topY - 38,
      8.5,
      'italic',
      doc.palette.subtle,
    );
    leftBottom = topY - 56;
  }

  // Right signature details
  let rightBottom = topY - 46;
  if (data.signature.method === 'HANDWRITTEN') {
    const advance = doc.currentY - (topY - 28);
    if (advance > 0) {
      doc.gap(advance);
    }
    if (
      !doc.signatureImage(
        data.signature.signatureImage,
        rightCenter,
        half - 28,
        52,
      )
    ) {
      drawCentered(
        'Chưa có ảnh chữ ký',
        rightCenter,
        topY - 38,
        8.5,
        'italic',
        doc.palette.subtle,
      );
      rightBottom = topY - 56;
    } else {
      rightBottom = doc.currentY;
    }
  } else if (data.signature.method === 'SMART_CA') {
    const signerName = data.signature.signer || data.borrower.fullName;
    drawCentered(
      'Đã ký điện tử bằng SmartCA',
      rightCenter,
      topY - 38,
      8.8,
      'bold',
      doc.palette.success,
    );
    if (signerName) {
      drawCentered(signerName, rightCenter, topY - 53, 9.2, 'bold');
    }
    if (data.signature.signedAt) {
      drawCentered(
        `Ngày ký: ${formatDate(data.signature.signedAt)}`,
        rightCenter,
        topY - 67,
        8.5,
        'regular',
        doc.palette.muted,
      );
    }
    rightBottom = topY - 82;
  } else {
    drawCentered(
      'Chưa ký',
      rightCenter,
      topY - 38,
      8.5,
      'italic',
      doc.palette.subtle,
    );
    if (data.borrower.fullName) {
      drawCentered(data.borrower.fullName, rightCenter, topY - 68, 9.5, 'bold');
    }
    rightBottom = topY - 82;
  }

  const lowestY = Math.min(leftBottom, rightBottom);
  const splitX = doc.leftX + half;
  doc.line(splitX, topY + 2, splitX, lowestY + 4, doc.palette.border, 0.55);

  const advance = doc.currentY - (lowestY - 14);
  if (advance > 0) doc.gap(advance);
}

function renderFinalAcceptanceSection(
  doc: PdfDocumentBuilder,
  data: LoanApplicationDocumentData,
) {
  if (!data.finalAgreement) return;

  doc.sectionHeading('BẰNG CHỨNG CHỮ KÝ BÊN VAY');
  doc.twoColumnGrid([
    [
      'Mã chữ ký xác nhận',
      data.finalAgreement.borrowerAcceptance.signatureId,
      'Thời điểm ký kết',
      formatDateTime(data.finalAgreement.borrowerAcceptance.signedAt),
    ],
    [
      'Hồ sơ đề nghị gốc',
      `${data.finalAgreement.borrowerAcceptance.sourceDocumentId} (Phiên bản ${data.finalAgreement.borrowerAcceptance.sourceDocumentVersion})`,
      'Phương thức xác thực',
      data.finalAgreement.borrowerAcceptance.verificationMethod ?? 'SMART OTP',
    ],
    [
      'Mã băm hồ sơ gốc',
      data.finalAgreement.borrowerAcceptance.sourceDocumentHash,
      'Thời điểm hoàn tất',
      formatDateTime(data.finalAgreement.finalizedAt),
    ],
  ]);
  doc.gap(6);

  doc.sectionHeading('CÁC BÊN CHO VAY — XÁC NHẬN THAM GIA');
  const lenders = data.finalAgreement.lenders;
  if (lenders.length === 0) {
    doc.paragraph('Chưa có dữ liệu chấp nhận của nhà đầu tư.', {
      size: 9.8,
      color: doc.palette.muted,
      afterGap: 8,
    });
    return;
  }

  lenders.forEach((lender, index) => {
    doc.ensure(125);
    doc.paragraph(
      `Nhà đầu tư ${index + 1}: ${lender.displayName || lender.investorId}`,
      { size: 10.2, style: 'bold', color: doc.palette.accent, afterGap: 4 },
    );
    doc.twoColumnGrid([
      [
        'Số tiền góp vốn',
        formatCurrency(lender.amount, lender.currency),
        'Ngày ký / xác nhận',
        formatDateTime(lender.acceptedAt),
      ],
      [
        'Phương thức ký',
        lender.signatureMethod === 'SMART_CA'
          ? 'Ký điện tử bằng SmartCA'
          : lender.signatureMethod === 'AUTO_INVEST_MANDATE' ||
              lender.verificationMethod === 'AUTO_INVEST_MANDATE'
            ? 'Ủy quyền đầu tư tự động'
            : 'Chữ ký tay điện tử',
        'Phương thức xác thực',
        lender.verificationMethod ?? 'SMART OTP',
      ],
      [
        'Mã khoản đầu tư',
        lender.investmentId,
        'Mã tham chiếu xác thực',
        lender.verificationReference ?? '—',
      ],
    ]);
    if (lender.signatureMethod === 'SMART_CA') {
      doc.paragraph(
        `Xác nhận ký điện tử SmartCA ngày ${formatDate(lender.acceptedAt)}.`,
        { size: 8.8, style: 'italic', color: doc.palette.muted, afterGap: 6 },
      );
    } else if (
      lender.signatureMethod === 'AUTO_INVEST_MANDATE' ||
      lender.verificationMethod === 'AUTO_INVEST_MANDATE'
    ) {
      doc.paragraph(
        `Xác nhận tự động theo Thỏa thuận ủy quyền (${lender.verificationReference ?? 'AUTO_INVEST_MANDATE'}) ngày ${formatDate(lender.acceptedAt)}.`,
        { size: 8.8, style: 'italic', color: doc.palette.muted, afterGap: 6 },
      );
    } else if (
      !doc.signatureImage(
        lender.signatureImage,
        doc.leftX + doc.contentWidth / 2,
        160,
        48,
      )
    ) {
      doc.paragraph('Chưa có ảnh chữ ký tay.', {
        size: 8.8,
        style: 'italic',
        color: doc.palette.subtle,
        afterGap: 6,
      });
    }
  });
}

function renderDocument(data: LoanApplicationDocumentData): Buffer {
  const doc = new PdfDocumentBuilder('legal');
  const currency = data.loan.currency || 'VND';
  const generated = data.generatedAt;
  const signingDateLine = `Hôm nay, ngày ${generated.getUTCDate()} tháng ${
    generated.getUTCMonth() + 1
  } năm ${generated.getUTCFullYear()}`;
  const disbursement = formatDate(data.loan.expectedDisbursementDate);

  const lastDueRow = [...data.repaymentSchedule]
    .reverse()
    .find((row) => row.dueDate);
  let maturity = formatDate(lastDueRow?.dueDate ?? null);
  if (maturity === '…/…/……' && data.loan.expectedDisbursementDate) {
    const start = new Date(data.loan.expectedDisbursementDate);
    if (!Number.isNaN(start.getTime())) {
      maturity = formatDate(
        new Date(
          Date.UTC(
            start.getUTCFullYear(),
            start.getUTCMonth() + data.loan.termMonths,
            start.getUTCDate(),
          ),
        ),
      );
    }
  }

  // Document Header (Legal Monograph Hierarchy)
  doc.centerText('CỘNG HÒA XÃ HỘI CHỦ NGHĨA VIỆT NAM', 12, {
    style: 'bold',
    lineGap: 4,
  });
  doc.centerText('Độc lập - Tự do - Hạnh phúc', 10.5, {
    style: 'bold',
    underline: true,
    underlineWidth: 138,
    lineGap: 16,
  });

  const isAgreement = Boolean(data.finalAgreement || data.parties);
  doc.centerText(
    isAgreement ? 'HỢP ĐỒNG KHOẢN VAY' : 'ĐỀ NGHỊ VAY & CAM KẾT ĐIỀU KHOẢN',
    15.5,
    { style: 'bold', lineGap: 8 },
  );

  doc.documentMetadataStrip([
    { label: 'Mã hợp đồng', value: data.contractId },
    { label: 'Phiên bản', value: `Phiên bản ${data.version}` },
    { label: 'Ngày lập văn bản', value: formatDate(data.generatedAt) },
  ]);

  doc.paragraph(`${signingDateLine}. Thông tin các bên tham gia giao dịch:`, {
    size: 10.3,
    style: 'italic',
    color: doc.palette.muted,
    afterGap: 8,
  });

  // Parties Information
  doc.sectionHeading('BÊN CHO VAY (BÊN A)', 'I');
  doc.paragraph(
    isAgreement
      ? 'Bên A gồm các nhà đầu tư được ghi nhận tại mục Các bên cho vay xác nhận tham gia cho vay dưới đây.'
      : 'Thông tin Bên cho vay được xác định sau khi khoản vay hoàn tất gọi vốn và được ghi nhận chính thức trong Hợp đồng khoản vay.',
    { size: 10.3, afterGap: 10 },
  );

  doc.sectionHeading('BÊN VAY (BÊN B)', 'II');
  const borrowerRows: Array<{
    label: string;
    value: string | null | undefined;
  }> = [
    { label: 'Họ và tên:', value: data.borrower.fullName },
    {
      label: 'Ngày sinh:',
      value: data.borrower.dateOfBirth
        ? formatDate(data.borrower.dateOfBirth)
        : null,
    },
    { label: 'Số CCCD/CMND:', value: data.borrower.citizenIdMasked },
    { label: 'Địa chỉ liên hệ:', value: data.borrower.address },
    { label: 'Số điện thoại:', value: data.borrower.phoneNumber },
  ];
  if (data.borrower.email) {
    borrowerRows.push({ label: 'Email:', value: data.borrower.email });
  }
  doc.keyValueRows(borrowerRows);

  doc.paragraph(
    isAgreement
      ? 'Các bên cùng thống nhất xác nhận các điều khoản của Hợp đồng khoản vay dưới đây:'
      : 'Bên B đề nghị vay vốn và xác nhận đã đọc, hiểu rõ toàn bộ các điều khoản áp dụng nếu khoản vay được xác lập:',
    { size: 10.3, style: 'bold', afterGap: 8 },
  );

  // Contract Clauses (Legal content preserved verbatim)
  doc.clauseHeading(1, 'ĐỐI TƯỢNG CỦA HỢP ĐỒNG');
  doc.subClause(
    '1.1',
    `${isAgreement ? 'Số tiền vay' : 'Số tiền đề nghị vay'}: ${formatCurrency(data.loan.amount, currency)} (bằng chữ: ${formatAmountInWords(data.loan.amount)} đồng chẵn).`,
  );
  doc.subClause(
    '1.2',
    `Mục đích vay: ${data.loan.purpose?.trim() || 'Chưa ghi nhận'}.`,
  );
  doc.subClause(
    '1.3',
    `Sản phẩm vay: ${data.loan.productName?.trim() || 'Sản phẩm vay tiêu chuẩn PERA'}${data.loan.purposeCategory ? ` - nhóm mục đích ${categoryLabel(data.loan.purposeCategory)}` : ''}.`,
  );

  doc.clauseHeading(2, 'THỜI HẠN VÀ PHƯƠNG THỨC VAY');
  doc.subClause(
    '2.1',
    `Thời hạn vay: ${data.loan.termMonths} tháng. Ngày giải ngân dự kiến: ${disbursement}. Ngày đáo hạn theo lịch trả nợ: ${maturity}.`,
  );
  doc.subClause(
    '2.2',
    'Khoản vay được giải ngân bằng chuyển khoản vào tài khoản của Bên B sau khi đáp ứng điều kiện giải ngân. Phí khấu trừ và số tiền thực nhận được ghi tại mục 3.5.',
  );
  doc.subClause(
    '2.3',
    'Bên B thanh toán gốc và lãi theo từng kỳ bằng chuyển khoản. Số tiền và ngày đến hạn của từng kỳ được ghi tại Phụ lục A.',
  );

  doc.clauseHeading(3, 'LÃI SUẤT');
  doc.subClause(
    '3.1',
    `Các bên thỏa thuận lãi suất cho toàn bộ số tiền vay nêu trên là ${formatInterestRate(data.loan.annualInterestRate, data.loan.requestedInterestRatePerPeriod)}.`,
  );
  doc.subClause(
    '3.2',
    `Phương thức tính lãi: ${interestMethodLabel(data.loan.interestCalculationMethod)}.` +
      (data.loan.amortizationType === 'amortizationType.equal.principal'
        ? ' Tiền gốc được chia đều theo kỳ, phần chênh lệch do làm tròn được điều chỉnh vào kỳ cuối.'
        : ''),
  );
  doc.subClause(
    '3.3',
    `Trước khi hợp đồng này hết hạn vào ngày ${maturity}, nếu bên B muốn tiếp tục vay thì phải báo trước trong thời gian 30 ngày và nhận được sự đồng ý bằng văn bản của bên A.`,
  );
  doc.subClause(
    '3.4',
    'Khi gốc đến hạn chưa được thanh toán và chuyển nợ quá hạn, lãi trên dư nợ gốc quá hạn bằng 150% lãi suất trong hạn, tính trên phần gốc áp dụng và thời gian chậm trả. Lãi đến hạn chưa thanh toán được theo dõi riêng; lãi chậm trả trên tiền lãi áp dụng theo chính sách của khoản vay đã thỏa thuận. Hai thành phần này không được gọi chung là phạt vi phạm.',
  );
  const netDisbursement =
    data.repaymentSummary.netDisbursementAmount ??
    data.repaymentSummary.principal - data.repaymentSummary.platformFee;
  doc.subClause(
    '3.5',
    `Phí nền tảng: ${formatCurrency(data.repaymentSummary.platformFee, currency)}; thu một lần tại thời điểm giải ngân. Số tiền Bên B thực nhận sau khi khấu trừ phí là ${formatCurrency(netDisbursement, currency)}.`,
  );

  const earlyPolicy = data.repaymentSummary.earlySettlementPolicy;
  if (earlyPolicy) {
    const tiers = earlyPolicy.tiers
      .map(
        (tier) =>
          `>${cleanFloat(tier.minRatio * 100, 2)}–${cleanFloat(tier.maxRatio * 100, 2)}%: ${cleanFloat(tier.rate * 100, 2)}%`,
      )
      .join('; ');
    doc.subClause(
      '3.6',
      `Bên B có quyền tất toán trước hạn. Phí trả nợ trước hạn bằng dư nợ gốc còn lại tại ngày tất toán nhân tỷ lệ phí theo thời hạn còn lại / tổng thời hạn (tính theo ngày). Đây là chính sách/thỏa thuận của sản phẩm. Chính sách phiên bản ${earlyPolicy.policyVersion}: ${earlyPolicy.enabled ? tiers : 'không thu phí'}. Ngày tất toán từ ngày đáo hạn trở đi không thu phí trả nợ trước hạn. Phí được phân bổ ${formatPercentage(earlyPolicy.investorSharePercent)} cho nhà đầu tư và ${formatPercentage(earlyPolicy.platformSharePercent)} cho nền tảng. Lãi đến hạn chưa thanh toán và lãi phát sinh chưa đến hạn được thanh toán theo số liệu Core Banking, không cộng lặp; lãi trên dư nợ gốc quá hạn và lãi chậm trả trên tiền lãi được theo dõi riêng; phạt vi phạm khác chỉ áp dụng khi có thỏa thuận riêng xác định hành vi vi phạm. Chính sách đã ký không thay đổi khi cấu hình quản trị thay đổi.`,
    );
  }
  doc.subClause(
    '3.7',
    'Điều chỉnh kỳ hạn trả nợ (Repayment Schedule Adjustment / Reschedule) là thay đổi kỳ trả nợ nhưng không làm thay đổi ngày đáo hạn. Gia hạn nợ (Loan Extension) là kéo dài thời hạn cho vay, với ngày đáo hạn mới sau ngày đáo hạn ban đầu; phải có thỏa thuận riêng của các bên. Gia hạn thời hạn gọi vốn không phải gia hạn nợ.',
  );
  doc.subClause(
    '3.8',
    'Việc chuyển nợ quá hạn được theo dõi theo từng nghĩa vụ đến hạn chưa thanh toán. DEFAULTED từ ngưỡng mặc định 91 ngày thuộc chính sách nợ xấu/default nội bộ của hệ thống, không được mô tả là ngưỡng bắt buộc theo pháp luật. Phân loại rủi ro không tự làm tăng lãi hoặc phí và không làm mất nghĩa vụ trả nợ.',
  );

  doc.clauseHeading(4, 'THỎA THUẬN CỦA CÁC BÊN');
  doc.subClause(
    '4.1',
    'Những chi phí có liên quan đến việc vay nợ như: phí, thù lao công chứng, phí chuyển tiền… bên B có trách nhiệm thanh toán.',
  );
  doc.subClause(
    '4.2',
    'Các bên tự chịu trách nhiệm trước pháp luật về việc giao và nhận tài sản vay.',
  );
  doc.subClause(
    '4.3',
    'Bên A cam đoan số tiền cho vay trên là tài sản hợp pháp và thuộc quyền sở hữu của bên A.',
  );
  doc.subClause(
    '4.4',
    'Việc vay và cho vay số tiền nêu trên là hoàn toàn tự nguyện, không bị lừa dối, không bị ép buộc, không nhằm trốn tránh bất kỳ nghĩa vụ nào của bên A.',
  );
  doc.subClause(
    '4.5',
    'Bên B cam kết sử dụng tiền vay vào đúng mục đích tại Điều 1 của Hợp đồng này.',
  );
  doc.subClause(
    '4.6',
    'Bên B cam kết trả tiền (tiền gốc và tiền lãi) đúng hạn, chỉ được gia hạn khi có sự chấp thuận của bên A bằng văn bản (nếu có sau này); trường hợp chậm trả thì bên B chấp nhận chịu mọi khoản lãi phạt, lãi quá hạn… theo quy định pháp luật (nếu có).',
  );
  doc.subClause(
    '4.7',
    'Các bên cam kết thực hiện đúng theo Hợp đồng này. Nếu bên nào vi phạm Hợp đồng này thì bên đó sẽ chịu hoàn toàn trách nhiệm trước pháp luật.',
  );
  doc.subClause(
    '4.8',
    'Trong quá trình thực hiện hợp đồng, nếu có tranh chấp xảy ra, hai bên cùng nhau thương lượng, giải quyết trên nguyên tắc tôn trọng quyền lợi của nhau. Nếu không giải quyết được thì một trong hai bên có quyền khởi kiện yêu cầu Tòa án có thẩm quyền giải quyết theo quy định của pháp luật.',
  );
  doc.subClause(
    '4.9',
    'Bên B xác nhận đã đọc đầy đủ thông tin khoản vay, đã xem lịch trả nợ dự kiến tại Phụ lục A và đồng ý sử dụng các thông tin trên cho mục đích thẩm định hồ sơ.',
  );

  // Keep the closing paragraph (43pt), notice (69pt) and signature block
  // (10pt gap + 150pt reservation) together on longer agreements.
  doc.ensure(43 + 69 + 10 + 150);
  doc.gap(4);
  doc.paragraph(
    'Hợp đồng này có hiệu lực kể từ ngày ký và được lập thành 02 (hai) bản chính có giá trị pháp lý như nhau, mỗi bên giữ 01 (một) bản để thực hiện.',
    { size: 10.2, afterGap: 10 },
  );

  doc.noticeBox(
    'GHI CHÚ',
    '(1) Hình thức vay hoặc trả lãi có thể bằng tiền mặt hoặc chuyển khoản. Nếu bằng chuyển khoản thì nêu rõ số tài khoản, ngân hàng và tên chủ tài khoản.',
  );

  if (data.parties) {
    doc.newPage();
    doc.sectionHeading('CÁC BÊN CHO VAY — XÁC NHẬN THAM GIA');
    for (const party of data.parties) {
      doc.ensure(party.image ? 235 : 160);
      if (party.role === 'BORROWER') doc.sectionHeading('BÊN VAY');
      const rows: [string, string, string, string][] = [
        [
          'Họ tên',
          party.displayName,
          party.role === 'BORROWER' ? 'Số tiền vay' : 'Số tiền góp vốn',
          formatCurrency(party.amount, currency),
        ],
        [
          party.role === 'BORROWER' ? 'Vai trò' : 'Tỷ lệ góp vốn',
          party.role === 'BORROWER'
            ? 'Người vay'
            : formatPercentage((100 * party.amount) / data.loan.amount),
          'Mã bên tham gia',
          party.id,
        ],
      ];
      if (party.signedAt)
        rows.push([
          'Thời điểm ký',
          formatDateTime(party.signedAt),
          'Phương thức ký',
          party.method === 'SMART_CA' ? 'SmartCA' : 'Chữ ký tay điện tử',
        ]);
      doc.twoColumnGrid(rows);
      if (party.image)
        doc.signatureImage(
          party.image,
          doc.leftX + doc.contentWidth / 2,
          160,
          48,
        );
      doc.gap(12);
    }
    if (data.integrity.documentHash)
      doc.keyValueRows([
        { label: 'SHA-256 của bản gốc', value: data.integrity.documentHash },
      ]);
  } else {
    renderSignatureColumns(doc, data);
    renderFinalAcceptanceSection(doc, data);
  }

  // Phụ lục A always starts on a fresh page so tables remain clean & cohesive.
  doc.newPage();
  doc.sectionHeading('PHỤ LỤC A: THÔNG TIN KHOẢN VAY VÀ LỊCH TRẢ NỢ DỰ KIẾN');

  doc.paragraph(
    `Mã khoản vay: ${data.loanId} · Thời hạn: ${data.loan.termMonths} tháng · Lãi suất: ${formatInterestRate(data.loan.annualInterestRate, data.loan.requestedInterestRatePerPeriod)}`,
    { size: 9.8, style: 'italic', color: doc.palette.muted, afterGap: 10 },
  );

  const summaryRightWidth = 175;
  doc.table({
    headers: ['Hạng mục tài chính', 'Giá trị'],
    rows: [
      [
        'Số tiền vay gộp',
        formatCurrency(
          data.repaymentSummary.grossPrincipal ??
            data.repaymentSummary.principal,
          currency,
        ),
      ],
      ['Tiền gốc', formatCurrency(data.repaymentSummary.principal, currency)],
      ['Số tiền thực nhận sau phí', formatCurrency(netDisbursement, currency)],
      [
        'Tổng tiền lãi dự kiến',
        formatCurrency(data.repaymentSummary.totalInterest, currency),
      ],
      [
        'Phí nền tảng',
        formatCurrency(data.repaymentSummary.platformFee, currency),
      ],
      [
        'Tổng chi phí',
        formatCurrency(data.repaymentSummary.totalCost, currency),
      ],
      [
        'TỔNG TIỀN PHẢI TRẢ',
        formatCurrency(data.repaymentSummary.totalRepayment, currency),
      ],
    ],
    widths: [doc.contentWidth - summaryRightWidth, summaryRightWidth],
    alignments: ['left', 'right'],
    highlightLastRow: true,
    fontSize: 9,
  });

  if (data.repaymentSchedule.length > 0) {
    doc.ensure(60);
    doc.paragraph('Bảng lịch trả nợ dự kiến theo từng kỳ:', {
      size: 10.2,
      style: 'bold',
      color: doc.palette.accent,
      afterGap: 8,
    });

    // Column widths sum cleanly to contentWidth (469pt)
    const schedWidths = [32, 77, 92, 88, 76, 104];
    const totalPrincipal = data.repaymentSchedule.reduce(
      (sum, row) => sum + Number(row.principal || 0),
      0,
    );
    const totalInterest = data.repaymentSchedule.reduce(
      (sum, row) => sum + Number(row.interest || 0),
      0,
    );
    const totalFee = data.repaymentSchedule.reduce(
      (sum, row) => sum + Number(row.fee || 0),
      0,
    );
    const totalAmount = data.repaymentSchedule.reduce(
      (sum, row) => sum + Number(row.total || 0),
      0,
    );

    doc.table({
      headers: ['Kỳ', 'Ngày đến hạn', 'Tiền gốc', 'Tiền lãi', 'Phí', 'Tổng kỳ'],
      rows: data.repaymentSchedule.map((row) => [
        String(row.installmentNumber),
        formatDate(row.dueDate),
        formatCurrency(row.principal, currency),
        formatCurrency(row.interest, currency),
        formatCurrency(row.fee, currency),
        formatCurrency(row.total, currency),
      ]),
      summaryRow: [
        '',
        'Tổng cộng',
        formatCurrency(totalPrincipal, currency),
        formatCurrency(totalInterest, currency),
        formatCurrency(totalFee, currency),
        formatCurrency(totalAmount, currency),
      ],
      widths: schedWidths,
      alignments: ['center', 'center', 'right', 'right', 'right', 'right'],
      repeatHeader: true,
      fontSize: 8.4,
    });
  }

  if (!data.parties) {
    doc.sectionHeading('PHỤ LỤC B: TÀI LIỆU CHỨNG MINH MỤC ĐÍCH VAY');
    if (data.supportingDocuments.length === 0) {
      doc.paragraph('Người vay không cung cấp tài liệu bổ sung.', {
        size: 9.8,
        style: 'italic',
        color: doc.palette.muted,
        afterGap: 10,
      });
    } else {
      doc.table({
        headers: ['STT', 'Tên tài liệu', 'Định dạng', 'Ngày tải lên'],
        rows: data.supportingDocuments.map((document, index) => [
          String(index + 1),
          document.originalFileName,
          document.mimeType,
          formatDate(document.uploadedAt),
        ]),
        widths: [34, 215, 130, 90],
        alignments: ['center', 'left', 'left', 'center'],
        fontSize: 8.6,
      });
    }

    if (!data.finalAgreement) {
      doc.ensure(95);
      doc.sectionHeading('THÔNG TIN XÁC THỰC TÀI LIỆU');
      const hashDisplay = data.integrity.documentHash
        ? `${data.integrity.documentHash.slice(0, 16)}...${data.integrity.documentHash.slice(-16)}`
        : 'Được tính và lưu trong bản ghi hợp đồng';
      doc.twoColumnGrid([
        [
          'Phiên bản hợp đồng',
          `Phiên bản ${data.version}`,
          'Thuật toán băm',
          data.integrity.hashAlgorithm,
        ],
        [
          'Mã băm tài liệu (SHA-256)',
          hashDisplay,
          'Thời điểm tạo',
          formatDateTime(data.generatedAt),
        ],
        [
          'Mã giao dịch chữ ký',
          data.signature.transactionReference ?? 'Chưa phát sinh',
          'Môi trường ký',
          data.signature.environment ?? 'Chưa phát sinh',
        ],
      ]);
    }
  }
  doc.addFooter(
    `PERA P2P Lending · HĐ: ${data.contractId} · Phiên bản ${data.version}`,
  );
  return doc.toBuffer();
}

export function renderLoanApplicationContractPdf(input: PdfInput): Buffer {
  return renderDocument(normalizeInput(input));
}

export function sha256ContractPdf(pdf: Buffer): string {
  return createHash('sha256').update(pdf).digest('hex');
}
