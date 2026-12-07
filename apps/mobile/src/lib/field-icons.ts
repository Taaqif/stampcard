import { Award, CalendarClock, Coins, IdCard, KeyRound, Lock, Mail, Phone, Stamp, Wallet, type LucideIcon } from "lucide-react-native";

/** Icons for card details (preset labels and common custom ones). Mirrors apps/web/src/lib/field-icons.ts. */
const ICONS: [RegExp, LucideIcon][] = [
  [/^pin\b/i, KeyRound],
  [/^balance|credit|gift/i, Wallet],
  [/^points?\b|reward/i, Coins],
  [/^stamps?\b/i, Stamp],
  [/^tier|level|status/i, Award],
  [/^member|membership|account|customer|id\b/i, IdCard],
  [/^pass(word|code)/i, Lock],
  [/^e-?mail/i, Mail],
  [/^phone|mobile/i, Phone],
  [/^expir/i, CalendarClock],
];

export function fieldIcon(label: string): LucideIcon | undefined {
  const l = label.trim();
  return ICONS.find(([re]) => re.test(l))?.[1];
}
