import {
  renderTransactionReceiptPdf,
  type TransactionReceiptPdfInput,
} from './transaction-receipt-pdf';

describe('transaction-receipt-pdf', () => {
  it('renders a modern banking transaction receipt with clean Vietnamese Unicode and formatted amounts', async () => {
    const sample: TransactionReceiptPdfInput = {
      receiptNumber: 'RCP-2026-000912',
      transactionId: 'TX-DISB-20261202-0912',
      title: 'Xác nhận giải ngân khoản vay',
      transactionType: 'Giải ngân khoản vay P2P',
      statusLabel: 'Thành công',
      statusTone: 'success',
      amount: 50_000_000,
      currency: 'VND',
      feeAmount: 750_000,
      netAmount: 49_250_000,
      occurredAt: '2026-12-02T09:15:00.000Z',
      generatedAt: '2026-12-02T09:16:00.000Z',
      payer: {
        name: 'Tài khoản ký quỹ nền tảng PERA',
        accountLabel: 'Fineract Escrow #1001',
      },
      payee: {
        name: 'Nguyễn Trần Bảo Ngọc Minh Phương',
        accountLabel: 'STK ****8821 - Vietcombank',
      },
      loanReference: 'LN-2026-000184',
      description:
        'Giải ngân khoản vay hợp đồng CT-2026-000184 sau khấu trừ phí nền tảng',
      verificationReference: 'FIN-TX-9901824',
    };

    const pdf = renderTransactionReceiptPdf(sample);
    const { getDocument } = require('pdfjs-dist/legacy/build/pdf.js');
    const doc = await getDocument({
      data: new Uint8Array(pdf),
      disableWorker: true,
    }).promise;
    const content = await (await doc.getPage(1)).getTextContent();
    const text = content.items
      .map((item: { str?: string }) => item.str ?? '')
      .join(' ')
      .replace(/\s+/g, ' ');

    expect(doc.numPages).toBe(1);
    expect(text).toContain('XÁC NHẬN GIẢI NGÂN KHOẢN VAY');
    expect(text).toContain('50.000.000 VND');
    expect(text).toContain('Năm mươi triệu đồng chẵn');
    expect(text).toContain('49.250.000 VND');
    expect(text).toContain('TX-DISB-20261202-0912');
    await doc.destroy();
  });
});
