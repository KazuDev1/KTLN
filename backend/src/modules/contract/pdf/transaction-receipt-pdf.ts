import { PdfDocumentBuilder } from './pdf-engine';
import {
  formatAmountInWords,
  formatCurrency,
  formatDateTime,
} from './pdf-formatting';

export type TransactionReceiptPdfInput = {
  receiptNumber: string;
  transactionId: string;
  title: string;
  transactionType: string;
  statusLabel: string;
  statusTone?: 'success' | 'warning' | 'danger' | 'neutral';
  amount: number;
  currency: string;
  feeAmount?: number | null;
  netAmount?: number | null;
  occurredAt: Date | string;
  generatedAt: Date | string;
  payer: {
    name: string;
    accountLabel?: string | null;
    identifier?: string | null;
  };
  payee: {
    name: string;
    accountLabel?: string | null;
    identifier?: string | null;
  };
  loanReference?: string | null;
  description?: string | null;
  verificationReference?: string | null;
};

/**
 * Modern Banking Transaction Receipt / Disbursement / Settlement Confirmation PDF.
 * Uses the Financial Document Design System (sans-serif, PERA blue accent, tabular values).
 */
export function renderTransactionReceiptPdf(
  input: TransactionReceiptPdfInput,
): Buffer {
  const doc = new PdfDocumentBuilder('financial');
  const currency = input.currency || 'VND';

  // Banking Header Band
  const headerTop = doc.currentY + 6;
  const bandHeight = 46;
  const bandBottom = headerTop - bandHeight;
  doc.rect(doc.leftX, bandBottom, doc.contentWidth, bandHeight, {
    fill: doc.palette.accentSoft,
    stroke: doc.palette.border,
    lineWidth: 0.6,
  });
  doc.rect(doc.leftX, bandBottom, 4, bandHeight, {
    fill: doc.palette.accent,
  });

  doc.drawText('PERA P2P LENDING', doc.leftX + 14, headerTop - 17, 11, {
    style: 'bold',
    color: doc.palette.accent,
  });
  doc.drawText(
    'CHỨNG TỪ XÁC NHẬN GIAO DỊCH ĐIỆN TỬ',
    doc.leftX + 14,
    headerTop - 32,
    8.5,
    { style: 'regular', color: doc.palette.muted },
  );

  const badgeText = input.statusLabel.toUpperCase();
  const badgeColor =
    input.statusTone === 'success'
      ? doc.palette.success
      : input.statusTone === 'warning'
        ? doc.palette.warning
        : input.statusTone === 'danger'
          ? doc.palette.danger
          : doc.palette.muted;
  const badgeW = doc.boldFont.measure(badgeText, 8.5) + 16;
  const badgeX = doc.rightX - 12 - badgeW;
  doc.rect(badgeX, headerTop - 30, badgeW, 18, {
    fill: '1 1 1',
    stroke: badgeColor,
    lineWidth: 0.7,
  });
  doc.drawText(badgeText, badgeX + 8, headerTop - 24, 8.5, {
    style: 'bold',
    color: badgeColor,
  });

  doc.gap(headerTop - bandBottom + 14);

  // Document Title
  doc.centerText(input.title.toUpperCase(), 15, {
    style: 'bold',
    color: doc.palette.ink,
    lineGap: 10,
  });

  doc.documentMetadataStrip([
    { label: 'Mã giao dịch', value: input.transactionId },
    { label: 'Số chứng từ', value: input.receiptNumber },
    { label: 'Thời gian giao dịch', value: formatDateTime(input.occurredAt) },
  ]);

  // Prominent Amount Callout Box
  const amountBoxH = 66;
  const boxTop = doc.currentY + 4;
  const boxBottom = boxTop - amountBoxH;
  doc.rect(doc.leftX, boxBottom, doc.contentWidth, amountBoxH, {
    fill: doc.palette.surfaceBg,
    stroke: doc.palette.border,
    lineWidth: 0.7,
  });
  const labelText = 'SỐ TIỀN GIAO DỊCH';
  const labelW = doc.boldFont.measure(labelText, 8);
  doc.drawText(
    labelText,
    doc.leftX + (doc.contentWidth - labelW) / 2,
    boxTop - 16,
    8,
    { style: 'bold', color: doc.palette.muted },
  );
  const amountStr = formatCurrency(input.amount, currency);
  const amountW = doc.boldFont.measure(amountStr, 18);
  doc.drawText(
    amountStr,
    doc.leftX + (doc.contentWidth - amountW) / 2,
    boxTop - 37,
    18,
    { style: 'bold', color: doc.palette.accent },
  );
  const wordsStr = `Bằng chữ: ${formatAmountInWords(input.amount)} đồng chẵn`;
  const wordsW = doc.italicFont.measure(wordsStr, 8.8);
  doc.drawText(
    wordsStr,
    Math.max(doc.leftX + 10, doc.leftX + (doc.contentWidth - wordsW) / 2),
    boxTop - 54,
    8.8,
    { style: 'italic', color: doc.palette.muted },
  );
  doc.gap(doc.currentY - (boxBottom - 18));

  // Parties & Transaction Breakdown
  doc.sectionHeading('THÔNG TIN CÁC BÊN & CHI TIẾT GIAO DỊCH');

  const payerDesc = [
    input.payer.name,
    input.payer.identifier ? `(${input.payer.identifier})` : null,
    input.payer.accountLabel ?? null,
  ]
    .filter(Boolean)
    .join(' · ');
  const payeeDesc = [
    input.payee.name,
    input.payee.identifier ? `(${input.payee.identifier})` : null,
    input.payee.accountLabel ?? null,
  ]
    .filter(Boolean)
    .join(' · ');

  const rows: string[][] = [
    ['Loại giao dịch', input.transactionType],
    ['Bên chuyển / Nguồn tiền', payerDesc || '—'],
    ['Bên nhận / Thụ hưởng', payeeDesc || '—'],
    ['Số tiền giao dịch', formatCurrency(input.amount, currency)],
  ];
  if (input.feeAmount != null) {
    rows.push(['Phí giao dịch', formatCurrency(input.feeAmount, currency)]);
  }
  if (input.netAmount != null) {
    rows.push([
      'Số tiền thực nhận / quyết toán',
      formatCurrency(input.netAmount, currency),
    ]);
  }
  if (input.loanReference) {
    rows.push(['Hồ sơ / Khoản vay tham chiếu', input.loanReference]);
  }
  if (input.description) {
    rows.push(['Nội dung giao dịch', input.description]);
  }
  if (input.verificationReference) {
    rows.push(['Mã tham chiếu xác thực', input.verificationReference]);
  }

  doc.table({
    headers: ['Thông tin', 'Chi tiết ghi nhận'],
    rows,
    widths: [175, doc.contentWidth - 175],
    alignments: ['left', 'left'],
    fontSize: 9,
    repeatHeader: false,
  });

  doc.noticeBox(
    'LƯU Ý XÁC THỰC CHỨNG TỪ',
    `Chứng từ được khởi tạo từ dữ liệu đối soát hệ thống lúc ${formatDateTime(input.generatedAt)}. Giá trị pháp lý và số liệu hạch toán gắn liền với bản ghi giao dịch gốc trên hệ thống PERA.`,
  );

  doc.addFooter(
    `PERA P2P Lending · Chứng từ: ${input.receiptNumber} · Mã GD: ${input.transactionId}`,
  );
  return doc.toBuffer();
}
