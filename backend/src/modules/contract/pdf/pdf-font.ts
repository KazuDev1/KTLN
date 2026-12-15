import type { DocumentKind } from './pdf-engine';
import { existsSync, readFileSync } from 'fs';
import { resolve } from 'path';

export type PdfObject = string | Buffer;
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
  if (normalized.includes('liberationserif-bold'))
    return '/LiberationSerif-Bold';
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

  private constructor(
    filePath: string | null,
    fallbackName = '/LiberationSans',
  ) {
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
      Buffer.from(`<< /Length ${toUnicodeStream.length} >>\nstream\n`, 'ascii'),
      toUnicodeStream,
      Buffer.from('\nendstream', 'ascii'),
    ]);
    return [type0, cidFont, descriptor, file, toUnicode];
  }
}
