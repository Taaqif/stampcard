import { isBarcodeFormat, type BarcodeFormat, type CardField } from "@stampcard/shared";
import { unzipSync } from "fflate";
import { parseCsv } from "./csv";
import { sniffImage } from "./image";

export type ImportedCard = {
  sourceId: string;
  name: string;
  number: string;
  barcodeFormat: BarcodeFormat | null;
  color: string;
  notes: string;
  favorite: boolean;
  expiresOn: string | null;
  fields: CardField[];
  logo?: { data: Buffer; mime: string };
};

export class CatimaImportError extends Error {}

/** Catima stores colours as signed 32-bit ARGB ints. */
function argbToHex(v: string): string {
  const n = Number.parseInt(v, 10);
  if (!Number.isFinite(n)) return "#1f2937";
  return `#${((n >>> 0) & 0xffffff).toString(16).padStart(6, "0")}`;
}

/** Catima stores dates as epoch milliseconds. */
function msToDate(v: string | undefined): string | null {
  const n = Number(v);
  if (!v || !Number.isFinite(n) || n <= 0) return null;
  return new Date(n).toISOString().slice(0, 10);
}

/** Catima balance is a decimal string; balancetype is an ISO currency code, or empty for points. */
function balanceField(balance: string | undefined, type: string | undefined): CardField | null {
  const amount = Number(balance);
  if (!balance || !Number.isFinite(amount) || amount === 0) return null;
  const currency = type?.trim();
  if (currency) {
    try {
      return { label: "Balance", value: new Intl.NumberFormat("en", { style: "currency", currency }).format(amount), secret: false };
    } catch {
      return { label: "Balance", value: `${balance} ${currency}`, secret: false };
    }
  }
  return { label: "Points", value: balance, secret: false };
}

/** Split records into tables separated by blank lines (Catima v2 multi-section format). */
function sections(records: string[][]): string[][][] {
  const out: string[][][] = [];
  let cur: string[][] = [];
  for (const r of records) {
    if (r.length === 1 && r[0] === "") {
      if (cur.length) out.push(cur);
      cur = [];
    } else cur.push(r);
  }
  if (cur.length) out.push(cur);
  return out;
}

function tableToObjects(table: string[][]): Record<string, string>[] {
  const [header, ...rows] = table;
  if (!header) return [];
  return rows.map((r) => Object.fromEntries(header.map((h, i) => [h.trim(), r[i] ?? ""])));
}

export function parseCatimaCsv(text: string): ImportedCard[] {
  const records = parseCsv(text);
  const secs = sections(records);
  let cardTable: string[][] | undefined;

  if (secs[0]?.length === 1 && secs[0][0]?.length === 1 && /^\d+$/.test(secs[0][0][0]!)) {
    // v2+: version, groups, cards, card-group links
    cardTable = secs.find((s) => s[0]?.includes("store") && s[0]?.includes("cardid"));
  } else {
    // v1: single table of cards
    cardTable = secs[0];
  }
  if (!cardTable || !cardTable[0]?.includes("cardid")) {
    throw new CatimaImportError("This doesn't look like a Catima export (no cards table found)");
  }

  return tableToObjects(cardTable).map((r) => {
    const cardId = r.cardid ?? "";
    const barcodeId = r.barcodeid?.trim() || "";
    const number = barcodeId || cardId;
    const notes = [r.note?.trim(), barcodeId && barcodeId !== cardId ? `Card number: ${cardId}` : ""]
      .filter(Boolean)
      .join("\n\n");
    const type = r.barcodetype?.trim() ?? "";
    return {
      sourceId: r._id ?? "",
      name: (r.store ?? "").trim() || "Untitled card",
      number,
      barcodeFormat: isBarcodeFormat(type) ? type : null,
      color: r.headercolor ? argbToHex(r.headercolor) : "#1f2937",
      notes,
      favorite: r.starstatus === "1",
      expiresOn: msToDate(r.expiry),
      fields: [
        balanceField(r.balance, r.balancetype),
        msToDate(r.validfrom) ? { label: "Valid from", value: msToDate(r.validfrom)!, secret: false } : null,
      ].filter((f): f is CardField => f !== null),
    };
  });
}

/** Accepts a Catima .zip export or a bare catima.csv. */
export function parseCatimaExport(file: Uint8Array): ImportedCard[] {
  const isZip = file[0] === 0x50 && file[1] === 0x4b;
  if (!isZip) return parseCatimaCsv(new TextDecoder().decode(file));

  // Encrypted zip entries have general-purpose flag bit 0 set; fflate can't decrypt them.
  if ((file[6]! & 0x01) === 1) {
    throw new CatimaImportError("Password-protected exports aren't supported yet. Export from Catima without a password.");
  }

  let entries: Record<string, Uint8Array>;
  try {
    entries = unzipSync(file);
  } catch {
    throw new CatimaImportError("Could not read zip file");
  }
  const csvName = Object.keys(entries).find((n) => n.toLowerCase().endsWith("catima.csv"));
  if (!csvName) throw new CatimaImportError("No catima.csv in the zip");
  const cards = parseCatimaCsv(new TextDecoder().decode(entries[csvName]!));

  for (const card of cards) {
    // Catima stores card images as card_<id>_icon.png (and _front / _back).
    const iconName = Object.keys(entries).find((n) => n.endsWith(`card_${card.sourceId}_icon.png`));
    const data = iconName ? entries[iconName] : undefined;
    if (data && data.length <= 1024 * 1024) {
      const mime = sniffImage(data);
      if (mime) card.logo = { data: Buffer.from(data), mime };
    }
  }
  return cards;
}
