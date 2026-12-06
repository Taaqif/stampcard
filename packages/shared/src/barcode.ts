/**
 * Barcode formats. Names follow ZXing / Catima conventions so imports map 1:1.
 */
export const BARCODE_FORMATS = [
  "QR_CODE",
  "EAN_13",
  "EAN_8",
  "UPC_A",
  "UPC_E",
  "CODE_128",
  "CODE_39",
  "CODE_93",
  "CODABAR",
  "ITF",
  "PDF_417",
  "AZTEC",
  "DATA_MATRIX",
] as const;

export type BarcodeFormat = (typeof BARCODE_FORMATS)[number];

export const BARCODE_LABELS: Record<BarcodeFormat, string> = {
  QR_CODE: "QR Code",
  EAN_13: "EAN-13",
  EAN_8: "EAN-8",
  UPC_A: "UPC-A",
  UPC_E: "UPC-E",
  CODE_128: "Code 128",
  CODE_39: "Code 39",
  CODE_93: "Code 93",
  CODABAR: "Codabar",
  ITF: "ITF",
  PDF_417: "PDF417",
  AZTEC: "Aztec",
  DATA_MATRIX: "Data Matrix",
};

/** 2D formats render square; 1D formats render wide. */
export const BARCODE_2D: ReadonlySet<BarcodeFormat> = new Set(["QR_CODE", "AZTEC", "DATA_MATRIX"]);

export function isBarcodeFormat(v: unknown): v is BarcodeFormat {
  return typeof v === "string" && (BARCODE_FORMATS as readonly string[]).includes(v);
}

/** GS1 mod-10 check digit validation (EAN-8, EAN-13, UPC-A). */
function validGs1(digits: string): boolean {
  const nums = [...digits].map(Number);
  const check = nums.pop()!;
  const sum = nums.reverse().reduce((acc, d, i) => acc + d * (i % 2 === 0 ? 3 : 1), 0);
  return (10 - (sum % 10)) % 10 === check;
}

/**
 * Best guess at the barcode format for a manually typed card number.
 * Retail-style numbers with a valid check digit get their EAN/UPC format; everything else
 * gets Code 128, which encodes any printable ASCII and is what most loyalty cards use.
 */
export function guessBarcodeFormat(value: string): BarcodeFormat {
  const v = value.replace(/\s+/g, "");
  if (/^\d+$/.test(v)) {
    if (v.length === 13 && validGs1(v)) return "EAN_13";
    if (v.length === 12 && validGs1(v)) return "UPC_A";
    if (v.length === 8 && validGs1(v)) return "EAN_8";
  }
  if (v.length > 48) return "QR_CODE"; // long payloads don't fit a 1D code on a phone screen
  return "CODE_128";
}

/**
 * Human-readable card number, grouped like it's printed on the card:
 * retail codes use their standard groups (EAN-13 "5 012345 678900"), other long numbers go in fours (or threes).
 * Display only — copy/encode the raw value.
 */
export function formatCardNumber(value: string, format?: BarcodeFormat | null): string {
  const raw = value.trim();
  const d = raw.replace(/\s+/g, "");
  if (!/^\d+$/.test(d)) return raw;
  if (format === "EAN_13" && d.length === 13) return `${d[0]} ${d.slice(1, 7)} ${d.slice(7)}`;
  if (format === "EAN_8" && d.length === 8) return `${d.slice(0, 4)} ${d.slice(4)}`;
  if (format === "UPC_A" && d.length === 12) return `${d[0]} ${d.slice(1, 6)} ${d.slice(6, 11)} ${d[11]}`;
  if (format === "UPC_E" && d.length === 8) return `${d[0]} ${d.slice(1, 7)} ${d[7]}`;
  if (d.length < 8) return d;
  // Fours like a bank card; threes when that splits evenly and fours wouldn't (9 → "123 456 789", not "1234 5678 9").
  const size = d.length % 4 !== 0 && d.length % 3 === 0 ? 3 : 4;
  return d.match(new RegExp(`.{1,${size}}`, "g"))!.join(" ");
}

/** Our format names → bwip-js encoder ids. */
export const BWIP_ID: Record<BarcodeFormat, string> = {
  QR_CODE: "qrcode",
  EAN_13: "ean13",
  EAN_8: "ean8",
  UPC_A: "upca",
  UPC_E: "upce",
  CODE_128: "code128",
  CODE_39: "code39",
  CODE_93: "code93",
  CODABAR: "rationalizedCodabar",
  ITF: "interleaved2of5",
  PDF_417: "pdf417",
  AZTEC: "azteccode",
  DATA_MATRIX: "datamatrix",
};

/** Normalise card data into what the encoder expects. */
export function encoderText(format: BarcodeFormat, value: string) {
  if (format === "CODABAR" && !/^[A-D].*[A-D]$/i.test(value)) return `A${value}A`;
  return value;
}
