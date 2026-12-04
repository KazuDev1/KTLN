import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';
import { deflateSync, inflateSync } from 'zlib';

export type DocumentKind = 'legal' | 'financial';

export type DocumentPalette = {
  ink: string;
  muted: string;
  subtle: string;
  accent: string;
  accentSoft: string;
  border: string;
  tableHeaderBg: string;
  tableZebraBg: string;
  surfaceBg: string;
  success: string;
  warning: string;
  danger: string;
};

export const LEGAL_PALETTE: DocumentPalette = {
  ink: '0.10 0.11 0.13',
  muted: '0.35 0.37 0.42',
  subtle: '0.48 0.50 0.55',
  accent: '0.10 0.11 0.13',
  accentSoft: '0.95 0.95 0.96',
  border: '0.72 0.74 0.78',
  tableHeaderBg: '0.92 0.93 0.95',
  tableZebraBg: '0.97 0.97 0.98',
  surfaceBg: '0.96 0.96 0.97',
  success: '0.12 0.42 0.25',
  warning: '0.58 0.38 0.05',
  danger: '0.68 0.14 0.16',
};

export const FINANCIAL_PALETTE: DocumentPalette = {
  ink: '0.09 0.12 0.18',
  muted: '0.36 0.42 0.51',
  subtle: '0.50 0.56 0.64',
  accent: '0.06 0.29 0.64',
  accentSoft: '0.93 0.96 1.00',
  border: '0.80 0.84 0.90',
  tableHeaderBg: '0.92 0.95 0.99',
  tableZebraBg: '0.97 0.98 1.00',
  surfaceBg: '0.96 0.97 0.99',
  success: '0.08 0.48 0.30',
  warning: '0.72 0.44 0.04',
  danger: '0.74 0.15 0.18',
};

export type PageSpec = {
  width: number;
  height: number;
  marginLeft: number;
  marginRight: number;
  marginTop: number;
  marginBottom: number;
  footerY: number;
};

export const LEGAL_PAGE_SPEC: PageSpec = {
  width: 595,
  height: 842,
  marginLeft: 70, // ~25mm
  marginRight: 56, // ~20mm
  marginTop: 58, // ~20.5mm
  marginBottom: 62, // ~22mm
  footerY: 30,
};

export const FINANCIAL_PAGE_SPEC: PageSpec = {
  width: 595,
  height: 842,
  marginLeft: 50,
  marginRight: 50,
  marginTop: 54,
  marginBottom: 58,
  footerY: 30,
};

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

const toAscii = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[đĐ]/g, (character) => (character === 'đ' ? 'd' : 'D'))
    .replace(/[^\x20-\x7e]/g, '?');

export const displayValue = (value: unknown): string => {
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

function detectFontBaseName(filePath: string, fallbackName: string): string {
  const normalized = filePath.toLowerCase();
  if (normalized.includes('timesbd')) return '/TimesNewRoman-Bold';
  if (normalized.includes('timesbi')) return '/TimesNewRoman-BoldItalic';
  if (normalized.includes('timesi')) return '/TimesNewRoman-Italic';
  if (normalized.includes('times')) return '/TimesNewRoman';
  if (normalized.includes('liberationserif-bold')) return '/LiberationSerif-Bold';
  if (normalized.includes('liberationserif-italic'))
    return '/LiberationSerif-Italic';
  if (normalized.includes('liberationserif')) return '/LiberationSerif';
  if (normalized.includes('dejavuserif-bold')) return '/DejaVuSerif-Bold';
  if (normalized.includes('dejavuserif')) return '/DejaVuSerif';
  if (normalized.includes('arialbd')) return '/Arial-Bold';
  if (normalized.includes('ariali')) return '/Arial-Italic';
  if (normalized.includes('arial')) return '/Arial';
  if (normalized.includes('dejavusans-bold')) return '/DejaVuSans-Bold';
  if (normalized.includes('dejavusans')) return '/DejaVuSans';
  if (normalized.includes('liberationsans-bold')) return '/LiberationSans-Bold';
  if (normalized.includes('liberationsans-italic'))
    return '/LiberationSans-Italic';
  return fallbackName;
}

/**
 * Synchronous TrueType font parser & Type0 CIDFontType2 embedder supporting
 * full Vietnamese Unicode via Identity-H + ToUnicode CMap.
 */
export class PdfFont {
  readonly embedded: boolean;
  readonly baseFontName: string;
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

  private constructor(filePath: string | null, fallbackName = '/LiberationSans') {
    this.baseFontName = filePath
      ? detectFontBaseName(filePath, fallbackName)
      : '/Helvetica';
    try {
      this.bytes = filePath ? readFileSync(filePath) : Buffer.alloc(0);
      this.embedded = this.bytes.length > 0;
      if (this.embedded) this.parse();
    } catch {
      this.bytes = Buffer.alloc(0);
      this.embedded = false;
    }
  }

  static load(
    kind: DocumentKind,
    variant: 'regular' | 'bold' | 'italic',
  ): PdfFont {
    const legalCandidates: Record<'regular' | 'bold' | 'italic', string[]> = {
      regular: [
        'C:/Windows/Fonts/times.ttf',
        '/usr/share/fonts/truetype/liberation/LiberationSerif-Regular.ttf',
        '/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf',
      ],
      bold: [
        'C:/Windows/Fonts/timesbd.ttf',
        '/usr/share/fonts/truetype/liberation/LiberationSerif-Bold.ttf',
        '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Bold.ttf',
      ],
      italic: [
        'C:/Windows/Fonts/timesi.ttf',
        '/usr/share/fonts/truetype/liberation/LiberationSerif-Italic.ttf',
        '/usr/share/fonts/truetype/dejavu/DejaVuSerif-Italic.ttf',
      ],
    };

    const financialCandidates: Record<'regular' | 'bold' | 'italic', string[]> =
      {
        regular: [
          'C:/Windows/Fonts/arial.ttf',
          'C:/Windows/Fonts/tahoma.ttf',
          '/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf',
        ],
        bold: [
          'C:/Windows/Fonts/arialbd.ttf',
          'C:/Windows/Fonts/tahomabd.ttf',
          '/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf',
        ],
        italic: [
          'C:/Windows/Fonts/ariali.ttf',
          '/usr/share/fonts/truetype/dejavu/DejaVuSans-Oblique.ttf',
        ],
      };

    const candidates =
      kind === 'legal'
        ? legalCandidates[variant]
        : financialCandidates[variant];
    for (const fontPath of candidates) {
      if (existsSync(fontPath)) {
        const font = new PdfFont(fontPath);
        if (font.embedded) return font;
      }
    }

    const bundledName =
      variant === 'bold'
        ? 'LiberationSans-Bold.ttf'
        : variant === 'italic'
          ? 'LiberationSans-Italic.ttf'
          : 'LiberationSans-Regular.ttf';
    let bundledPath: string;
    try {
      bundledPath = require.resolve(`pdfjs-dist/standard_fonts/${bundledName}`);
    } catch {
      bundledPath = resolve(
        __dirname,
        '../../../../node_modules/pdfjs-dist/standard_fonts',
        bundledName,
      );
    }
    return new PdfFont(bundledPath, `/${bundledName.replace('.ttf', '')}`);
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
      if (range.idRangeOffset === undefined && range.delta === undefined) {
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

  /** Actual rendered width in points from TrueType glyph advance widths. */
  measure(value: unknown, size: number): number {
    const text = displayValue(value);
    if (!this.embedded) return text.length * size * 0.5;
    let total = 0;
    for (const character of text) {
      const glyph = this.glyphFor(character.codePointAt(0) ?? 63);
      total += glyph ? (this.widths.get(glyph) ?? 550) : 550;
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
      .map((glyph) => `${glyph} [${this.widths.get(glyph) ?? 550}]`);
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
    const baseFont = this.baseFontName;
    const descriptor = `<< /Type /FontDescriptor /FontName ${baseFont} /Flags 32 /FontBBox [${xMin} ${yMin} ${xMax} ${yMax}] /ItalicAngle 0 /Ascent ${ascent} /Descent ${descent} /CapHeight ${capHeight} /StemV 80 /FontFile2 ${ids.file} 0 R >>`;
    const cidFont = `<< /Type /Font /Subtype /CIDFontType2 /BaseFont ${baseFont} /CIDSystemInfo << /Registry (Adobe) /Ordering (Identity) /Supplement 0 >> /FontDescriptor ${ids.descriptor} 0 R /DW 550 /W ${this.toWidthArray()} /CIDToGIDMap /Identity >>`;
    const type0 = `<< /Type /Font /Subtype /Type0 /BaseFont ${baseFont} /Encoding /Identity-H /DescendantFonts [${ids.cid} 0 R] /ToUnicode ${ids.toUnicode} 0 R >>`;
    const file = Buffer.concat([
      Buffer.from(`<< /Length ${this.bytes.length} >>\nstream\n`, 'ascii'),
      this.bytes,
      Buffer.from('\nendstream', 'ascii'),
    ]);
    const toUnicodeStream = this.toUnicodeStream();
    const toUnicode = Buffer.concat([
      Buffer.from(
        `<< /Length ${toUnicodeStream.length} >>\nstream\n`,
        'ascii',
      ),
      toUnicodeStream,
      Buffer.from('\nendstream', 'ascii'),
    ]);
    return [type0, cidFont, descriptor, file, toUnicode];
  }
}

export type DecodedPng = {
  height: number;
  rgb: Buffer;
  width: number;
};

/** Decodes RGB/RGBA PNGs (e.g. LoanSignaturePad captures) into PDF inline image bytes. */
export function decodeSignaturePng(
  input: Buffer | null | undefined,
): DecodedPng | null {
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
  if (
    !width ||
    !height ||
    bitDepth !== 8 ||
    !idat.length ||
    ![2, 6].includes(colorType)
  ) {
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
        const left =
          column >= bytesPerPixel ? rows[rowStart + column - bytesPerPixel] : 0;
        const up = row > 0 ? rows[rowStart - rowBytes + column] : 0;
        const upperLeft =
          row > 0 && column >= bytesPerPixel
            ? rows[rowStart - rowBytes + column - bytesPerPixel]
            : 0;
        let value = raw;
        if (filter === 1) value = (raw + left) & 0xff;
        else if (filter === 2) value = (raw + up) & 0xff;
        else if (filter === 3)
          value = (raw + Math.floor((left + up) / 2)) & 0xff;
        else if (filter === 4) {
          const estimate = left + up - upperLeft;
          const pa = Math.abs(estimate - left);
          const pb = Math.abs(estimate - up);
          const pc = Math.abs(estimate - upperLeft);
          const predictor =
            pa <= pb && pa <= pc ? left : pb <= pc ? up : upperLeft;
          value = (raw + predictor) & 0xff;
        } else if (filter !== 0) {
          return null;
        }
        rows[rowStart + column] = value;
      }
    }

    const rgb = Buffer.alloc(width * height * 3);
    let left = width;
    let top = height;
    let right = -1;
    let bottom = -1;
    for (let index = 0; index < width * height; index += 1) {
      const source = index * bytesPerPixel;
      const target = index * 3;
      const alpha = colorType === 6 ? rows[source + 3] / 255 : 1;
      rgb[target] = Math.round(rows[source] * alpha + 255 * (1 - alpha));
      rgb[target + 1] = Math.round(
        rows[source + 1] * alpha + 255 * (1 - alpha),
      );
      rgb[target + 2] = Math.round(
        rows[source + 2] * alpha + 255 * (1 - alpha),
      );
      if (Math.min(rgb[target], rgb[target + 1], rgb[target + 2]) < 245) {
        const x = index % width;
        const y = Math.floor(index / width);
        left = Math.min(left, x);
        right = Math.max(right, x);
        top = Math.min(top, y);
        bottom = Math.max(bottom, y);
      }
    }
    if (right < left) return null;
    const croppedWidth = right - left + 1;
    const croppedHeight = bottom - top + 1;
    const cropped = Buffer.alloc(croppedWidth * croppedHeight * 3);
    for (let y = top; y <= bottom; y += 1) {
      const start = (y * width + left) * 3;
      rgb.copy(
        cropped,
        (y - top) * croppedWidth * 3,
        start,
        start + croppedWidth * 3,
      );
    }
    return { height: croppedHeight, rgb: cropped, width: croppedWidth };
  } catch {
    return null;
  }
}

export type FontStyle = 'regular' | 'bold' | 'italic';
export type Align = 'left' | 'center' | 'right';
type Page = { commands: string[] };

/** True-metric word wrapper breaking overly long unbreakable tokens safely. */
export function wrapText(
  value: unknown,
  maxWidth: number,
  font: PdfFont,
  size: number,
): string[] {
  const raw = displayValue(value);
  if (!raw.trim()) return [''];
  const paragraphs = raw.split(/\r?\n/);
  const lines: string[] = [];

  for (const paragraph of paragraphs) {
    const words = paragraph.trim().split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push('');
      continue;
    }
    let currentLine = '';
    for (const word of words) {
      if (!currentLine) {
        if (font.measure(word, size) <= maxWidth) {
          currentLine = word;
        } else {
          // Break oversized token cleanly by character width.
          let chunk = '';
          for (const ch of word) {
            if (chunk && font.measure(chunk + ch, size) > maxWidth) {
              lines.push(chunk);
              chunk = ch;
            } else {
              chunk += ch;
            }
          }
          currentLine = chunk;
        }
      } else {
        const candidate = `${currentLine} ${word}`;
        if (font.measure(candidate, size) <= maxWidth) {
          currentLine = candidate;
        } else {
          lines.push(currentLine);
          if (font.measure(word, size) <= maxWidth) {
            currentLine = word;
          } else {
            let chunk = '';
            for (const ch of word) {
              if (chunk && font.measure(chunk + ch, size) > maxWidth) {
                lines.push(chunk);
                chunk = ch;
              } else {
                chunk += ch;
              }
            }
            currentLine = chunk;
          }
        }
      }
    }
    if (currentLine) lines.push(currentLine);
  }
  return lines.length > 0 ? lines : [''];
}

export class PdfDocumentBuilder {
  readonly spec: PageSpec;
  readonly palette: DocumentPalette;
  readonly regularFont: PdfFont;
  readonly boldFont: PdfFont;
  readonly italicFont: PdfFont;
  readonly contentWidth: number;
  readonly leftX: number;
  readonly rightX: number;

  private readonly pages: Page[] = [];
  private page: Page;
  private y: number;

  constructor(
    readonly kind: DocumentKind,
    options?: { spec?: PageSpec; palette?: DocumentPalette },
  ) {
    this.spec =
      options?.spec ?? (kind === 'legal' ? LEGAL_PAGE_SPEC : FINANCIAL_PAGE_SPEC);
    this.palette =
      options?.palette ??
      (kind === 'legal' ? LEGAL_PALETTE : FINANCIAL_PALETTE);
    this.leftX = this.spec.marginLeft;
    this.rightX = this.spec.width - this.spec.marginRight;
    this.contentWidth = this.rightX - this.leftX;

    let regular = PdfFont.load(kind, 'regular');
    let bold = PdfFont.load(kind, 'bold');
    let italic = PdfFont.load(kind, 'italic');
    if (!regular.embedded || !bold.embedded) {
      regular = PdfFont.fallback();
      bold = PdfFont.fallback();
      italic = PdfFont.fallback();
    } else if (!italic.embedded) {
      italic = regular;
    }
    this.regularFont = regular;
    this.boldFont = bold;
    this.italicFont = italic;

    this.page = { commands: [] };
    this.pages.push(this.page);
    this.y = this.spec.height - this.spec.marginTop;
  }

  get currentY(): number {
    return this.y;
  }

  get pageCount(): number {
    return this.pages.length;
  }

  private fontRef(style: FontStyle): string {
    return style === 'bold' ? '/F2' : style === 'italic' ? '/F3' : '/F1';
  }

  private fontObj(style: FontStyle): PdfFont {
    return style === 'bold'
      ? this.boldFont
      : style === 'italic'
        ? this.italicFont
        : this.regularFont;
  }

  newPage() {
    this.page = { commands: [] };
    this.pages.push(this.page);
    this.y = this.spec.height - this.spec.marginTop;
  }

  ensure(heightNeeded: number) {
    if (this.y - heightNeeded < this.spec.marginBottom) {
      this.newPage();
    }
  }

  gap(height = 8) {
    this.y -= height;
  }

  drawText(
    value: unknown,
    x: number,
    y: number,
    size: number,
    options: { style?: FontStyle; color?: string } = {},
  ) {
    const style = options.style ?? 'regular';
    const color = options.color ?? this.palette.ink;
    const ref = this.fontRef(style);
    const font = this.fontObj(style);
    this.page.commands.push(
      `${color} rg BT ${ref} ${size} Tf ${x.toFixed(2)} ${y.toFixed(2)} Td ${font.encode(value)} Tj ET`,
    );
  }

  line(
    x1: number,
    y1: number,
    x2: number,
    y2: number,
    color = this.palette.border,
    width = 0.6,
  ) {
    this.page.commands.push(
      `${color} RG ${width} w ${x1.toFixed(2)} ${y1.toFixed(2)} m ${x2.toFixed(2)} ${y2.toFixed(2)} l S`,
    );
  }

  rect(
    x: number,
    yBottom: number,
    width: number,
    height: number,
    options: { fill?: string; stroke?: string; lineWidth?: number } = {},
  ) {
    const lineWidth = options.lineWidth ?? 0.6;
    if (options.fill && options.stroke) {
      this.page.commands.push(
        `${options.fill} rg ${options.stroke} RG ${lineWidth} w ${x.toFixed(2)} ${yBottom.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re B`,
      );
    } else if (options.fill) {
      this.page.commands.push(
        `${options.fill} rg ${x.toFixed(2)} ${yBottom.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re f`,
      );
    } else if (options.stroke) {
      this.page.commands.push(
        `${options.stroke} RG ${lineWidth} w ${x.toFixed(2)} ${yBottom.toFixed(2)} ${width.toFixed(2)} ${height.toFixed(2)} re S`,
      );
    }
  }

  centerText(
    value: unknown,
    size = 10.5,
    options: {
      style?: FontStyle;
      color?: string;
      underline?: boolean;
      underlineWidth?: number;
      lineGap?: number;
    } = {},
  ) {
    const style = options.style ?? 'regular';
    const font = this.fontObj(style);
    const color = options.color ?? this.palette.ink;
    const text = displayValue(value);
    const width = font.measure(text, size);
    const x = Math.max(this.leftX, this.leftX + (this.contentWidth - width) / 2);
    const lineStep = size + (options.lineGap ?? 5);
    this.ensure(lineStep);
    this.drawText(text, x, this.y, size, { style, color });
    if (options.underline) {
      const ruleW = options.underlineWidth ?? width;
      const ruleX = this.leftX + (this.contentWidth - ruleW) / 2;
      this.line(ruleX, this.y - 3, ruleX + ruleW, this.y - 3, color, 0.7);
    }
    this.y -= lineStep;
  }

  paragraph(
    value: unknown,
    options: {
      x?: number;
      maxWidth?: number;
      size?: number;
      lineHeight?: number;
      style?: FontStyle;
      color?: string;
      afterGap?: number;
    } = {},
  ) {
    const x = options.x ?? this.leftX;
    const maxWidth = options.maxWidth ?? this.rightX - x;
    const size = options.size ?? 10.5;
    const lineHeight = options.lineHeight ?? Math.round(size * 1.42 * 10) / 10;
    const style = options.style ?? 'regular';
    const color = options.color ?? this.palette.ink;
    const font = this.fontObj(style);
    const lines = wrapText(value, maxWidth, font, size);

    for (const line of lines) {
      this.ensure(lineHeight);
      this.drawText(line, x, this.y, size, { style, color });
      this.y -= lineHeight;
    }
    if (options.afterGap) {
      this.y -= options.afterGap;
    }
  }

  /** Clean bordered horizontal metadata bar (Contract ID, Version, Date). */
  documentMetadataStrip(
    items: Array<{ label: string; value: string }>,
    options: { columns?: number } = {},
  ) {
    if (items.length === 0) return;
    const cols = Math.min(items.length, options.columns ?? items.length);
    const colWidth = this.contentWidth / cols;
    const barHeight = 32;
    this.ensure(barHeight + 8);
    const topY = this.y + 4;
    const bottomY = topY - barHeight;
    this.rect(this.leftX, bottomY, this.contentWidth, barHeight, {
      fill: this.palette.surfaceBg,
      stroke: this.palette.border,
      lineWidth: 0.6,
    });
    items.slice(0, cols).forEach((item, index) => {
      const cellX = this.leftX + index * colWidth;
      if (index > 0) {
        this.line(cellX, bottomY + 5, cellX, topY - 5, this.palette.border, 0.45);
      }
      this.drawText(item.label.toUpperCase(), cellX + 8, topY - 11, 7.2, {
        style: 'bold',
        color: this.palette.muted,
      });
      const valLines = wrapText(item.value, colWidth - 16, this.boldFont, 9);
      this.drawText(valLines[0] ?? '—', cellX + 8, topY - 24, 9, {
        style: 'bold',
        color: this.palette.ink,
      });
    });
    this.y = bottomY - 14;
  }

  /** Prevents orphan headings at page bottoms with automatic guard height. */
  sectionHeading(title: string, roman = '') {
    const label = roman ? `${roman}. ${title}` : title;
    this.ensure(58);
    this.drawText(label, this.leftX, this.y, 11.5, {
      style: 'bold',
      color: this.palette.accent,
    });
    this.line(
      this.leftX,
      this.y - 4.5,
      this.rightX,
      this.y - 4.5,
      this.palette.border,
      0.8,
    );
    this.y -= 20;
  }

  clauseHeading(number: number, title: string) {
    this.gap(4);
    this.ensure(54);
    this.drawText(`ĐIỀU ${number}. ${title}`, this.leftX, this.y, 11.2, {
      style: 'bold',
      color: this.palette.accent,
    });
    this.y -= 17;
  }

  subClause(label: string, content: unknown) {
    const size = 10.3;
    const lineHeight = 14.8;
    const prefix = `${label}.`;
    const indentX = this.leftX + 12;
    const textX = indentX + 26;
    const maxWidth = this.rightX - textX;
    const lines = wrapText(content, maxWidth, this.regularFont, size);

    // Ensure at least first 2 lines stay together with sub-clause label.
    this.ensure(Math.min(lines.length, 2) * lineHeight + 6);

    lines.forEach((line, index) => {
      if (this.y - lineHeight < this.spec.marginBottom) {
        this.newPage();
      }
      if (index === 0) {
        this.drawText(prefix, indentX, this.y, size, {
          style: 'bold',
          color: this.palette.ink,
        });
      }
      this.drawText(line, textX, this.y, size, {
        style: 'regular',
        color: this.palette.ink,
      });
      this.y -= lineHeight;
    });
    this.y -= 4.5;
  }

  /** Clean aligned label/value list for Party details without dotted blanks. */
  keyValueRows(
    rows: Array<{ label: string; value: string | null | undefined }>,
    options: { labelWidth?: number; size?: number } = {},
  ) {
    const labelWidth = options.labelWidth ?? 138;
    const size = options.size ?? 10.2;
    const lineHeight = 14.5;
    const valueX = this.leftX + labelWidth;
    const valueMaxWidth = this.rightX - valueX;

    for (const row of rows) {
      const valueText = (row.value ?? '').trim() || '—';
      const lines = wrapText(valueText, valueMaxWidth, this.regularFont, size);
      this.ensure(lines.length * lineHeight + 3);
      this.drawText(row.label, this.leftX + 8, this.y, size, {
        style: 'regular',
        color: this.palette.muted,
      });
      lines.forEach((line, idx) => {
        this.drawText(line, valueX, this.y - idx * lineHeight, size, {
          style: idx === 0 && valueText !== '—' ? 'bold' : 'regular',
          color: valueText === '—' ? this.palette.subtle : this.palette.ink,
        });
      });
      this.y -= lines.length * lineHeight + 3;
    }
    this.y -= 4;
  }

  /** Two-column compact key-value grid for metadata / participation evidence. */
  twoColumnGrid(rows: Array<[string, string, string, string]>) {
    const colGap = 16;
    const colWidth = (this.contentWidth - colGap) / 2;
    const x2 = this.leftX + colWidth + colGap;

    for (const [leftLabel, leftValue, rightLabel, rightValue] of rows) {
      const leftLines = wrapText(leftValue || '—', colWidth, this.boldFont, 9.2);
      const rightLines = wrapText(
        rightValue || '—',
        colWidth,
        this.boldFont,
        9.2,
      );
      const lineCount = Math.max(leftLines.length, rightLines.length);
      const rowHeight = 16 + lineCount * 12.5;
      this.ensure(rowHeight);

      this.drawText(leftLabel.toUpperCase(), this.leftX, this.y, 7.2, {
        style: 'bold',
        color: this.palette.muted,
      });
      this.drawText(rightLabel.toUpperCase(), x2, this.y, 7.2, {
        style: 'bold',
        color: this.palette.muted,
      });
      leftLines.forEach((line, index) =>
        this.drawText(line, this.leftX, this.y - 12 - index * 12, 9.2, {
          style: 'bold',
          color: this.palette.ink,
        }),
      );
      rightLines.forEach((line, index) =>
        this.drawText(line, x2, this.y - 12 - index * 12, 9.2, {
          style: 'bold',
          color: this.palette.ink,
        }),
      );
      this.y -= rowHeight;
    }
  }

  noticeBox(title: string, body: string) {
    const size = 9.3;
    const lineHeight = 13.5;
    const padX = 12;
    const padY = 10;
    const lines = wrapText(
      body,
      this.contentWidth - padX * 2,
      this.regularFont,
      size,
    );
    const boxHeight = padY * 2 + 14 + lines.length * lineHeight;
    this.ensure(boxHeight + 8);
    const topY = this.y + 4;
    const bottomY = topY - boxHeight;
    this.rect(this.leftX, bottomY, this.contentWidth, boxHeight, {
      fill: this.palette.surfaceBg,
      stroke: this.palette.border,
      lineWidth: 0.6,
    });
    this.rect(this.leftX, bottomY, 2.5, boxHeight, {
      fill: this.palette.accent,
    });
    this.drawText(title, this.leftX + padX, topY - padY - 7, 9.2, {
      style: 'bold',
      color: this.palette.accent,
    });
    lines.forEach((line, idx) => {
      this.drawText(
        line,
        this.leftX + padX,
        topY - padY - 22 - idx * lineHeight,
        size,
        { style: 'regular', color: this.palette.muted },
      );
    });
    this.y = bottomY - 12;
  }

  signatureImage(
    image: Buffer | null | undefined,
    center: number,
    maxWidth: number,
    maxHeight: number,
  ): boolean {
    const decoded = decodeSignaturePng(image);
    if (!decoded) return false;
    const scale = Math.min(maxWidth / decoded.width, maxHeight / decoded.height);
    const width = Math.max(1, decoded.width * scale);
    const height = Math.max(1, decoded.height * scale);
    this.ensure(height + 16);
    const x = center - width / 2;
    const y = this.y - height;
    const compressed = deflateSync(decoded.rgb).toString('hex').toUpperCase();
    this.page.commands.push(
      `q ${width.toFixed(2)} 0 0 ${height.toFixed(2)} ${x.toFixed(2)} ${y.toFixed(2)} cm BI /W ${decoded.width} /H ${decoded.height} /CS /RGB /BPC 8 /F [/ASCIIHexDecode /FlateDecode] ID ${compressed}> EI Q`,
    );
    this.y = y - 14;
    return true;
  }

  table(config: {
    headers: string[];
    rows: string[][];
    widths: number[];
    alignments?: Align[];
    summaryRow?: string[];
    highlightLastRow?: boolean;
    repeatHeader?: boolean;
    fontSize?: number;
  }) {
    const {
      headers,
      rows,
      widths,
      alignments = headers.map(() => 'left' as Align),
      summaryRow,
      highlightLastRow = false,
      repeatHeader = true,
      fontSize = 8.8,
    } = config;

    const totalWidth = widths.reduce((sum, w) => sum + w, 0);
    const padX = 7;
    const headerHeight = 21;
    const lineHeight = 11.5;

    const drawAlignedCell = (
      text: string,
      colX: number,
      colW: number,
      baselineY: number,
      align: Align,
      style: FontStyle,
      color: string,
      size: number,
    ) => {
      const font = this.fontObj(style);
      const measured = font.measure(text, size);
      let x = colX + padX;
      if (align === 'right') {
        x = Math.max(colX + padX, colX + colW - padX - measured);
      } else if (align === 'center') {
        x = Math.max(colX + padX, colX + (colW - measured) / 2);
      }
      this.drawText(text, x, baselineY, size, { style, color });
    };

    const drawHeader = () => {
      this.ensure(headerHeight + 22);
      const topY = this.y + 4;
      const bottomY = topY - headerHeight;
      this.rect(this.leftX, bottomY, totalWidth, headerHeight, {
        fill: this.palette.tableHeaderBg,
        stroke: this.palette.border,
        lineWidth: 0.65,
      });
      let x = this.leftX;
      headers.forEach((header, index) => {
        const w = widths[index];
        drawAlignedCell(
          header,
          x,
          w,
          topY - 13.5,
          alignments[index] ?? 'left',
          'bold',
          this.palette.accent,
          fontSize - 0.3,
        );
        x += w;
      });
      this.y = bottomY;
    };

    const renderDataRow = (
      row: string[],
      rowIndex: number,
      isTotalOrHighlight: boolean,
    ) => {
      const wrappedCols = row.map((cell, colIndex) =>
        wrapText(
          cell,
          Math.max(20, widths[colIndex] - padX * 2),
          isTotalOrHighlight ? this.boldFont : this.regularFont,
          fontSize,
        ),
      );
      const maxLines = Math.max(1, ...wrappedCols.map((lines) => lines.length));
      const rowHeight = Math.max(18.5, maxLines * lineHeight + 7);

      if (this.y - rowHeight < this.spec.marginBottom) {
        this.newPage();
        if (repeatHeader) drawHeader();
      }

      const topY = this.y;
      const bottomY = topY - rowHeight;
      const fill = isTotalOrHighlight
        ? this.palette.tableHeaderBg
        : rowIndex % 2 === 1
          ? this.palette.tableZebraBg
          : undefined;
      if (fill) {
        this.rect(this.leftX, bottomY, totalWidth, rowHeight, { fill });
      }
      this.line(
        this.leftX,
        bottomY,
        this.leftX + totalWidth,
        bottomY,
        this.palette.border,
        isTotalOrHighlight ? 0.75 : 0.4,
      );
      // Crisp outer left/right border lines matching header box.
      this.line(this.leftX, topY, this.leftX, bottomY, this.palette.border, 0.5);
      this.line(
        this.leftX + totalWidth,
        topY,
        this.leftX + totalWidth,
        bottomY,
        this.palette.border,
        0.5,
      );

      let x = this.leftX;
      wrappedCols.forEach((lines, colIndex) => {
        const w = widths[colIndex];
        const align = alignments[colIndex] ?? 'left';
        const style: FontStyle = isTotalOrHighlight ? 'bold' : 'regular';
        lines.forEach((line, lineIdx) => {
          const lineY = topY - 12.5 - lineIdx * lineHeight;
          drawAlignedCell(
            line,
            x,
            w,
            lineY,
            align,
            style,
            isTotalOrHighlight ? this.palette.accent : this.palette.ink,
            fontSize,
          );
        });
        x += w;
      });
      this.y = bottomY;
    };

    drawHeader();
    rows.forEach((row, index) => {
      const highlight = highlightLastRow && index === rows.length - 1;
      renderDataRow(row, index, highlight);
    });
    if (summaryRow) {
      renderDataRow(summaryRow, rows.length, true);
    }
    this.y -= 13;
  }

  /** Writes consistent footer rule, document metadata, and right-aligned Page X / Y. */
  addFooter(leftText: string) {
    const total = this.pages.length;
    const size = 8;
    const footerY = this.spec.footerY;
    const ruleY = footerY + 13;

    this.pages.forEach((page, index) => {
      const pageLabel = `Trang ${index + 1} / ${total}`;
      const pageLabelWidth = this.regularFont.measure(pageLabel, size);
      page.commands.push(
        `${this.palette.border} RG 0.5 w ${this.leftX.toFixed(2)} ${ruleY.toFixed(2)} m ${this.rightX.toFixed(2)} ${ruleY.toFixed(2)} l S`,
      );
      page.commands.push(
        `${this.palette.muted} rg BT /F1 ${size} Tf ${this.leftX.toFixed(2)} ${footerY.toFixed(2)} Td ${this.regularFont.encode(leftText)} Tj ET`,
      );
      page.commands.push(
        `${this.palette.muted} rg BT /F1 ${size} Tf ${(this.rightX - pageLabelWidth).toFixed(2)} ${footerY.toFixed(2)} Td ${this.regularFont.encode(pageLabel)} Tj ET`,
      );
    });
  }

  toBuffer(): Buffer {
    const pageObjectIds = this.pages.map((_, index) => 3 + index * 2);
    const fontBaseId = 3 + this.pages.length * 2;
    const embeddedFonts =
      this.regularFont.embedded &&
      this.boldFont.embedded &&
      this.italicFont.embedded;
    const fontRegularId = fontBaseId;
    const fontBoldId = embeddedFonts ? fontBaseId + 5 : fontBaseId + 1;
    const fontItalicId = embeddedFonts ? fontBaseId + 10 : fontBaseId + 2;

    const objects: PdfObject[] = [
      '<< /Type /Catalog /Pages 2 0 R >>',
      `<< /Type /Pages /Kids [${pageObjectIds.map((id) => `${id} 0 R`).join(' ')}] /Count ${this.pages.length} >>`,
    ];

    this.pages.forEach((page, index) => {
      const pageId = pageObjectIds[index];
      const contentId = pageId + 1;
      const content = page.commands.join('\n');
      objects.push(
        `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${this.spec.width} ${this.spec.height}] /Resources << /Font << /F1 ${fontRegularId} 0 R /F2 ${fontBoldId} 0 R /F3 ${fontItalicId} 0 R >> >> /Contents ${contentId} 0 R >>`,
        `<< /Length ${Buffer.byteLength(content, 'ascii')} >>\nstream\n${content}\nendstream`,
      );
    });

    if (embeddedFonts) {
      objects.push(
        ...this.regularFont.toPdfObjects({
          type0: fontBaseId,
          cid: fontBaseId + 1,
          descriptor: fontBaseId + 2,
          file: fontBaseId + 3,
          toUnicode: fontBaseId + 4,
        }),
        ...this.boldFont.toPdfObjects({
          type0: fontBaseId + 5,
          cid: fontBaseId + 6,
          descriptor: fontBaseId + 7,
          file: fontBaseId + 8,
          toUnicode: fontBaseId + 9,
        }),
        ...this.italicFont.toPdfObjects({
          type0: fontBaseId + 10,
          cid: fontBaseId + 11,
          descriptor: fontBaseId + 12,
          file: fontBaseId + 13,
          toUnicode: fontBaseId + 14,
        }),
      );
    } else {
      objects.push(
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica /Encoding /WinAnsiEncoding >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold /Encoding /WinAnsiEncoding >>',
        '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Oblique /Encoding /WinAnsiEncoding >>',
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
}
