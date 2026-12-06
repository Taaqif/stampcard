import type { BarcodeFormat } from "@stampcard/shared";
import type { BarcodeType } from "expo-camera";

/** Camera barcode types → our (ZXing/Catima) format names. */
export const FROM_CAMERA: Record<string, BarcodeFormat> = {
  qr: "QR_CODE",
  ean13: "EAN_13",
  ean8: "EAN_8",
  upc_a: "UPC_A",
  upc_e: "UPC_E",
  code128: "CODE_128",
  code39: "CODE_39",
  code93: "CODE_93",
  codabar: "CODABAR",
  itf14: "ITF",
  pdf417: "PDF_417",
  aztec: "AZTEC",
  datamatrix: "DATA_MATRIX",
};

export const CAMERA_TYPES = Object.keys(FROM_CAMERA) as BarcodeType[];

export type ScanResult = { value: string; format: BarcodeFormat | null };

/** Hand-off from the scanner screen back to the form that opened it. */
let pending: ScanResult | null = null;
export const putScan = (r: ScanResult) => {
  pending = r;
};
export const takeScan = () => {
  const r = pending;
  pending = null;
  return r;
};

/** Camera type → format; ML Kit reports 12-digit UPC-A as EAN-13 with a leading 0. */
export function scanToResult(type: string, data: string): ScanResult {
  let format = FROM_CAMERA[type.toLowerCase().replace(/[^a-z0-9]/g, "")] ?? FROM_CAMERA[type] ?? null;
  let value = data;
  if (format === "EAN_13" && value.length === 13 && value.startsWith("0")) {
    format = "UPC_A";
    value = value.slice(1);
  }
  return { value, format };
}
