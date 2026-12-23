import { HOUSEHOLD_ROLE_LABELS, type CardSharing, type ShareRole } from "@stampcard/shared";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { Home, Link2, Mail, Plus, UserPlus, X } from "lucide-react-native";
import { useState } from "react";
import { Alert, Pressable, Switch, View } from "react-native";
import { Button } from "@/components/buttons";
import { Input } from "@/components/form";
import { ItemRow, LinkBox, Muted, Panel, RolePicker, SharingScreen, SmallButton } from "@/components/sharing-ui";
import { SectionTitle, T } from "@/components/text";
import { errorMessage } from "@/lib/api";
import { useCard } from "@/lib/cards";
import { resync, sharingApi, untilText, useCardSharing } from "@/lib/sharing";
import { RADIUS, useTheme } from "@/lib/theme";

const DURATIONS = [
  { label: "1 hour", ms: 3600_000 },
  { label: "1 day", ms: 24 * 3600_000 },
  { label: "7 days", ms: 7 * 24 * 3600_000 },
  { label: "30 days", ms: 30 * 24 * 3600_000 },
  { label: "90 days", ms: 90 * 24 * 3600_000 - 60_000 },
] as const;

/** Who sees a card: its households, people it's shared with, and timed public links. The owner's only. */
export default function CardSharingScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const card = useCard(id);
  const t = useTheme();
  const sh = useCardSharing(id);
  const [busy, setBusy] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<ShareRole>("viewer");
  const [inviteLink, setInviteLink] = useState<{ id: string; url: string } | null>(null);
  const [duration, setDuration] = useState(1);
  const [details, setDetails] = useState(false);
  const [newLinkId, setNewLinkId] = useState<string | null>(null);
  if (!card) return null;
  const s = sh.data?.sharing;

  const run = async (path: string, method: string, body?: unknown) => {
    setBusy(true);
    try {
      const r = await sharingApi<{ sharing: CardSharing; url?: string; id?: string }>(`/cards/${card.id}${path}`, method, body);
      sh.setData({ sharing: r.sharing });
      resync();
      return r;
    } catch (e) {
      Alert.alert("Couldn't do that", errorMessage(e));
      return null;
    } finally {
      setBusy(false);
    }
  };

  return (
    <SharingScreen title={`Share ${card.name}`}>
      {!s ? (
        sh.error ? (
          <Panel>
            <Muted>{sh.error}</Muted>
            <Button title="Try again" variant="outline" onPress={() => void sh.reload()} />
          </Panel>
        ) : (
          <Muted>Loading…</Muted>
        )
      ) : (
        <>
          <View>
            <SectionTitle>Households</SectionTitle>
            <Panel>
              {s.households.length ? (
                s.households.map((h) => (
                  <ItemRow
                    key={h.id}
                    icon={Home}
                    title={h.name}
                    detail={`${h.memberCount} member${h.memberCount === 1 ? "" : "s"}`}
                    right={
                      <Switch
                        value={h.shared}
                        disabled={busy}
                        onValueChange={(on) => {
                          void Haptics.selectionAsync();
                          void run(`/households/${h.id}`, on ? "PUT" : "DELETE");
                        }}
                        accessibilityLabel={`Share with ${h.name}`}
                      />
                    }
                  />
                ))
              ) : (
                <>
                  <Muted>You're not in a household yet. Make one to share cards with the people you live with.</Muted>
                  <Button title="Households" icon={Home} variant="outline" onPress={() => router.push("/households")} />
                </>
              )}
            </Panel>
          </View>

          <View>
            <SectionTitle>People</SectionTitle>
            <Panel>
              {s.people.map((p) => (
                <ItemRow
                  key={p.id}
                  title={p.name}
                  detail={p.email}
                  right={
                    <View style={{ flexDirection: "row", gap: 6 }}>
                      <SmallButton
                        title={HOUSEHOLD_ROLE_LABELS[p.role]}
                        onPress={() =>
                          Alert.alert(p.name, "What can they do?", [
                            ...(["viewer", "contributor"] as const).map((r) => ({
                              text: `${HOUSEHOLD_ROLE_LABELS[r]}${r === p.role ? " ✓" : ""}`,
                              onPress: () => r !== p.role && void run(`/people/${p.id}`, "PATCH", { role: r }),
                            })),
                            { text: "Cancel", style: "cancel" as const },
                          ])
                        }
                      />
                      <SmallButton
                        icon={X}
                        onPress={() =>
                          Alert.alert(`Stop sharing with ${p.name}?`, `${card.name} disappears from their cards.`, [
                            { text: "Cancel", style: "cancel" },
                            { text: "Stop sharing", style: "destructive", onPress: () => void run(`/people/${p.id}`, "DELETE") },
                          ])
                        }
                      />
                    </View>
                  }
                />
              ))}
              {s.invites.map((i) => (
                <ItemRow
                  key={i.id}
                  icon={Mail}
                  title={i.email}
                  detail={`Invited · ${HOUSEHOLD_ROLE_LABELS[i.role]} · expires ${untilText(i.expiresAt)}`}
                  right={<SmallButton title="Cancel" onPress={() => void run(`/invites/${i.id}`, "DELETE")} />}
                />
              ))}
              <Input value={email} onChangeText={setEmail} placeholder="Their email address" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} />
              <RolePicker card value={role} onChange={setRole} />
              <Button
                title="Invite"
                icon={UserPlus}
                disabled={!email.trim() || busy}
                onPress={() =>
                  void run("/invites", "POST", { email: email.trim(), role }).then((r) => {
                    if (!r) return;
                    setEmail("");
                    setInviteLink(r.url && r.id ? { id: r.id, url: r.url } : null);
                    void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                  })
                }
              />
              {inviteLink && s.invites.some((i) => i.id === inviteLink.id) && (
                <LinkBox url={inviteLink.url} note="They'll see it in Households when they sign in with that address. Or send them this link (works once, for 14 days)." />
              )}
            </Panel>
          </View>

          {!s.linksEnabled && s.demo && (
            <View>
              <SectionTitle>Public links</SectionTitle>
              <Panel>
                <Muted>Turned off in the demo. On your own server, a public link lets anyone open this card (barcode and number) with no account, until it expires.</Muted>
              </Panel>
            </View>
          )}
          {s.linksEnabled && (
            <View>
              <SectionTitle>Public links</SectionTitle>
              <Panel>
                <Muted>Anyone with the link sees this card (barcode and number), no account needed, until it expires.</Muted>
                {s.links.map((l) => (
                  <View key={l.id} style={{ gap: 8, paddingTop: 12, borderTopWidth: 1, borderColor: t.border }}>
                    <ItemRow
                      icon={Link2}
                      title={`Expires ${untilText(l.expiresAt)}${l.id === newLinkId ? " · New" : ""}`}
                      detail={`${l.includeDetails ? "With details" : "Barcode only"} · opened ${l.views} time${l.views === 1 ? "" : "s"}`}
                      right={
                        <SmallButton
                          title="Revoke"
                          variant="danger"
                          onPress={() =>
                            Alert.alert("Revoke this link?", "It stops working straight away.", [
                              { text: "Cancel", style: "cancel" },
                              { text: "Revoke", style: "destructive", onPress: () => void run(`/links/${l.id}`, "DELETE") },
                            ])
                          }
                        />
                      }
                    />
                    {l.url && <LinkBox url={l.url} />}
                  </View>
                ))}
                <View style={{ gap: 12, paddingTop: 12, borderTopWidth: s.links.length ? 1 : 0, borderColor: t.border }}>
                  <T weight="bold" size={14}>
                    New link lasts
                  </T>
                  <View style={{ flexDirection: "row", flexWrap: "wrap", gap: 6 }}>
                    {DURATIONS.map((d, i) => {
                      const on = i === duration;
                      return (
                        <Pressable
                          key={d.label}
                          onPress={() => {
                            void Haptics.selectionAsync();
                            setDuration(i);
                          }}
                          accessibilityRole="radio"
                          accessibilityState={{ selected: on }}
                          style={{ height: 36, paddingHorizontal: 14, borderRadius: RADIUS.pill, justifyContent: "center", backgroundColor: on ? t.primary : "transparent", borderWidth: on ? 0 : 1, borderColor: t.border }}
                        >
                          <T weight="bold" size={14} color={on ? t.primaryText : t.text}>
                            {d.label}
                          </T>
                        </Pressable>
                      );
                    })}
                  </View>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                    <View style={{ flex: 1 }}>
                      <T weight="semibold" size={15}>
                        Include details and notes
                      </T>
                      <T size={13} color={t.muted}>
                        Secret details (like a PIN) are never shown.
                      </T>
                    </View>
                    <Switch value={details} onValueChange={setDetails} />
                  </View>
                  <Button
                    title="Create link"
                    icon={Plus}
                    disabled={busy}
                    onPress={() =>
                      void run("/links", "POST", { expiresAt: new Date(Date.now() + DURATIONS[duration]!.ms).toISOString(), includeDetails: details }).then((r) => {
                        if (!r) return;
                        setNewLinkId(r.id ?? null);
                        void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                      })
                    }
                  />
                </View>
              </Panel>
            </View>
          )}
        </>
      )}
    </SharingScreen>
  );
}
