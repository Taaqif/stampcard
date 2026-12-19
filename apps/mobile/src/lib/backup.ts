import { cardInput } from "@stampcard/shared";
import * as DocumentPicker from "expo-document-picker";
import { File, Paths } from "expo-file-system";
import * as Sharing from "expo-sharing";
import { z } from "zod";
import { createCard, getCard, getCards, logoDir, setLogo } from "./cards";

/** A phone with no server has no other copy of its cards: back them up to a file (logos included). */
const backupFile = z.object({
  app: z.literal("stampcard"),
  version: z.literal(1),
  exportedAt: z.string(),
  cards: z.array(
    cardInput.extend({
      id: z.string().uuid(),
      logo: z.string().nullable().optional(),
    }),
  ),
});

export async function exportBackup() {
  const cards = getCards().map((c) => {
    let logo: string | null = null;
    if (c.logoUri) {
      try {
        logo = new File(c.logoUri).base64Sync();
      } catch {
        logo = null;
      }
    }
    return {
      id: c.id,
      name: c.name,
      number: c.number,
      barcodeFormat: c.barcodeFormat,
      color: c.color,
      notes: c.notes,
      website: c.website,
      expiresOn: c.expiresOn,
      fields: c.fields,
      logoShape: c.logoShape,
      logoColors: c.logoColors,
      textColor: c.textColor,
      favorite: c.favorite,
      archived: c.archived,
      sharedWithHousehold: c.sharedWithHousehold,
      logo,
    };
  });
  const date = new Date().toISOString().slice(0, 10);
  const file = new File(Paths.cache, `stampcard-backup-${date}.json`);
  if (file.exists) file.delete();
  file.create();
  file.write(JSON.stringify({ app: "stampcard", version: 1, exportedAt: new Date().toISOString(), cards }));
  await Sharing.shareAsync(file.uri, { mimeType: "application/json", dialogTitle: "Save your Stamp Card backup", UTI: "public.json" });
}

/** Restore a backup. Cards already on the phone (same id) are left alone; returns how many were added. */
export async function importBackup(): Promise<number | null> {
  const pick = await DocumentPicker.getDocumentAsync({ type: ["application/json", "*/*"], copyToCacheDirectory: true });
  if (pick.canceled || !pick.assets[0]) return null;
  const text = await new File(pick.assets[0].uri).text();
  const parsed = backupFile.safeParse(JSON.parse(text));
  if (!parsed.success) throw new Error("That file isn't a Stamp Card backup.");
  let added = 0;
  for (const { logo, ...card } of parsed.data.cards) {
    if (getCard(card.id)) continue;
    createCard(card);
    if (logo) {
      const tmp = new File(logoDir(), `import-${card.id}.png`);
      tmp.create({ overwrite: true });
      tmp.write(logo, { encoding: "base64" });
      setLogo(card.id, { uri: tmp.uri });
      tmp.delete();
    }
    added++;
  }
  return added;
}
