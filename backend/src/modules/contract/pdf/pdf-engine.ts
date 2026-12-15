import { deflateSync } from 'zlib';

import { PdfFont, displayValue, type PdfObject } from './pdf-font';
import { decodeSignaturePng } from './signature-png';
export { PdfFont, displayValue } from './pdf-font';
export { decodeSignaturePng, type DecodedPng } from './signature-png';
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
      options?.spec ??
      (kind === 'legal' ? LEGAL_PAGE_SPEC : FINANCIAL_PAGE_SPEC);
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
    const x = Math.max(
      this.leftX,
      this.leftX + (this.contentWidth - width) / 2,
    );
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
        this.line(
          cellX,
          bottomY + 5,
          cellX,
          topY - 5,
          this.palette.border,
          0.45,
        );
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
    // Keep the full line height and reserve space for the unsplit signature block.
    this.y -= 2;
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
      const leftLines = wrapText(
        leftValue || '—',
        colWidth,
        this.boldFont,
        9.2,
      );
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
    const scale = Math.min(
      maxWidth / decoded.width,
      maxHeight / decoded.height,
    );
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
      alignments = headers.map(() => 'left'),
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
      this.line(
        this.leftX,
        topY,
        this.leftX,
        bottomY,
        this.palette.border,
        0.5,
      );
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
