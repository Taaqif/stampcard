import type { BarcodeFormat } from "@stampcard/shared";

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
