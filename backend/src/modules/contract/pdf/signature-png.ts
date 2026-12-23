import { inflateSync } from 'zlib';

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
    width * height > 4_000_000 ||
    bitDepth !== 8 ||
    !idat.length ||
    ![2, 6].includes(colorType)
  ) {
    return null;
  }

  try {
    const bytesPerPixel = colorType === 6 ? 4 : 3;
    const rowBytes = width * bytesPerPixel;
    const expected = height * (rowBytes + 1);
    const decoded = inflateSync(Buffer.concat(idat), {
      maxOutputLength: expected,
    });
    if (decoded.length !== expected) return null;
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
