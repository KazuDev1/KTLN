import { createHash } from 'crypto';
import { readFileSync } from 'fs';
import { resolve } from 'path';
import { deflateSync, inflateSync } from 'zlib';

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
const ACCENT = '0.12 0.13 0.17';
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

  static load(fileName: string, isBold = false): PdfFont {
    const candidates = isBold
      ? [
          'C:/Windows/Fonts/arialbd.ttf',
          'C:/Windows/Fonts/tahomabd.ttf',
          '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
        ]
      : [
          'C:/Windows/Fonts/arial.ttf',
          'C:/Windows/Fonts/tahoma.ttf',
          '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
        ];
    for (const fontPath of candidates) {
      try {
        if (require('fs').existsSync(fontPath)) {
          const font = new PdfFont(fontPath);
          if (font.embedded) return font;
        }
      } catch {}
    }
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
      if (range.glyphStart !== undefined) {
        return (range.glyphStart + (codePoint - range.start)) >>> 0;
      }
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

  /** Approximate rendered width in points, using the embedded font metrics. */
  measure(value: unknown, size: number): number {
    const text = displayValue(value);
    if (!this.embedded) return text.length * size * 0.5;
    let total = 0;
    for (const character of text) {
      const glyph = this.glyphFor(character.codePointAt(0) ?? 63);
      total += glyph ? (this.widths.get(glyph) ?? 600) : 600;
    }
    return (total / 1000) * size;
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
    const baseFont = this.bytes.length > 500000 ? '/Arial' : '/LiberationSans';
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
  `${new Intl.NumberFormat('vi-VN', { maximumFractionDigits: 0 }).format(safeNumber(value))} ${currency}`;

const VI_DIGITS = [
  'không',
  'một',
  'hai',
  'ba',
  'bốn',
  'năm',
  'sáu',
  'bảy',
  'tám',
  'chín',
];

/** Reads a 0-999 triple; `full` prefixes the hundreds digit even when it is 0. */
const readTriple = (value: number, full: boolean): string => {
  const hundreds = Math.floor(value / 100);
  const tens = Math.floor((value % 100) / 10);
  const units = value % 10;
  const parts: string[] = [];
  if (hundreds > 0 || full) parts.push(`${VI_DIGITS[hundreds]} trăm`);
  if (tens === 0) {
    if (units > 0 && (hundreds > 0 || full)) parts.push('linh');
  } else if (tens === 1) {
    parts.push('mười');
  } else {
    parts.push(`${VI_DIGITS[tens]} mươi`);
  }
  if (units === 1 && tens >= 2) parts.push('mốt');
  else if (units === 5 && tens >= 1) parts.push('lăm');
  else if (units > 0) parts.push(VI_DIGITS[units]);
  return parts.join(' ');
};

/** Vietnamese legal amount reading, e.g. 1500000 -> "một triệu năm trăm nghìn". */
const toVietnameseWords = (value: number): string => {
  const integer = Math.floor(Math.abs(safeNumber(value)));
  if (integer === 0) return 'không';
  const scales = ['', ' nghìn', ' triệu', ' tỷ'];
  const groups: number[] = [];
  let rest = integer;
  while (rest > 0) {
    groups.push(rest % 1000);
    rest = Math.floor(rest / 1000);
  }
  const chunks: string[] = [];
  for (let index = groups.length - 1; index >= 0; index -= 1) {
    const group = groups[index];
    if (group === 0) continue;
    chunks.push(
      `${readTriple(group, chunks.length > 0)}${scales[Math.min(index, 3)]}`,
    );
  }
  return chunks.join(' ').trim();
};

/** Capitalized words for the "Bằng chữ: … đồng chẵn" clause of ĐIỀU 1. */
const amountInWords = (value: number): string => {
  const words = toVietnameseWords(value);
  return words.charAt(0).toUpperCase() + words.slice(1);
};

/** Vietnamese short date (dd/MM/yyyy) with an ellipsis fallback for unset values. */
const vnDate = (value: Date | string | null): string => {
  const parsed = value == null ? null : new Date(value);
  if (!parsed || Number.isNaN(parsed.getTime())) return '…/…/……';
  const day = String(parsed.getUTCDate()).padStart(2, '0');
  const month = String(parsed.getUTCMonth() + 1).padStart(2, '0');
  return `${day}/${month}/${parsed.getUTCFullYear()}`;
};

const dottedField = (value: unknown, width = 36): string => {
  const rendered = displayValue(value).trim();
  return rendered ? rendered : '.'.repeat(width);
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

type DecodedPng = {
  height: number;
  rgb: Buffer;
  width: number;
};

/** Decode the PNGs emitted by LoanSignaturePad into a PDF-safe RGB image. */
function decodeSignaturePng(input: Buffer | null | undefined): DecodedPng | null {
  if (!input || input.length < 32 || input.readUInt32BE(0) !== 0x89504e47) {
    return null;
  }
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  const idat: Buffer[] = [];
  while (offset + 12 <= input.length) {
    const length = input.readUInt32BE(offset);
    const type = input.toString('ascii', offset + 4, offset + 8);
    const dataStart = offset + 8;
    const dataEnd = dataStart + length;
    if (dataEnd + 4 > input.length) return null;
    const chunk = input.subarray(dataStart, dataEnd);
    if (type === 'IHDR' && chunk.length >= 13) {
      width = chunk.readUInt32BE(0);
      height = chunk.readUInt32BE(4);
      bitDepth = chunk[8];
      colorType = chunk[9];
      if (chunk[10] !== 0 || chunk[11] !== 0 || chunk[12] !== 0) return null;
    } else if (type === 'IDAT') {
      idat.push(chunk);
    } else if (type === 'IEND') {
      break;
    }
    offset = dataEnd + 4;
  }
  if (!width || !height || bitDepth !== 8 || !idat.length || ![2, 6].includes(colorType)) {
    return null;
  }

  try {
    const bytesPerPixel = colorType === 6 ? 4 : 3;
    const rowBytes = width * bytesPerPixel;
    const decoded = inflateSync(Buffer.concat(idat));
    const expected = height * (rowBytes + 1);
    if (decoded.length < expected) return null;
    const rows = Buffer.alloc(height * rowBytes);
    let sourceOffset = 0;
    for (let row = 0; row < height; row += 1) {
      const filter = decoded[sourceOffset++];
      const rowStart = row * rowBytes;
      for (let column = 0; column < rowBytes; column += 1) {
        const raw = decoded[sourceOffset++];
        const left = column >= bytesPerPixel ? rows[rowStart + column - bytesPerPixel] : 0;
        const up = row > 0 ? rows[rowStart - rowBytes + column] : 0;
        const upperLeft = row > 0 && column >= bytesPerPixel
          ? rows[rowStart - rowBytes + column - bytesPerPixel]
          : 0;
        let value = raw;
        if (filter === 1) value = (raw + left) & 0xff;
        else if (filter === 2) value = (raw + up) & 0xff;
        else if (filter === 3) value = (raw + Math.floor((left + up) / 2)) & 0xff;
        else if (filter === 4) {
          const estimate = left + up - upperLeft;
          const pa = Math.abs(estimate - left);
          const pb = Math.abs(estimate - up);
          const pc = Math.abs(estimate - upperLeft);
          const predictor = pa <= pb && pa <= pc ? left : pb <= pc ? up : upperLeft;
          value = (raw + predictor) & 0xff;
        } else if (filter !== 0) {
          return null;
        }
        rows[rowStart + column] = value;
      }
    }

    const rgb = Buffer.alloc(width * height * 3);
    for (let index = 0; index < width * height; index += 1) {
      const source = index * bytesPerPixel;
      const target = index * 3;
      const alpha = colorType === 6 ? rows[source + 3] / 255 : 1;
      rgb[target] = Math.round(rows[source] * alpha + 255 * (1 - alpha));
      rgb[target + 1] = Math.round(rows[source + 1] * alpha + 255 * (1 - alpha));
      rgb[target + 2] = Math.round(rows[source + 2] * alpha + 255 * (1 - alpha));
    }
    return { height, rgb, width };
  } catch {
    return null;
  }
}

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

  signatureImage(image: Buffer | null | undefined, center: number, maxWidth: number, maxHeight: number) {
    const decoded = decodeSignaturePng(image);
    if (!decoded) return false;
    const scale = Math.min(maxWidth / decoded.width, maxHeight / decoded.height);
    const width = Math.max(1, decoded.width * scale);
    const height = Math.max(1, decoded.height * scale);
    this.ensure(height + 18);
    const x = center - width / 2;
    const y = this.y - height;
    const compressed = deflateSync(decoded.rgb).toString('hex').toUpperCase();
    this.page.commands.push(
      `q ${width.toFixed(2)} 0 0 ${height.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm BI /W ${decoded.width} /H ${decoded.height} /CS /RGB /BPC 8 /F [/ASCIIHexDecode /FlateDecode] ID ${compressed}> EI Q`,
    );
    this.y = y - 18;
    return true;
  }

  section(title: string, roman = '') {
    this.ensure(34);
    const heading = `${roman ? `${roman}. ` : ''}${title}`;
    // Rule hugs the heading width instead of spanning the full page, with
    // breathing room below so the first body line never touches it.
    const headingWidth = this.boldFont.measure(heading, 11);
    this.text(heading, LEFT, 11, {
      bold: true,
      color: ACCENT,
    });
    this.line(
      LEFT,
      this.y + 11.5,
      Math.min(RIGHT, LEFT + headingWidth),
      ACCENT,
      0.8,
    );
    this.gap(10);
  }

  /** Single-line centered text (titles, quốc hiệu). */
  centerText(
    value: unknown,
    size = 9,
    options: { bold?: boolean; color?: string; underline?: boolean } = {},
  ) {
    const font = options.bold ? this.boldFont : this.regularFont;
    const color = options.color ?? '0.12 0.13 0.17';
    const source = displayValue(value);
    const width = font.measure(source, size);
    const x = Math.max(LEFT, LEFT + (CONTENT_WIDTH - width) / 2);
    this.ensure(size + 6);
    this.page.commands.push(
      `${color} rg BT ${options.bold ? '/F2' : '/F1'} ${size} Tf ${x.toFixed(2)} ${this.y.toFixed(2)} Td ${font.encode(source)} Tj ET`,
    );
    if (options.underline) {
      this.line(x, this.y - 3, x + width, color ?? '0.12 0.13 0.17', 0.5);
    }
    this.y -= size + 6;
  }

  /** Single-line right-aligned text. */
  rightText(
    value: unknown,
    size = 9,
    options: { bold?: boolean; color?: string } = {},
  ) {
    const font = options.bold ? this.boldFont : this.regularFont;
    const color = options.color ?? '0.12 0.13 0.17';
    const source = displayValue(value);
    const width = font.measure(source, size);
    this.ensure(size + 4);
    this.page.commands.push(
      `${color} rg BT ${options.bold ? '/F2' : '/F1'} ${size} Tf ${(RIGHT - width).toFixed(2)} ${this.y.toFixed(2)} Td ${font.encode(source)} Tj ET`,
    );
    this.y -= size + 4;
  }

  /** "ĐIỀU n: TITLE" heading in the legal-clause hierarchy. */
  clause(number: number, title: string) {
    this.ensure(30);
    this.text(`ĐIỀU ${number}: ${title}`, LEFT, 10.5, {
      bold: true,
      color: ACCENT,
    });
    this.gap(6);
  }

  /**
   * Party-information form line: labels interleaved with values. Fields
   * without a value render dotted blanks sized so all blanks on the line
   * share the leftover width evenly and the line lands flush on the right
   * margin, mirroring the dotted placeholders of the Word template. The
   * dot count shrinks against real font metrics until the line fits, so a
   * label never separates from its blank. Long real values fall back to
   * natural word wrapping.
   */
  partyFormLine(fields: Array<{ label: string; value: unknown }>, size = 9.5) {
    const values = fields.map((field) => {
      const rendered = displayValue(field.value).trim();
      return rendered ? rendered : null;
    });
    const blankCount = values.filter((value) => !value).length;
    const labelsWidth = fields.reduce(
      (total, field) => total + this.regularFont.measure(field.label, size),
      0,
    );
    const filledWidth = values.reduce(
      (total, value) =>
        total + (value ? this.regularFont.measure(value, size) : 0),
      0,
    );
    const dotWidth = Math.max(this.regularFont.measure('.', size), 0.8);
    const spare = CONTENT_WIDTH - labelsWidth - filledWidth;
    const compose = (dots: number) =>
      fields
        .map(
          (field, index) =>
            `${field.label}${values[index] ?? '.'.repeat(dots)}`,
        )
        .join('');
    let dots =
      blankCount > 0 ? Math.floor(spare / blankCount / dotWidth) - 2 : 0;
    dots = Math.max(dots, 4);
    while (
      dots > 4 &&
      this.regularFont.measure(compose(dots), size) > CONTENT_WIDTH
    ) {
      dots -= 1;
    }
    const composed = compose(dots);
    if (this.regularFont.measure(composed, size) <= CONTENT_WIDTH) {
      this.ensure(size + 5);
      this.page.commands.push(
        `0.12 0.13 0.17 rg BT /F1 ${size} Tf ${LEFT} ${this.y.toFixed(2)} Td ${this.regularFont.encode(composed)} Tj ET`,
      );
      this.y -= size + 5;
    } else {
      this.text(composed, LEFT, size);
    }
  }

  /** Numbered sub-clause paragraph with a small indent. */
  subClause(label: string, content: unknown) {
    const lines = wrapPlain(
      content,
      Math.floor((CONTENT_WIDTH - 16) / (9 * 0.48)),
    );
    this.ensure(lines.length * 13 + 2);
    lines.forEach((line, index) => {
      const prefix = index === 0 ? `${label}. ` : '';
      this.page.commands.push(
        `0.12 0.13 0.17 rg BT /F1 9 Tf ${(LEFT + 16).toFixed(2)} ${this.y.toFixed(2)} Td ${this.regularFont.encode(`${prefix}${line}`)} Tj ET`,
      );
      this.y -= 13;
    });
    this.gap(4);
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

  /** Two-party signature block mirroring the Word contract closing. */
  legacySignatureBlock(data: LoanApplicationDocumentData) {
    this.ensure(140);
    const half = CONTENT_WIDTH / 2;
    const leftCenter = LEFT + half / 2;
    const rightCenter = LEFT + half + half / 2;
    const drawColumn = (
      center: number,
      title: string,
      captionLines: string[],
      statusLine?: string,
    ) => {
      let y = this.y;
      const titleWidth = this.boldFont.measure(title, 10);
      this.page.commands.push(
        `0.12 0.13 0.17 rg BT /F2 10 Tf ${(center - titleWidth / 2).toFixed(2)} ${y.toFixed(2)} Td ${this.boldFont.encode(title)} Tj ET`,
      );
      y -= 16;
      for (const caption of captionLines) {
        const width = this.regularFont.measure(caption, 8);
        this.page.commands.push(
          `${MUTED} rg BT /F1 8 Tf ${(center - width / 2).toFixed(2)} ${y.toFixed(2)} Td ${this.regularFont.encode(caption)} Tj ET`,
        );
        y -= 11;
      }
      if (statusLine) {
        y -= 6;
        const width = this.regularFont.measure(statusLine, 8);
        this.page.commands.push(
          `${MUTED} rg BT /F1 8 Tf ${(center - Math.min(width, half - 12) / 2).toFixed(2)} ${y.toFixed(2)} Td ${this.regularFont.encode(statusLine)} Tj ET`,
        );
        y -= 11;
      }
      return y;
    };
    const signed = data.signature.status === 'ACTIVE';
    const borrowerStatus = signed
      ? `Đã ký số${data.signature.signer ? ` - ${data.signature.signer}` : ''}${data.signature.signedAt ? ` · ${vnDate(data.signature.signedAt)}` : ''}`
      : 'Chưa ký';
    const bottomLeft = drawColumn(
      leftCenter,
      'BÊN CHO VAY (BÊN A)',
      data.finalAgreement
        ? ['Investor participation evidence', 'See entries below']
        : ['(Ký tên, điểm chỉ,', 'ghi rõ họ tên)'],
      data.finalAgreement ? 'Confirmed per investment' : undefined,
    );
    const bottomRight = drawColumn(
      rightCenter,
      'BÊN VAY (BÊN B)',
      ['(Ký tên, điểm chỉ,', 'ghi rõ họ tên)'],
      borrowerStatus,
    );
    // Vertical divider between the two signing columns.
    this.page.commands.push(
      `${BORDER} RG 0.5 w ${(LEFT + half).toFixed(2)} ${this.y.toFixed(2)} m ${(LEFT + half).toFixed(2)} ${(bottomLeft - 6).toFixed(2)} l S`,
    );
    if (!signed) {
      const note = `Hợp đồng được ký kết điện tử qua SmartCA trên ứng dụng; trạng thái ký hiện tại: ${borrowerStatus}.`;
      for (const line of wrapPlain(
        note,
        Math.floor(CONTENT_WIDTH / (7.5 * 0.48)),
      )) {
        this.page.commands.push(
          `${MUTED} rg BT /F1 7.5 Tf ${LEFT} ${(Math.min(bottomLeft, bottomRight) - 18).toFixed(2)} Td ${this.regularFont.encode(line)} Tj ET`,
        );
      }
    }
    this.y = Math.min(bottomLeft, bottomRight) - 34;
    this.gap(6);
  }

  legacyFinalAcceptanceSection(data: LoanApplicationDocumentData) {
    if (!data.finalAgreement) return;

    this.section('B\u1eb0NG CH\u1eeeNG CH\u1eee K\u00dd NG\u01af\u1edcI VAY');
    this.twoColumnGrid([
      [
        'Signature ID',
        data.finalAgreement.borrowerAcceptance.signatureId,
        'Signed at',
        vnDate(data.finalAgreement.borrowerAcceptance.signedAt),
      ],
      [
        'Source offer',
        `${data.finalAgreement.borrowerAcceptance.sourceDocumentId} v${data.finalAgreement.borrowerAcceptance.sourceDocumentVersion}`,
        'Verification',
        data.finalAgreement.borrowerAcceptance.verificationMethod ??
          'SMART OTP',
      ],
      [
        'Offer hash',
        data.finalAgreement.borrowerAcceptance.sourceDocumentHash,
        'Finalized at',
        vnDate(data.finalAgreement.finalizedAt),
      ],
    ]);

    this.section('C\u00c1C B\u00caN CHO VAY - PARTICIPATION EVIDENCE');
    const lenders = data.finalAgreement.lenders;
    if (lenders.length === 0) {
      this.text(
        'Ch\u01b0a c\u00f3 d\u1eef li\u1ec7u ch\u1ea5p nh\u1eadn c\u1ee7a nh\u00e0 \u0111\u1ea7u t\u01b0.',
        LEFT,
        9,
        {
          color: MUTED,
        },
      );
      this.gap(8);
      return;
    }
    lenders.forEach((lender, index) => {
      this.ensure(92);
      this.text(
        `Participation ${index + 1}: ${lender.displayName || lender.investorId}`,
        LEFT,
        9.5,
        { bold: true, color: ACCENT },
      );
      this.twoColumnGrid([
        [
          'Amount',
          money(lender.amount, lender.currency),
          'Accepted at',
          vnDate(lender.acceptedAt),
        ],
        [
          'Verification',
          lender.verificationMethod,
          'Acceptance ID',
          lender.acceptanceId,
        ],
        [
          'Investment ID',
          lender.investmentId,
          'Verification reference',
          lender.verificationReference ?? 'Opaque reference; raw OTP not stored',
        ],
      ]);
      this.gap(5);
    });
  }

  signatureBlock(data: LoanApplicationDocumentData) {
    this.ensure(155);
    const half = CONTENT_WIDTH / 2;
    const leftCenter = LEFT + half / 2;
    const rightCenter = LEFT + half + half / 2;
    const top = this.y;
    const drawCentered = (value: string, center: number, y: number, size: number, bold = false, color = ACCENT) => {
      const font = bold ? this.boldFont : this.regularFont;
      const width = font.measure(value, size);
      this.absoluteText(value, center - width / 2, y, size, bold, color);
    };

    drawCentered('\u0042\u00caN CHO VAY (B\u00caN A)', leftCenter, top, 10, true);
    drawCentered('\u0042\u00caN VAY (B\u00caN B)', rightCenter, top, 10, true);
    drawCentered(
      data.finalAgreement ? 'Ch\u1eef k\u00fd c\u1ee7a t\u1eebng participation' : '(K\u00fd t\u00ean, ghi r\u00f5 h\u1ecd t\u00ean)',
      leftCenter,
      top - 16,
      8,
      false,
      MUTED,
    );
    drawCentered('(K\u00fd t\u00ean, ghi r\u00f5 h\u1ecd t\u00ean)', rightCenter, top - 16, 8, false, MUTED);

    let leftBottom = top - 40;
    let rightBottom = top - 40;
    this.y = top - 32;
    if (data.finalAgreement) {
      drawCentered('Xem ch\u1eef k\u00fd theo t\u1eebng participation b\u00ean d\u01b0\u1edbi', leftCenter, this.y, 7.5, false, MUTED);
      leftBottom = this.y - 16;
    } else {
      drawCentered('Ch\u01b0a k\u00fd', leftCenter, this.y, 8, false, MUTED);
      leftBottom = this.y - 16;
    }

    this.y = top - 32;
    if (data.signature.method === 'HANDWRITTEN') {
      if (!this.signatureImage(data.signature.signatureImage, rightCenter, half - 26, 54)) {
        drawCentered('Ch\u01b0a c\u00f3 \u1ea3nh ch\u1eef k\u00fd', rightCenter, this.y, 8, false, MUTED);
        this.y -= 16;
      }
      rightBottom = this.y;
    } else if (data.signature.method === 'SMART_CA') {
      drawCentered('K\u00fd \u0111i\u1ec7n t\u1eed b\u1eb1ng SmartCA', rightCenter, this.y, 8, false, MUTED);
      this.y -= 14;
      drawCentered(data.signature.signer ?? '', rightCenter, this.y, 8, false, MUTED);
      this.y -= 14;
      drawCentered(data.signature.signedAt ? `K\u00fd ng\u00e0y ${vnDate(data.signature.signedAt)}` : '', rightCenter, this.y, 8, false, MUTED);
      this.y -= 16;
      rightBottom = this.y;
    } else {
      drawCentered('Ch\u01b0a k\u00fd', rightCenter, this.y, 8, false, MUTED);
      this.y -= 16;
      rightBottom = this.y;
    }

    this.page.commands.push(
      `${BORDER} RG 0.5 w ${(LEFT + half).toFixed(2)} ${top.toFixed(2)} m ${(LEFT + half).toFixed(2)} ${Math.min(leftBottom, rightBottom).toFixed(2)} l S`,
    );
    this.y = Math.min(leftBottom, rightBottom) - 22;
    this.gap(6);
  }

  finalAcceptanceSection(data: LoanApplicationDocumentData) {
    if (!data.finalAgreement) return;

    this.section('C\u00c1C B\u00caN CHO VAY');
    const lenders = data.finalAgreement.lenders;
    if (lenders.length === 0) {
      this.text('Ch\u01b0a c\u00f3 th\u00f4ng tin b\u00ean cho vay.', LEFT, 9, { color: MUTED });
      this.gap(8);
      return;
    }
    lenders.forEach((lender, index) => {
      this.ensure(118);
      this.text(
        `Participation ${index + 1} - ${lender.displayName || lender.investorId}`,
        LEFT,
        9.5,
        { bold: true, color: ACCENT },
      );
      this.twoColumnGrid([
        [
          'S\u1ed1 ti\u1ec1n',
          money(lender.amount, lender.currency),
          'Ng\u00e0y k\u00fd/x\u00e1c nh\u1eadn',
          vnDate(lender.acceptedAt),
        ],
        [
          'Ph\u01b0\u01a1ng th\u1ee9c k\u00fd',
          lender.signatureMethod === 'SMART_CA' ? 'K\u00fd \u0111i\u1ec7n t\u1eed b\u1eb1ng SmartCA' : 'Ch\u1eef k\u00fd tay',
          'Ph\u01b0\u01a1ng th\u1ee9c x\u00e1c th\u1ef1c',
          lender.verificationMethod ?? 'SMART OTP',
        ],
      ]);
      if (lender.signatureMethod === 'SMART_CA') {
        this.text(`K\u00fd \u0111i\u1ec7n t\u1eed b\u1eb1ng SmartCA - ${vnDate(lender.acceptedAt)}`, LEFT, 8, { color: MUTED });
      } else if (!this.signatureImage(lender.signatureImage, LEFT + CONTENT_WIDTH / 2, 180, 52)) {
        this.text('Ch\u01b0a c\u00f3 \u1ea3nh ch\u1eef k\u00fd tay.', LEFT, 8, { color: MUTED });
      }
      this.gap(5);
    });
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
    const footer = `P2P Lending | H\u1ee3p \u0111\u1ed3ng ${data.contractId} | Trang ${index + 1}/${total}`;
    page.commands.push(
      `${MUTED} rg BT /F1 7 Tf ${LEFT} ${FOOTER_Y} Td ${layout.encode(footer)} Tj ET`,
    );
    page.commands.push(
      `${MUTED} rg BT /F1 7 Tf ${RIGHT - 210} ${FOOTER_Y} Td ${layout.encode('T\u00e0i li\u1ec7u \u0111\u01b0\u1ee3c t\u1ea1o t\u1ef1 \u0111\u1ed9ng b\u1edfi h\u1ec7 th\u1ed1ng')} Tj ET`,
    );
  });
}

function renderDocument(data: LoanApplicationDocumentData): Buffer {
  let regularFont = PdfFont.load('LiberationSans-Regular.ttf', false);
  let boldFont = PdfFont.load('LiberationSans-Bold.ttf', true);
  if (!regularFont.embedded || !boldFont.embedded) {
    regularFont = PdfFont.fallback();
    boldFont = PdfFont.fallback();
  }
  const layout = new PdfLayout(regularFont, boldFont);
  const currency = data.loan.currency || 'VND';
  const hashDisplay = data.integrity.documentHash
    ? `${data.integrity.documentHash.slice(0, 16)}...${data.integrity.documentHash.slice(-16)}`
    : '\u0110\u01b0\u1ee3c t\u00ednh v\u00e0 l\u01b0u trong b\u1ea3n ghi h\u1ee3p \u0111\u1ed3ng';
  const generated = data.generatedAt;
  const signingDateLine = `Hôm nay, ngày ${generated.getUTCDate()} th\u00e1ng ${
    generated.getUTCMonth() + 1
  } n\u0103m ${generated.getUTCFullYear()}`;
  const disbursement = vnDate(data.loan.expectedDisbursementDate);
  const lastDueRow = [...data.repaymentSchedule]
    .reverse()
    .find((row) => row.dueDate);
  let maturity = vnDate(lastDueRow?.dueDate ?? null);
  if (
    maturity === '\u2026/\u2026/\u2026\u2026' &&
    data.loan.expectedDisbursementDate
  ) {
    const start = new Date(data.loan.expectedDisbursementDate);
    if (!Number.isNaN(start.getTime())) {
      maturity = vnDate(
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
  const firstDueRow = data.repaymentSchedule.find((row) => row.dueDate);
  const firstDueDay = firstDueRow?.dueDate
    ? String(new Date(firstDueRow.dueDate).getUTCDate()).padStart(2, '0')
    : '\u2026\u2026';
  const interestMethodLabels: Record<string, string> = {
    'Equal installments':
      'Tr\u1ea3 g\u00f3p \u0111\u1ec1u h\u00e0ng th\u00e1ng',
    'Reducing balance':
      'T\u00ednh tr\u00ean d\u01b0 n\u1ee3 gi\u1ea3m d\u1ea7n',
    Flat: 'L\u00e3i t\u00ednh tr\u00ean s\u1ed1 g\u1ed1c',
    'amortizationType.equal.installments':
      'Tr\u1ea3 g\u00f3p \u0111\u1ec1u h\u00e0ng th\u00e1ng',
    'amortizationType.equal.principal':
      'Tr\u1ea3 g\u1ed1c \u0111\u1ec1u h\u00e0ng th\u00e1ng',
    'interestType.declining.balance':
      'T\u00ednh tr\u00ean d\u01b0 n\u1ee3 gi\u1ea3m d\u1ea7n',
    'interestType.flat': 'L\u00e3i t\u00ednh tr\u00ean s\u1ed1 g\u1ed1c',
  };
  const interestMethod = data.loan.interestCalculationMethod
    ? (interestMethodLabels[data.loan.interestCalculationMethod] ??
      data.loan.interestCalculationMethod)
    : 'Theo l\u1ecbch tr\u1ea3 n\u1ee3 t\u1ea1i Ph\u1ee5 l\u1ee5c A';

  layout.centerText(
    'C\u1ed8NG H\u00d2A X\u00c3 H\u1ed8I CH\u1ee6 NGH\u0128A VI\u1ec6T NAM',
    12.5,
    { bold: true },
  );
  layout.gap(3);
  layout.centerText(
    '\u0110\u1ed9c l\u1eadp - T\u1ef1 do - H\u1ea1nh ph\u00fac',
    10.5,
    {
      underline: true,
    },
  );
  layout.gap(22);

  layout.centerText(
    data.finalAgreement
      ? 'H\u1ee2P \u0110\u1ed2NG KHO\u1ea2N VAY'
      : '\u0110\u1ec0 NGH\u1eca VAY & CAM K\u1ebeT \u0110I\u1ec0U KHO\u1ea2N',
    15.5,
    {
      bold: true,
    },
  );
  layout.gap(4);
  layout.centerText(
    `Phi\u00ean b\u1ea3n h\u1ee3p \u0111\u1ed3ng: ${data.version}`,
    9,
    { color: MUTED },
  );
  layout.gap(14);
  layout.text(
    `${signingDateLine}, t\u1ea1i ${dottedField(null, 28)} Ch\u00fang t\u00f4i g\u1ed3m:`,
    LEFT,
    10,
  );
  layout.gap(10);

  layout.section('B\u00caN CHO VAY (B\u00caN A)', 'I');
  layout.partyFormLine([
    { label: '\u00d4ng/b\u00e0 ', value: null },
    { label: ', sinh n\u0103m ', value: null },
    {
      label:
        ', Ch\u1ee9ng minh nh\u00e2n d\u00e2n/c\u0103n c\u01b0\u1edbc c\u00f4ng d\u00e2n/h\u1ed9 chi\u1ebfu: ',
      value: null,
    },
  ]);
  layout.partyFormLine([
    { label: 'do ', value: null },
    { label: ' c\u1ea5p ng\u00e0y ', value: null },
    {
      label: '; H\u1ed9 kh\u1ea9u th\u01b0\u1eddng tr\u00fa t\u1ea1i ',
      value: null,
    },
  ]);
  layout.partyFormLine([{ label: '\u0110i\u1ec7n tho\u1ea1i: ', value: null }]);
  layout.text(
    'B\u00ean A g\u1ed3m c\u00e1c nh\u00e0 \u0111\u1ea7u t\u01b0 tham gia g\u1ecdi v\u1ed1n kho\u1ea3n vay tr\u00ean n\u1ec1n t\u1ea3ng cho vay ngang h\u00e0ng P2P Lending; th\u00f4ng tin \u0111\u1ea1i di\u1ec7n \u0111\u01b0\u1ee3c ghi nh\u1eadn khi ho\u00e0n t\u1ea5t k\u00fd k\u1ebft.',
    LEFT,
    8,
    { color: MUTED },
  );
  layout.gap(8);

  layout.section('B\u00caN VAY (B\u00caN B)', 'II');
  const birthYear = data.borrower.dateOfBirth
    ? String(new Date(data.borrower.dateOfBirth).getUTCFullYear())
    : null;
  layout.partyFormLine([
    { label: '\u00d4ng/b\u00e0 ', value: data.borrower.fullName },
    { label: ', sinh n\u0103m ', value: birthYear },
    {
      label:
        ', Ch\u1ee9ng minh nh\u00e2n d\u00e2n/c\u0103n c\u01b0\u1edbc c\u00f4ng d\u00e2n/h\u1ed9 chi\u1ebfu: ',
      value: data.borrower.citizenIdMasked,
    },
  ]);
  layout.partyFormLine([
    { label: 'do ', value: null },
    { label: ' c\u1ea5p ng\u00e0y ', value: null },
    {
      label: '; H\u1ed9 kh\u1ea9u th\u01b0\u1eddng tr\u00fa t\u1ea1i ',
      value: data.borrower.address,
    },
  ]);
  layout.partyFormLine([
    { label: '\u0110i\u1ec7n tho\u1ea1i: ', value: data.borrower.phoneNumber },
  ]);
  layout.gap(8);
  layout.text(
    'C\u00e1c b\u00ean t\u1ef1 nguy\u1ec7n c\u00f9ng nhau l\u1eadp v\u00e0 k\u00fd H\u1ee3p \u0111\u1ed3ng vay t\u00e0i s\u1ea3n n\u00e0y v\u1edbi c\u00e1c n\u1ed9i dung th\u1ecfa thu\u1eadn c\u1ee5 th\u1ec3 nh\u01b0 sau:',
    LEFT,
    10,
    { bold: true },
  );
  layout.gap(8);

  layout.clause(
    1,
    '\u0110\u1ed0I T\u01af\u1ee2NG C\u1ee6A H\u1ee2P \u0110\u1ed2NG',
  );
  layout.subClause(
    '1.1',
    `B\u00ean A \u0111\u1ed3ng \u00fd cho b\u00ean B vay v\u00e0 b\u00ean B \u0111\u1ed3ng \u00fd vay s\u1ed1 ti\u1ec1n l\u00e0 ${money(data.loan.amount, currency)} (B\u1eb1ng ch\u1eef: ${amountInWords(data.loan.amount)} \u0111\u1ed3ng ch\u1eb5n).`,
  );
  layout.subClause(
    '1.2',
    `M\u1ee5c \u0111\u00edch vay: ${data.loan.purpose || dottedField(null, 30)}.`,
  );
  layout.subClause(
    '1.3',
    `S\u1ea3n ph\u1ea9m vay: ${dottedField(data.loan.productName)}${data.loan.purposeCategory ? ` - nh\u00f3m m\u1ee5c \u0111\u00edch ${categoryLabel(data.loan.purposeCategory)}` : ''}.`,
  );

  layout.clause(2, 'TH\u1edcI H\u1ea0N V\u00c0 PH\u01af\u01a0NG TH\u1ee8C VAY');
  layout.subClause(
    '2.1',
    `Th\u1eddi h\u1ea1n vay l\u00e0 ${data.loan.termMonths} th\u00e1ng k\u1ec3 t\u1eeb ng\u00e0y ${disbursement} \u0111\u1ebfn ng\u00e0y ${maturity}.`,
  );
  layout.subClause(
    '2.2',
    `Ph\u01b0\u01a1ng th\u1ee9c vay: B\u00ean A giao to\u00e0n b\u1ed9 s\u1ed1 ti\u1ec1n cho b\u00ean B vay n\u00eau tr\u00ean b\u1eb1ng h\u00ecnh th\u1ee9c (1) chuy\u1ec3n kho\u1ea3n v\u00e0o t\u00e0i kho\u1ea3n c\u1ee7a b\u00ean B v\u00e0o ng\u00e0y ${disbursement}.`,
  );
  layout.subClause(
    '2.3',
    `Ph\u01b0\u01a1ng th\u1ee9c v\u00e0 th\u1eddi h\u1ea1n tr\u1ea3 n\u1ee3: B\u00ean B ph\u1ea3i tr\u1ea3 l\u00e3i cho b\u00ean A \u0111\u1ecbnh k\u1ef3 v\u00e0o ng\u00e0y ${firstDueDay} h\u00e0ng th\u00e1ng. B\u00ean B ph\u1ea3i tr\u1ea3 n\u1ee3 g\u1ed1c v\u00e0 l\u00e3i cho b\u00ean A ch\u1eadm nh\u1ea5t l\u00e0 ng\u00e0y ${maturity} b\u1eb1ng h\u00ecnh th\u1ee9c (1) chuy\u1ec3n kho\u1ea3n, theo l\u1ecbch tr\u1ea3 n\u1ee3 chi ti\u1ebft t\u1ea1i Ph\u1ee5 l\u1ee5c A c\u1ee7a h\u1ee3p \u0111\u1ed3ng n\u00e0y.`,
  );

  layout.clause(3, 'L\u00c3I SU\u1ea4T');
  layout.subClause(
    '3.1',
    `C\u00e1c b\u00ean th\u1ecfa thu\u1eadn l\u00e3i su\u1ea5t cho to\u00e0n b\u1ed9 s\u1ed1 ti\u1ec1n vay n\u00eau tr\u00ean l\u00e0 ${data.loan.annualInterestRate}%/n\u0103m${data.loan.requestedInterestRatePerPeriod != null ? ` (${data.loan.requestedInterestRatePerPeriod}%/k\u1ef3)` : ''}.`,
  );
  layout.subClause(
    '3.2',
    `Ph\u01b0\u01a1ng th\u1ee9c t\u00ednh l\u00e3i: ${interestMethod}.`,
  );
  layout.subClause(
    '3.3',
    `Tr\u01b0\u1edbc khi h\u1ee3p \u0111\u1ed3ng n\u00e0y h\u1ebft h\u1ea1n v\u00e0o ng\u00e0y ${maturity}, n\u1ebfu b\u00ean B mu\u1ed1n ti\u1ebfp t\u1ee5c vay th\u00ec ph\u1ea3i b\u00e1o tr\u01b0\u1edbc trong th\u1eddi gian 30 ng\u00e0y v\u00e0 nh\u1eadn \u0111\u01b0\u1ee3c s\u1ef1 \u0111\u1ed3ng \u00fd b\u1eb1ng v\u0103n b\u1ea3n c\u1ee7a b\u00ean A.`,
  );
  layout.subClause(
    '3.4',
    'Khi gốc đến hạn chưa được thanh toán và chuyển nợ quá hạn, lãi trên dư nợ gốc quá hạn bằng 150% lãi suất trong hạn, tính trên phần gốc áp dụng và thời gian chậm trả. Lãi đến hạn chưa thanh toán được theo dõi riêng; lãi chậm trả trên tiền lãi áp dụng theo chính sách của khoản vay đã thỏa thuận. Hai thành phần này không được gọi chung là phạt vi phạm.',
  );
  layout.subClause(
    '3.5',
    `Ph\u00ed n\u1ec1n t\u1ea3ng: ${money(data.repaymentSummary.platformFee, currency)}; thu m\u1ed9t l\u1ea7n t\u1ea1i th\u1eddi \u0111i\u1ec3m gi\u1ea3i ng\u00e2n. S\u1ed1 ti\u1ec1n B\u00ean B th\u1ef1c nh\u1eadn sau khi kh\u1ea5u tr\u1eeb ph\u00ed l\u00e0 ${money(data.repaymentSummary.netDisbursementAmount ?? (data.repaymentSummary.principal - data.repaymentSummary.platformFee), currency)}.`,
  );

  const earlyPolicy = data.repaymentSummary.earlySettlementPolicy;
  if (earlyPolicy) {
    const tiers = earlyPolicy.tiers.map((tier) =>
      `${'>' + (tier.minRatio * 100)}–${tier.maxRatio * 100}%: ${tier.rate * 100}%`).join('; ');
    layout.subClause('3.6', `Bên B có quyền tất toán trước hạn. Phí trả nợ trước hạn bằng dư nợ gốc còn lại tại ngày tất toán nhân tỷ lệ phí theo thời hạn còn lại / tổng thời hạn (tính theo ngày). Đây là chính sách/thỏa thuận của sản phẩm. Chính sách phiên bản ${earlyPolicy.policyVersion}: ${earlyPolicy.enabled ? tiers : 'không thu phí'}. Ngày tất toán từ ngày đáo hạn trở đi không thu phí trả nợ trước hạn. Phí được phân bổ ${earlyPolicy.investorSharePercent}% cho nhà đầu tư và ${earlyPolicy.platformSharePercent}% cho nền tảng. Lãi đến hạn chưa thanh toán và lãi phát sinh chưa đến hạn được thanh toán theo số liệu Core Banking, không cộng lặp; lãi trên dư nợ gốc quá hạn và lãi chậm trả trên tiền lãi được theo dõi riêng; phạt vi phạm khác chỉ áp dụng khi có thỏa thuận riêng xác định hành vi vi phạm. Chính sách đã ký không thay đổi khi cấu hình quản trị thay đổi.`);
  }
  layout.subClause('3.7', 'Điều chỉnh kỳ hạn trả nợ (Repayment Schedule Adjustment / Reschedule) là thay đổi kỳ trả nợ nhưng không làm thay đổi ngày đáo hạn. Gia hạn nợ (Loan Extension) là kéo dài thời hạn cho vay, với ngày đáo hạn mới sau ngày đáo hạn ban đầu; phải có thỏa thuận riêng của các bên. Gia hạn thời hạn gọi vốn không phải gia hạn nợ.');
  layout.subClause('3.8', 'Việc chuyển nợ quá hạn được theo dõi theo từng nghĩa vụ đến hạn chưa thanh toán. DEFAULTED từ ngưỡng mặc định 91 ngày thuộc chính sách nợ xấu/default nội bộ của hệ thống, không được mô tả là ngưỡng bắt buộc theo pháp luật. Phân loại rủi ro không tự làm tăng lãi hoặc phí và không làm mất nghĩa vụ trả nợ.');
  layout.clause(4, 'TH\u1eceA THU\u1eacN C\u1ee6A C\u00c1C B\u00caN');
  layout.subClause(
    '4.1',
    'Nh\u1eefng chi ph\u00ed c\u00f3 li\u00ean quan \u0111\u1ebfn vi\u1ec7c vay n\u1ee3 nh\u01b0: ph\u00ed, th\u00f9 lao c\u00f4ng ch\u1ee9ng, ph\u00ed chuy\u1ec3n ti\u1ec1n\u2026 b\u00ean B c\u00f3 tr\u00e1ch nhi\u1ec7m thanh to\u00e1n.',
  );
  layout.subClause(
    '4.2',
    'C\u00e1c b\u00ean t\u1ef1 ch\u1ecbu tr\u00e1ch nhi\u1ec7m tr\u01b0\u1edbc ph\u00e1p lu\u1eadt v\u1ec1 vi\u1ec7c giao v\u00e0 nh\u1eadn t\u00e0i s\u1ea3n vay.',
  );
  layout.subClause(
    '4.3',
    'B\u00ean A cam \u0111oan s\u1ed1 ti\u1ec1n cho vay tr\u00ean l\u00e0 t\u00e0i s\u1ea3n h\u1ee3p ph\u00e1p v\u00e0 thu\u1ed9c quy\u1ec1n s\u1edf h\u1eefu c\u1ee7a b\u00ean A.',
  );
  layout.subClause(
    '4.4',
    'Vi\u1ec7c vay v\u00e0 cho vay s\u1ed1 ti\u1ec1n n\u00eau tr\u00ean l\u00e0 ho\u00e0n to\u00e0n t\u1ef1 nguy\u1ec7n, kh\u00f4ng b\u1ecb l\u1eeba d\u1ed1i, kh\u00f4ng b\u1ecb \u00e9p bu\u1ed9c, kh\u00f4ng nh\u1eb1m tr\u1ed1n tr\u00e1nh b\u1ea5t k\u1ef3 ngh\u0129a v\u1ee5 n\u00e0o c\u1ee7a b\u00ean A.',
  );
  layout.subClause(
    '4.5',
    'B\u00ean B cam k\u1ebft s\u1eed d\u1ee5ng ti\u1ec1n vay v\u00e0o \u0111\u00fang m\u1ee5c \u0111\u00edch t\u1ea1i \u0110i\u1ec1u 1 c\u1ee7a H\u1ee3p \u0111\u1ed3ng n\u00e0y.',
  );
  layout.subClause(
    '4.6',
    'B\u00ean B cam k\u1ebft tr\u1ea3 ti\u1ec1n (ti\u1ec1n g\u1ed1c v\u00e0 ti\u1ec1n l\u00e3i) \u0111\u00fang h\u1ea1n, ch\u1ec9 \u0111\u01b0\u1ee3c gia h\u1ea1n khi c\u00f3 s\u1ef1 ch\u1ea5p thu\u1eadn c\u1ee7a b\u00ean A b\u1eb1ng v\u0103n b\u1ea3n (n\u1ebfu c\u00f3 sau n\u00e0y); tr\u01b0\u1eddng h\u1ee3p ch\u1eadm tr\u1ea3 th\u00ec b\u00ean B ch\u1ea5p nh\u1eadn ch\u1ecbu m\u1ecdi kho\u1ea3n l\u00e3i ph\u1ea1t, l\u00e3i qu\u00e1 h\u1ea1n\u2026 theo quy \u0111\u1ecbnh ph\u00e1p lu\u1eadt (n\u1ebfu c\u00f3).',
  );
  layout.subClause(
    '4.7',
    'C\u00e1c b\u00ean cam k\u1ebft th\u1ef1c hi\u1ec7n \u0111\u00fang theo H\u1ee3p \u0111\u1ed3ng n\u00e0y. N\u1ebfu b\u00ean n\u00e0o vi ph\u1ea1m H\u1ee3p \u0111\u1ed3ng n\u00e0y th\u00ec b\u00ean \u0111\u00f3 s\u1ebd ch\u1ecbu ho\u00e0n to\u00e0n tr\u00e1ch nhi\u1ec7m tr\u01b0\u1edbc ph\u00e1p lu\u1eadt.',
  );
  layout.subClause(
    '4.8',
    'Trong qu\u00e1 tr\u00ecnh th\u1ef1c hi\u1ec7n h\u1ee3p \u0111\u1ed3ng, n\u1ebfu c\u00f3 tranh ch\u1ea5p x\u1ea3y ra, hai b\u00ean c\u00f9ng nhau th\u01b0\u01a1ng l\u01b0\u1ee3ng, gi\u1ea3i quy\u1ebft tr\u00ean nguy\u00ean t\u1eafc t\u00f4n tr\u1ecdng quy\u1ec1n l\u1ee3i c\u1ee7a nhau. N\u1ebfu kh\u00f4ng gi\u1ea3i quy\u1ebft \u0111\u01b0\u1ee3c th\u00ec m\u1ed9t trong hai b\u00ean c\u00f3 quy\u1ec1n kh\u1edfi ki\u1ec7n y\u00eau c\u1ea7u T\u00f2a \u00e1n c\u00f3 th\u1ea9m quy\u1ec1n gi\u1ea3i quy\u1ebft theo quy \u0111\u1ecbnh c\u1ee7a ph\u00e1p lu\u1eadt.',
  );
  layout.subClause(
    '4.9',
    'B\u00ean B x\u00e1c nh\u1eadn \u0111\u00e3 \u0111\u1ecdc \u0111\u1ea7y \u0111\u1ee7 th\u00f4ng tin kho\u1ea3n vay, \u0111\u00e3 xem l\u1ecbch tr\u1ea3 n\u1ee3 d\u1ef1 ki\u1ebfn t\u1ea1i Ph\u1ee5 l\u1ee5c A v\u00e0 \u0111\u1ed3ng \u00fd s\u1eed d\u1ee5ng c\u00e1c th\u00f4ng tin tr\u00ean cho m\u1ee5c \u0111\u00edch th\u1ea9m \u0111\u1ecbnh h\u1ed3 s\u01a1.',
  );
  layout.gap(6);
  layout.text(
    'H\u1ee3p \u0111\u1ed3ng n\u00e0y c\u00f3 hi\u1ec7u l\u1ef1c k\u1ec3 t\u1eeb ng\u00e0y k\u00fd v\u00e0 \u0111\u01b0\u1ee3c l\u1eadp th\u00e0nh 02 (hai) b\u1ea3n ch\u00ednh c\u00f3 gi\u00e1 tr\u1ecb ph\u00e1p l\u00fd nh\u01b0 nhau, m\u1ed7i b\u00ean gi\u1eef 01 (m\u1ed9t) b\u1ea3n \u0111\u1ec3 th\u1ef1c hi\u1ec7n.',
    LEFT,
    9.5,
  );
  layout.gap(10);

  layout.text('GHI CH\u00da:', LEFT, 9, { bold: true, color: MUTED });
  layout.text(
    '(1) H\u00ecnh th\u1ee9c vay ho\u1eb7c tr\u1ea3 l\u00e3i c\u00f3 th\u1ec3 b\u1eb1ng ti\u1ec1n m\u1eb7t ho\u1eb7c chuy\u1ec3n kho\u1ea3n. N\u1ebfu b\u1eb1ng chuy\u1ec3n kho\u1ea3n th\u00ec n\u00eau r\u00f5 s\u1ed1 t\u00e0i kho\u1ea3n, ng\u00e2n h\u00e0ng v\u00e0 t\u00ean ch\u1ee7 t\u00e0i kho\u1ea3n.',
    LEFT,
    8.5,
    { color: MUTED },
  );

  layout.signatureBlock(data);
  layout.finalAcceptanceSection(data);

  layout.section(
    'PH\u1ee4 L\u1ee4C A: TH\u00d4NG TIN KHO\u1ea2N VAY V\u00c0 L\u1ecaCH TR\u1ea2 N\u1ee2 D\u1ef0 KI\u1ebeN',
  );
  layout.table(
    ['H\u1ea1ng m\u1ee5c', 'Gi\u00e1 tr\u1ecb'],
    [
      [
        'S\u1ed1 ti\u1ec1n vay g\u1ed9p',
        money(data.repaymentSummary.grossPrincipal ?? data.repaymentSummary.principal, currency),
      ],
      ['Ti\u1ec1n g\u1ed1c', money(data.repaymentSummary.principal, currency)],
      [
        'S\u1ed1 ti\u1ec1n th\u1ef1c nh\u1eadn sau ph\u00ed',
        money(data.repaymentSummary.netDisbursementAmount ?? (data.repaymentSummary.principal - data.repaymentSummary.platformFee), currency),
      ],
      [
        'T\u1ed5ng ti\u1ec1n l\u00e3i d\u1ef1 ki\u1ebfn',
        money(data.repaymentSummary.totalInterest, currency),
      ],
      [
        'Ph\u00ed n\u1ec1n t\u1ea3ng',
        money(data.repaymentSummary.platformFee, currency),
      ],
      [
        'T\u1ed5ng chi ph\u00ed',
        money(data.repaymentSummary.totalCost, currency),
      ],
      [
        'T\u1ed4NG TI\u1ec0N PH\u1ea2I TR\u1ea2',
        money(data.repaymentSummary.totalRepayment, currency),
      ],
    ],
    [CONTENT_WIDTH - 180, 175],
  );
  layout.table(
    [
      'K\u1ef3',
      'Ng\u00e0y \u0111\u1ebfn h\u1ea1n',
      'G\u1ed1c',
      'L\u00e3i',
      'Ph\u00ed',
      'T\u1ed5ng',
    ],
    data.repaymentSchedule.map((row) => [
      String(row.installmentNumber),
      vnDate(row.dueDate),
      money(row.principal, currency),
      money(row.interest, currency),
      money(row.fee, currency),
      money(row.total, currency),
    ]),
    [30, 91, 91, 91, 91, 91],
  );

  layout.section(
    'PH\u1ee4 L\u1ee4C B: T\u00c0I LI\u1ec6U CH\u1ee8NG MINH M\u1ee4C \u0110\u00cdCH VAY',
  );
  if (data.supportingDocuments.length === 0) {
    layout.text(
      'Ng\u01b0\u1eddi vay kh\u00f4ng cung c\u1ea5p t\u00e0i li\u1ec7u b\u1ed5 sung.',
      LEFT,
      9,
      {
        color: MUTED,
      },
    );
  } else {
    layout.table(
      ['STT', 'T\u00ean file', 'Lo\u1ea1i file', 'Ng\u00e0y t\u1ea3i l\u00ean'],
      data.supportingDocuments.map((document, index) => [
        String(index + 1),
        document.originalFileName,
        document.mimeType,
        vnDate(document.uploadedAt),
      ]),
      [30, 250, 115, 100],
    );
  }
  layout.gap(6);

  if (!data.finalAgreement) {
    layout.text('TH\u00d4NG TIN X\u00c1C TH\u1ef0C T\u00c0I LI\u1ec6U', LEFT, 8, {
      bold: true,
      color: MUTED,
    });
    layout.gap(5);
    const metadataRows: Array<[string, string, string, string]> = [
      [
        'Contract version',
        String(data.version),
        'Hash algorithm',
        data.integrity.hashAlgorithm,
      ],
      ['Document hash', hashDisplay, 'Generated at', vnDate(data.generatedAt)],
      [
        'Transaction reference',
        data.signature.transactionReference ?? 'Ch\u01b0a c\u00f3',
        'Environment',
        data.signature.environment ?? 'Ch\u01b0a c\u00f3',
      ],
    ];
    layout.twoColumnGrid(metadataRows);
  }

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
