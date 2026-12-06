/** Read pixel dimensions from image headers without decoding. */
export function imageSize(buf: Buffer, mime: string): { width: number; height: number } | null {
  try {
    switch (mime) {
      case "image/png":
        return { width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) };
      case "image/gif":
        return { width: buf.readUInt16LE(6), height: buf.readUInt16LE(8) };
      case "image/webp":
        return webpSize(buf);
      case "image/jpeg":
        return jpegSize(buf);
      case "image/x-icon": {
        const best = largestIcoEntry(buf);
        return best ? { width: best.width, height: best.height } : null;
      }
    }
  } catch {
    /* truncated or malformed */
  }
  return null;
}

function webpSize(b: Buffer) {
  const chunk = b.toString("ascii", 12, 16);
  if (chunk === "VP8X") return { width: 1 + b.readUIntLE(24, 3), height: 1 + b.readUIntLE(27, 3) };
  if (chunk === "VP8L") {
    const bits = b.readUInt32LE(21);
    return { width: 1 + (bits & 0x3fff), height: 1 + ((bits >> 14) & 0x3fff) };
  }
  if (chunk === "VP8 ") return { width: b.readUInt16LE(26) & 0x3fff, height: b.readUInt16LE(28) & 0x3fff };
  return null;
}

function jpegSize(b: Buffer) {
  let i = 2;
  while (i + 9 < b.length) {
    if (b[i] !== 0xff) return null;
    const marker = b[i + 1]!;
    const len = b.readUInt16BE(i + 2);
    // SOF0..SOF15 except DHT(C4), JPG(C8), DAC(CC)
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { height: b.readUInt16BE(i + 5), width: b.readUInt16BE(i + 7) };
    }
    i += 2 + len;
  }
  return null;
}

type IcoEntry = { width: number; height: number; offset: number; size: number };

function largestIcoEntry(b: Buffer): IcoEntry | null {
  const count = b.readUInt16LE(4);
  let best: IcoEntry | null = null;
  for (let n = 0; n < Math.min(count, 32); n++) {
    const o = 6 + n * 16;
    const e = {
      width: b[o] || 256,
      height: b[o + 1] || 256,
      size: b.readUInt32LE(o + 8),
      offset: b.readUInt32LE(o + 12),
    };
    if (e.offset + e.size > b.length) continue;
    if (!best || e.width * e.height > best.width * best.height) best = e;
  }
  return best;
}

/** Favicons often embed a big PNG; pull it out so we store a crisp image instead of a 16px ICO. */
export function extractLargestPngFromIco(b: Buffer): Buffer | null {
  try {
    const best = largestIcoEntry(b);
    if (!best) return null;
    const data = b.subarray(best.offset, best.offset + best.size);
    return data[0] === 0x89 && data[1] === 0x50 ? Buffer.from(data) : null;
  } catch {
    return null;
  }
}
