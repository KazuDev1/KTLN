import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { resolve } from 'path';

import type { LoanApplicationDocumentData } from './loan-application-document-data';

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
const PAGE_WIDTH = 595;
const PAGE_HEIGHT = 842;
const LEFT = 46;
const RIGHT = PAGE_WIDTH - 46;
const CONTENT_WIDTH = RIGHT - LEFT;
const FOOTER_Y = 29;
const BODY_BOTTOM = 54;
const ACCENT = '0.25 0.20 0.55';
const MUTED = '0.38 0.41 0.48';
const LIGHT = '0.94 0.95 0.98';
const BORDER = '0.78 0.80 0.86';

const toAscii = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, (character) => (character === 'đ' ? 'd' : 'D'))
    .replace(/[^\x20-\x7e]/g, '?');

const displayValue = (value: unknown): string => {
  if (value == null) return '';
  if (
    typeof value === 'string' ||
    typeof value === 'number' ||
    typeof value === 'boolean' ||
    typeof value === 'bigint'
  ) {
    return `${value}`;
  }
  return JSON.stringify(value) ?? '';
};

const asciiPdfText = (value: unknown): string =>
  toAscii(displayValue(value))
    .replace(/\\/g, '\\\\')
    .replace(/\(/g, '\\(')
    .replace(/\)/g, '\\)');

type PdfObject = string | Buffer;
type FontTable = { offset: number; length: number };
type CmapRange = {
  end: number;
  glyphStart: number;
  start: number;
  delta?: number;
  idRangeOffset?: number;
  idRangeOffsetOffset?: number;
};

/**
 * Small TrueType reader used only for the embedded Liberation Sans font that
 * ships with pdfjs-dist. CIDs are the font glyph ids, so the PDF can keep the
 * original Vietnamese Unicode text through a ToUnicode map without adding a
 * new renderer dependency.
 */
class PdfFont {
  readonly embedded: boolean;
  private readonly bytes: Buffer;
  private readonly cmapRanges: CmapRange[] = [];
  private format4Buffer: Buffer | null = null;
  private unitsPerEm = 1000;
  private readonly widths = new Map<number, number>();
  private readonly usedGlyphs = new Map<number, number>();
  private readonly metrics: {
    bbox: [number, number, number, number];
    ascent: number;
    descent: number;
    capHeight: number;
  } = {
    bbox: [0, -200, 1000, 900],
    ascent: 900,
    descent: -200,
    capHeight: 700,
  };

  private constructor(filePath: string | null) {
    try {
      this.bytes = filePath ? readFileSync(filePath) : Buffer.alloc(0);
      this.embedded = this.bytes.length > 0;
      if (this.embedded) this.parse();
    } catch {
      this.bytes = Buffer.alloc(0);
      this.embedded = false;
    }
  }

  static load(fileName: string): PdfFont {
    let filePath: string;
    try {
      filePath = require.resolve(`pdfjs-dist/standard_fonts/${fileName}`);
    } catch {
      filePath = resolve(
        __dirname,
        '../../../node_modules/pdfjs-dist/standard_fonts',
        fileName,
      );
    }
    return new PdfFont(filePath);
  }

  static fallback(): PdfFont {
    return new PdfFont(null);
  }

  private tableDirectory(): Map<string, FontTable> {
    const tables = new Map<string, FontTable>();
    const count = this.bytes.readUInt16BE(4);
    for (let index = 0; index < count; index += 1) {
      const offset = 12 + index * 16;
      const tag = this.bytes.toString('ascii', offset, offset + 4);
      tables.set(tag, {
        offset: this.bytes.readUInt32BE(offset + 8),
        length: this.bytes.readUInt32BE(offset + 12),
      });
    }
    return tables;
  }

  private parse() {
    const tables = this.tableDirectory();
    const head = tables.get('head');
    const hhea = tables.get('hhea');
    const hmtx = tables.get('hmtx');
    const maxp = tables.get('maxp');
    if (head) {
      const offset = head.offset;
      const units = this.bytes.readUInt16BE(offset + 18);
      this.unitsPerEm = units || 1000;
      this.metrics.bbox = [
        this.bytes.readInt16BE(offset + 36),
        this.bytes.readInt16BE(offset + 38),
        this.bytes.readInt16BE(offset + 40),
        this.bytes.readInt16BE(offset + 42),
      ];
    }
    if (hhea) {
      const offset = hhea.offset;
      this.metrics.ascent = this.bytes.readInt16BE(offset + 4);
      this.metrics.descent = this.bytes.readInt16BE(offset + 6);
    }
    if (hmtx && hhea && maxp) {
      const metricCount = this.bytes.readUInt16BE(hhea.offset + 34);
      const glyphCount = this.bytes.readUInt16BE(maxp.offset + 4);
      let lastAdvance = 0;
      for (let glyph = 0; glyph < glyphCount; glyph += 1) {
        const metric = Math.min(glyph, metricCount - 1);
        const metricOffset = hmtx.offset + metric * 4;
        if (glyph < metricCount)
          lastAdvance = this.bytes.readUInt16BE(metricOffset);
        this.widths.set(
          glyph,
          Math.round((lastAdvance * 1000) / (this.unitsPerEm || 1000)),
        );
      }
    }
    const cmap = tables.get('cmap');
    if (!cmap) return;
    const cmapOffset = cmap.offset;
    const records = this.bytes.readUInt16BE(cmapOffset + 2);
    const candidates: Array<{ offset: number; format: number; score: number }> =
      [];
    for (let index = 0; index < records; index += 1) {
      const recordOffset = cmapOffset + 4 + index * 8;
      const platform = this.bytes.readUInt16BE(recordOffset);
      const encoding = this.bytes.readUInt16BE(recordOffset + 2);
      const subtableOffset =
        cmapOffset + this.bytes.readUInt32BE(recordOffset + 4);
      const format = this.bytes.readUInt16BE(subtableOffset);
      const score =
        (format === 12 ? 20 : format === 4 ? 10 : 0) +
        (platform === 3 ? 4 : platform === 0 ? 3 : 0) +
        (encoding === 10 ? 2 : encoding === 1 ? 1 : 0);
      if (score > 0) candidates.push({ offset: subtableOffset, format, score });
    }
    const selected = candidates.sort(
      (left, right) => right.score - left.score,
    )[0];
    if (!selected) return;
    if (selected.format === 12) {
      const groupCount = this.bytes.readUInt32BE(selected.offset + 12);
      for (let index = 0; index < groupCount; index += 1) {
        const offset = selected.offset + 16 + index * 12;
        this.cmapRanges.push({
          start: this.bytes.readUInt32BE(offset),
          end: this.bytes.readUInt32BE(offset + 4),
          glyphStart: this.bytes.readUInt32BE(offset + 8),
        });
      }
    } else if (selected.format === 4) {
      this.format4Buffer = this.bytes;
      const segmentCount = this.bytes.readUInt16BE(selected.offset + 6) / 2;
      const endOffset = selected.offset + 14;
      const startOffset = endOffset + segmentCount * 2 + 2;
      const deltaOffset = startOffset + segmentCount * 2;
      const rangeOffset = deltaOffset + segmentCount * 2;
      for (let index = 0; index < segmentCount; index += 1) {
        this.cmapRanges.push({
          start: this.bytes.readUInt16BE(startOffset + index * 2),
          end: this.bytes.readUInt16BE(endOffset + index * 2),
          glyphStart: 0,
          delta: this.bytes.readInt16BE(deltaOffset + index * 2),
          idRangeOffset: this.bytes.readUInt16BE(rangeOffset + index * 2),
          idRangeOffsetOffset: rangeOffset + index * 2,
        });
      }
    }
  }

  private glyphFor(codePoint: number): number {
    for (const range of this.cmapRanges) {
      if (codePoint < range.start || codePoint > range.end) continue;
      if (range.idRangeOffset === undefined || range.idRangeOffset === 0) {
        return ((codePoint + (range.delta ?? 0)) & 0xffff) >>> 0;
      }
      if (!this.format4Buffer || range.idRangeOffsetOffset === undefined)
        return 0;
      const glyphOffset =
        range.idRangeOffsetOffset +
        range.idRangeOffset +
        2 * (codePoint - range.start);
      if (glyphOffset + 2 > this.format4Buffer.length) return 0;
      const glyph = this.format4Buffer.readUInt16BE(glyphOffset);
      return glyph ? ((glyph + (range.delta ?? 0)) & 0xffff) >>> 0 : 0;
    }
    return 0;
  }

  encode(value: unknown): string {
    const text = displayValue(value);
    if (!this.embedded) return asciiPdfText(text);
    let hex = '';
    for (const character of text) {
      const codePoint = character.codePointAt(0) ?? 63;
      const glyph = this.glyphFor(codePoint);
      if (glyph) {
        this.usedGlyphs.set(glyph, codePoint);
        hex += glyph.toString(16).padStart(4, '0');
        continue;
      }
      // The bundled Liberation Sans build does not contain every Vietnamese
      // precomposed vowel. Render those as a safe base character instead of
      // a missing-glyph box; supported characters still retain their Unicode
      // ToUnicode mapping above.
      const fallback = toAscii(character) || '?';
      for (const fallbackCharacter of fallback) {
        const fallbackCodePoint = fallbackCharacter.codePointAt(0) ?? 63;
        const fallbackGlyph =
          this.glyphFor(fallbackCodePoint) || this.glyphFor(63);
        if (!this.usedGlyphs.has(fallbackGlyph)) {
          this.usedGlyphs.set(fallbackGlyph, fallbackCodePoint);
        }
        hex += fallbackGlyph.toString(16).padStart(4, '0');
      }
    }
    return `<${hex}>`;
  }

  toUnicodeStream(): Buffer {
    const entries = [...this.usedGlyphs.entries()];
    const lines = [
      '/CIDInit /ProcSet findresource begin',
      '12 dict begin',
      'begincmap',
      '/CIDSystemInfo << /Registry (Adobe) /Ordering (UCS) /Supplement 0 >> def',
      '/CMapName /Adobe-Identity-UCS def',
      '/CMapType 2 def',
      '1 begincodespacerange',
      '<0000> <FFFF>',
      'endcodespacerange',
      `${entries.length} beginbfchar`,
      ...entries.map(([glyph, codePoint]) => {
        const unicode = String.fromCodePoint(codePoint)
          .split('')
          .map((character) =>
            character.charCodeAt(0).toString(16).padStart(4, '0'),
          )
          .join('');
        return `<${glyph.toString(16).padStart(4, '0')}> <${unicode}>`;
      }),
      'endbfchar',
      'endcmap',
      'CMapName currentdict /CMap defineresource pop',
      'end',
      'end',
    ];
    return Buffer.from(lines.join('\n'), 'ascii');
  }

  toWidthArray(): string {
    const values = [...this.usedGlyphs.keys()]
      .sort((left, right) => left - right)
      .map((glyph) => `${glyph} [${this.widths.get(glyph) ?? 600}]`);
    return `[${values.join(' ')}]`;
  }

  toPdfObjects(ids: {
    cid: number;
    descriptor: number;
    file: number;
    toUnicode: number;
    type0: number;
  }): PdfObject[] {
    const [xMin, yMin, xMax, yMax] = this.metrics.bbox.map((value) =>
      Math.round((value * 1000) / (this.unitsPerEm || 1000)),
    );
    const ascent = Math.round(
      (this.metrics.ascent * 1000) / (this.unitsPerEm || 1000),
    );
    const descent = Math.round(
      (this.metrics.descent * 1000) / (this.unitsPerEm || 1000),
    );
    const capHeight = Math.round(
      (this.metrics.capHeight * 1000) / (this.unitsPerEm || 1000),
    );
    const baseFont = '/LiberationSans';
    const descriptor = `<< /Type /FontDescriptor /FontName ${baseFont} /Flags 32 /FontBBox [${xMin} ${yMin} ${xMax} ${yMax}] /ItalicAngle 0 /Ascent ${ascent} /Descent ${descent} /CapHeight ${capHeight} /StemV 80 /FontFile2 ${ids.file} 0 R >>`;
    const cidFont = `<< /Type /Font /Subtype /CIDFontType2 /BaseFont ${baseFont} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${ids.descriptor} 0 R /DW 600 /W ${this.toWidthArray()} /CIDToGIDMap /Identity >>`;
    const type0 = `<< /Type /Font /Subtype /Type0 /BaseFont ${baseFont} /Encoding /Identity-H /DescendantFonts [${ids.cid} 0 R] /ToUnicode ${ids.toUnicode} 0 R >>`;
    const file = Buffer.concat([
      Buffer.from(`<< /Length ${this.bytes.length} >>\nstream\n`, 'ascii'),
      this.bytes,
      Buffer.from('\nendstream', 'ascii'),
    ]);
    const toUnicode = Buffer.concat([
      Buffer.from(
        `<< /Length ${this.toUnicodeStream().length} >>\nstream\n`,
        'ascii',
      ),
      this.toUnicodeStream(),
      Buffer.from('\nendstream', 'ascii'),
    ]);
    return [type0, cidFont, descriptor, file, toUnicode];
  }
}

const safeNumber = (value: unknown): number => {
  const number = Number(value);
  return Number.isFinite(number) ? number : 0;
};

const money = (value: unknown, currency: string): string =>
  `${new Intl.NumberFormat('en-US', { maximumFractionDigits: 0 }).format(safeNumber(value))} ${currency}`;

const shortDate = (value: string | null): string => {
  if (!value) return 'Not available';
  const parsed = new Date(value);
  if (Number.isNaN(parsed.getTime())) return 'Not available';
  return parsed.toISOString().slice(0, 10);
};

const categoryLabel = (value: string | null): string => {
  const labels: Record<string, string> = {
    PERSONAL: 'Chi ti\u00eau c\u00e1 nh\u00e2n',
    HOMEIMPROVEMENT: 'C\u1ea3i thi\u1ec7n nh\u00e0 \u1edf',
    VENTURE: 'Kinh doanh',
  };
  return value ? (labels[value] ?? value) : 'Not available';
};

const wrapPlain = (value: unknown, maxChars: number): string[] => {
  const source = displayValue(value);
  if (!source) return [''];
  const words = source.split(/\s+/);
  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    if (!line) {
      line = word;
    } else if (`${line} ${word}`.length <= maxChars) {
      line += ` ${word}`;
    } else {
      lines.push(line);
      line = word;
    }
  }
  if (line) lines.push(line);
  return lines.length ? lines : [''];
};

function normalizeInput(input: PdfInput): LoanApplicationDocumentData {
  if ('loan' in input && 'repaymentSummary' in input) return input;
  const legacy = input;
  return {
    contractId: legacy.contractId,
    loanId: legacy.loanId,
    version: legacy.version,
    generatedAt: legacy.generatedAt,
    borrower: {
      borrowerId: 'Not available',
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

type Page = { commands: string[] };

class PdfLayout {
  readonly pages: Page[] = [];
  private page: Page;
  private y = PAGE_HEIGHT - 48;

  constructor(
    private readonly regularFont: PdfFont,
    private readonly boldFont: PdfFont,
  ) {
    this.page = { commands: [] };
    this.pages.push(this.page);
  }

  private newPage() {
    this.page = { commands: [] };
    this.pages.push(this.page);
    this.y = PAGE_HEIGHT - 48;
  }

  ensure(height: number) {
    if (this.y - height < BODY_BOTTOM) this.newPage();
  }

  gap(height = 8) {
    this.y -= height;
  }

  encode(value: unknown, bold = false): string {
    return (bold ? this.boldFont : this.regularFont).encode(value);
  }

  text(
    value: unknown,
    x = LEFT,
    size = 9,
    options: { bold?: boolean; color?: string } = {},
  ) {
    const color = options.color ?? '0.12 0.13 0.17';
    const font = options.bold ? '/F2' : '/F1';
    const pdfFont = options.bold ? this.boldFont : this.regularFont;
    const lines = wrapPlain(
      value,
      Math.max(35, Math.floor((RIGHT - x) / (size * 0.48))),
    );
    this.ensure(lines.length * (size + 4));
    lines.forEach((line) => {
      this.page.commands.push(
        `${color} rg BT ${font} ${size} Tf ${x} ${this.y.toFixed(2)} Td ${pdfFont.encode(line)} Tj ET`,
      );
      this.y -= size + 4;
    });
  }

  absoluteText(
    value: unknown,
    x: number,
    y: number,
    size = 9,
    bold = false,
    color = '0.12 0.13 0.17',
  ) {
    const font = bold ? '/F2' : '/F1';
    this.page.commands.push(
      `${color} rg BT ${font} ${size} Tf ${x} ${y} Td ${(bold ? this.boldFont : this.regularFont).encode(value)} Tj ET`,
    );
  }

  line(x1: number, y: number, x2: number, color = BORDER, width = 0.6) {
    this.page.commands.push(
      `${color} RG ${width} w ${x1} ${y.toFixed(2)} m ${x2} ${y.toFixed(2)} l S`,
    );
  }

  box(
    x: number,
    y: number,
    width: number,
    height: number,
    fill = LIGHT,
    stroke = BORDER,
  ) {
    this.page.commands.push(
      `${fill} rg ${stroke} RG 0.6 w ${x} ${y.toFixed(2)} ${width} ${height} re B`,
    );
  }

  section(title: string, roman: string) {
    this.ensure(32);
    this.text(`${roman}. ${title}`, LEFT, 11, { bold: true, color: ACCENT });
    this.line(LEFT, this.y + 2, RIGHT, ACCENT, 0.8);
    this.gap(7);
  }

  twoColumnGrid(rows: Array<[string, string, string, string]>) {
    for (const [leftLabel, leftValue, rightLabel, rightValue] of rows) {
      const leftLines = wrapPlain(leftValue, 42);
      const rightLines = wrapPlain(rightValue, 42);
      const lineCount = Math.max(leftLines.length, rightLines.length);
      const rowHeight = 19 + lineCount * 12;
      this.ensure(rowHeight);
      const x2 = LEFT + CONTENT_WIDTH / 2 + 12;
      this.absoluteText(leftLabel.toUpperCase(), LEFT, this.y, 7, false, MUTED);
      this.absoluteText(rightLabel.toUpperCase(), x2, this.y, 7, false, MUTED);
      leftLines.forEach((line, index) =>
        this.absoluteText(line, LEFT, this.y - 12 - index * 11, 9, true),
      );
      rightLines.forEach((line, index) =>
        this.absoluteText(line, x2, this.y - 12 - index * 11, 9, true),
      );
      this.y -= rowHeight;
    }
  }

  table(headers: string[], rows: string[][], widths: number[]) {
    const rowHeight = 19;
    const drawHeader = () => {
      this.ensure(rowHeight + 3);
      const top = this.y + 4;
      this.box(LEFT, top - rowHeight, CONTENT_WIDTH, rowHeight, LIGHT, BORDER);
      let x = LEFT + 5;
      headers.forEach((header, index) => {
        this.absoluteText(header, x, top - 13, 7, true, ACCENT);
        x += widths[index];
      });
      this.y = top - rowHeight - 1;
    };
    drawHeader();
    for (const row of rows) {
      if (this.y - rowHeight < BODY_BOTTOM) {
        this.newPage();
        drawHeader();
      }
      let x = LEFT + 5;
      row.forEach((value, index) => {
        this.absoluteText(value, x, this.y - 13, 7.5, false);
        x += widths[index];
      });
      this.line(LEFT, this.y - rowHeight, RIGHT, BORDER, 0.35);
      this.y -= rowHeight;
    }
    this.gap(8);
  }
}

function addFooter(layout: PdfLayout, data: LoanApplicationDocumentData) {
  const total = layout.pages.length;
  layout.pages.forEach((page, index) => {
    page.commands.push(
      `${MUTED} RG 0.5 w ${LEFT} ${FOOTER_Y + 14} m ${RIGHT} ${FOOTER_Y + 14} l S`,
    );
    const footer = `P2P Lending | Ho so ${data.loanId} | Page ${index + 1}/${total}`;
    page.commands.push(
      `${MUTED} rg BT /F1 7 Tf ${LEFT} ${FOOTER_Y} Td ${layout.encode(footer)} Tj ET`,
    );
    page.commands.push(
      `${MUTED} rg BT /F1 7 Tf ${RIGHT - 190} ${FOOTER_Y} Td ${layout.encode('Generated automatically by the system')} Tj ET`,
    );
  });
}

function renderDocument(data: LoanApplicationDocumentData): Buffer {
  let regularFont = PdfFont.load('LiberationSans-Regular.ttf');
  let boldFont = PdfFont.load('LiberationSans-Bold.ttf');
  if (!regularFont.embedded || !boldFont.embedded) {
    regularFont = PdfFont.fallback();
    boldFont = PdfFont.fallback();
  }
  const layout = new PdfLayout(regularFont, boldFont);
  const currency = data.loan.currency || 'VND';
  const hashDisplay = data.integrity.documentHash
    ? `${data.integrity.documentHash.slice(0, 12)}...${data.integrity.documentHash.slice(-12)}`
    : 'Computed and stored in the contract record';

  layout.box(
    LEFT,
    PAGE_HEIGHT - 48 - 68,
    CONTENT_WIDTH,
    68,
    '0.96 0.95 1.00',
    ACCENT,
  );
  layout.absoluteText(
    'P2P LENDING',
    LEFT + 14,
    PAGE_HEIGHT - 72,
    10,
    true,
    ACCENT,
  );
  layout.absoluteText(
    'H\u1ed2 S\u01a0 \u0110\u1ec0 NGH\u1eca VAY V\u1ed0N',
    LEFT + 14,
    PAGE_HEIGHT - 91,
    18,
    true,
  );
  layout.absoluteText(
    'Loan Application Agreement',
    LEFT + 14,
    PAGE_HEIGHT - 106,
    8,
    false,
    MUTED,
  );
  layout.gap(82);
  layout.twoColumnGrid([
    ['MA HO SO', data.loanId, 'MA HOP DONG', data.contractId],
    [
      'PHIEN BAN',
      String(data.version),
      'NGAY TAO',
      shortDate(data.generatedAt.toISOString()),
    ],
  ]);

  layout.section('TH\u00d4NG TIN NG\u01af\u1edcI VAY', 'I');
  layout.twoColumnGrid([
    [
      'Ho va ten',
      data.borrower.fullName,
      'Ngay sinh',
      shortDate(data.borrower.dateOfBirth),
    ],
    [
      'So CCCD',
      data.borrower.citizenIdMasked ?? 'Not available',
      'So dien thoai',
      data.borrower.phoneNumber ?? 'Not available',
    ],
    [
      'Email',
      data.borrower.email ?? 'Not available',
      'Dia chi',
      data.borrower.address ?? 'Not available',
    ],
    [
      'Trang thai eKYC',
      data.borrower.ekycStatus ?? 'Not available',
      'Ma nguoi vay',
      data.borrower.borrowerId,
    ],
  ]);

  layout.section('TH\u00d4NG TIN KHO\u1ea2N VAY', 'II');
  layout.twoColumnGrid([
    [
      'San pham vay',
      data.loan.productName ?? 'Not available',
      'Ma san pham',
      data.loan.productShortName ?? 'Not available',
    ],
    [
      'Nhom muc dich vay',
      categoryLabel(data.loan.purposeCategory),
      'Muc dich cu the',
      data.loan.purpose || 'Not available',
    ],
    [
      'So tien de nghi',
      money(data.loan.amount, currency),
      'Ky han',
      `${data.loan.termMonths} thang`,
    ],
    [
      'Lai suat / ky',
      data.loan.requestedInterestRatePerPeriod == null
        ? 'Not available'
        : `${data.loan.requestedInterestRatePerPeriod}%`,
      'Lai suat danh nghia / nam',
      `${data.loan.annualInterestRate}%`,
    ],
    [
      'Phuong thuc tinh lai',
      data.loan.interestCalculationMethod ?? 'Not available',
      'Ngay du kien giai ngan',
      shortDate(data.loan.expectedDisbursementDate),
    ],
    [
      'So ky thanh toan',
      String(data.loan.installmentCount),
      'Tien te',
      currency,
    ],
    ['So tai lieu chung minh', String(data.supportingDocuments.length), '', ''],
  ]);

  layout.section('T\u1ed4NG QUAN CHI PH\u00cd KHO\u1ea2N VAY', 'III');
  layout.table(
    ['Hang muc', 'Gia tri'],
    [
      ['Tien goc', money(data.repaymentSummary.principal, currency)],
      [
        'Tong tien lai du kien',
        money(data.repaymentSummary.totalInterest, currency),
      ],
      ['Phi nen tang', money(data.repaymentSummary.platformFee, currency)],
      ['Tong chi phi', money(data.repaymentSummary.totalCost, currency)],
      [
        'TONG TIEN PHAI TRA',
        money(data.repaymentSummary.totalRepayment, currency),
      ],
    ],
    [CONTENT_WIDTH - 180, 175],
  );

  layout.section('L\u1ecaCH TR\u1ea2 N\u1ee2 D\u1ef0 KI\u1ebeN', 'IV');
  layout.table(
    ['Ky', 'Ngay den han', 'Goc', 'Lai', 'Phi', 'Tong'],
    data.repaymentSchedule.map((row) => [
      String(row.installmentNumber),
      shortDate(row.dueDate),
      money(row.principal, currency),
      money(row.interest, currency),
      money(row.fee, currency),
      money(row.total, currency),
    ]),
    [30, 91, 91, 91, 91, 91],
  );
  layout.table(
    [
      'Tong cong',
      money(data.repaymentSummary.principal, currency),
      money(data.repaymentSummary.totalInterest, currency),
      money(data.repaymentSummary.totalFees, currency),
      money(data.repaymentSummary.totalRepayment, currency),
    ],
    [],
    [150, 90, 90, 90, 90],
  );

  layout.section(
    'T\u00c0I LI\u1ec6U CH\u1ee8NG MINH M\u1ee4C \u0110\u00cdCH VAY',
    'V',
  );
  if (data.supportingDocuments.length === 0) {
    layout.text('Nguoi vay khong cung cap tai lieu bo sung.', LEFT, 9, {
      color: MUTED,
    });
  } else {
    layout.table(
      ['STT', 'Ten file', 'Loai file', 'Ngay upload'],
      data.supportingDocuments.map((document, index) => [
        String(index + 1),
        document.originalFileName,
        document.mimeType,
        shortDate(document.uploadedAt),
      ]),
      [30, 250, 115, 100],
    );
  }

  layout.section('X\u00c1C NH\u1eacN C\u1ee6A NG\u01af\u1edcI VAY', 'VI');
  layout.text(
    'Nguoi vay xac nhan rang thong tin da cung cap la dung theo hieu biet cua minh, da doc thong tin khoan vay, da xem lich tra no du kien, hieu day la ho so de nghi vay va dong y su dung thong tin cho muc dich tham dinh ho so.',
    LEFT,
    9,
    { color: MUTED },
  );

  layout.section('TH\u00d4NG TIN K\u00dd H\u1ed2 S\u01a0', 'VII');
  const signatureRows: Array<[string, string, string, string]> = [
    [
      'Trang thai',
      data.signature.status === 'ACTIVE' ? 'Da ky' : 'Chua ky',
      'Phuong thuc',
      data.signature.method ?? 'Chua ky',
    ],
    [
      'Nguoi ky',
      data.signature.signer ?? 'Not available',
      'Thoi gian ky',
      shortDate(data.signature.signedAt),
    ],
    [
      'Transaction reference',
      data.signature.transactionReference ?? 'Not available',
      'Environment',
      data.signature.environment ?? 'Not available',
    ],
  ];
  if (
    data.signature.certificateStatus ||
    data.signature.method === 'SMART_CA'
  ) {
    signatureRows.push([
      'Certificate status',
      data.signature.certificateStatus ?? 'Not available',
      '',
      '',
    ]);
  }
  layout.twoColumnGrid(signatureRows);
  if (data.signature.method === 'SMART_CA')
    layout.text('SmartCA (Mo phong) - khong phai chung thu CA that.', LEFT, 8, {
      color: MUTED,
    });

  layout.section(
    'TH\u00d4NG TIN TO\u00c0N V\u1eb8N T\u00c0I LI\u1ec6U',
    'VIII',
  );
  layout.twoColumnGrid([
    [
      'Contract version',
      String(data.version),
      'Hash algorithm',
      data.integrity.hashAlgorithm,
    ],
    [
      'Document hash',
      hashDisplay,
      'Generated at',
      shortDate(data.generatedAt.toISOString()),
    ],
  ]);
  addFooter(layout, data);

  const pageObjectIds = layout.pages.map((_, index) => 3 + index * 2);
  const fontBaseId = 3 + layout.pages.length * 2;
  const embeddedFonts = regularFont.embedded && boldFont.embedded;
  const fontRegularId = fontBaseId;
  const fontBoldId = embeddedFonts ? fontBaseId + 5 : fontBaseId + 1;
  const objects: PdfObject[] = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${layout.pages.length} >>`,
  ];
  layout.pages.forEach((page, index) => {
    const pageId = pageObjectIds[index];
    const contentId = pageId + 1;
    const content = page.commands.join('\n');
    objects.push(
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${PAGE_WIDTH} ${PAGE_HEIGHT}] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R >> >> /Contents ${contentId} 0 R >>`,
      `<< /Length ${Buffer.byteLength(content, 'ascii')} >>\nstream\n${content}\nendstream`,
    );
  });
  if (embeddedFonts) {
    objects.push(
      ...regularFont.toPdfObjects({
        type0: fontBaseId,
        cid: fontBaseId + 1,
        descriptor: fontBaseId + 2,
        file: fontBaseId + 3,
        toUnicode: fontBaseId + 4,
      }),
      ...boldFont.toPdfObjects({
        type0: fontBaseId + 5,
        cid: fontBaseId + 6,
        descriptor: fontBaseId + 7,
        file: fontBaseId + 8,
        toUnicode: fontBaseId + 9,
      }),
    );
  } else {
    objects.push(
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
      '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
    );
  }

  const chunks: Buffer[] = [
    Buffer.from('%PDF-1.4\n%\xE2\xE3\xCF\xD3\n', 'binary'),
  ];
  const offsets = [0];
  objects.forEach((object, index) => {
    offsets.push(chunks.reduce((total, chunk) => total + chunk.length, 0));
    chunks.push(Buffer.from(`${index + 1} 0 obj\n`, 'ascii'));
    chunks.push(
      typeof object === 'string' ? Buffer.from(object, 'ascii') : object,
    );
    chunks.push(Buffer.from('\nendobj\n', 'ascii'));
  });
  const xrefOffset = chunks.reduce((total, chunk) => total + chunk.length, 0);
  chunks.push(
    Buffer.from(
      `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${offsets
        .slice(1)
        .map((offset) => `${String(offset).padStart(10, '0')} 00000 n \n`)
        .join(
          '',
        )}trailer\n<< /Size ${objects.length + 1} /Root 1 0 R >>\nstartxref\n${xrefOffset}\n%%EOF\n`,
      'ascii',
    ),
  );
  return Buffer.concat(chunks);
}

export function renderLoanApplicationContractPdf(input: PdfInput): Buffer {
  return renderDocument(normalizeInput(input));
}

export function sha256ContractPdf(pdf: Buffer): string {
  return createHash('sha256').update(pdf).digest('hex');
}
