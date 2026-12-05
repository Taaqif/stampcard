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
