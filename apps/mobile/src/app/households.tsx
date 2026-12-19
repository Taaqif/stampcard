import { HOUSEHOLD_ROLE_LABELS, type Household, type HouseholdRole, type IncomingInvite } from "@stampcard/shared";
import * as Clipboard from "expo-clipboard";
import * as Haptics from "expo-haptics";
import { router } from "expo-router";
import { ClipboardPaste, CreditCard, Home, LogOut, Mail, Pencil, Plus, Server, Trash2, UserPlus, X } from "lucide-react-native";
import { useState } from "react";
import { Alert, View } from "react-native";
import { Button } from "@/components/buttons";
import { Input } from "@/components/form";
import { ItemRow, LinkBox, Muted, Panel, RolePicker, SharingScreen, SmallButton } from "@/components/sharing-ui";
import { SectionTitle, T } from "@/components/text";
import { errorMessage } from "@/lib/api";
import { useSettings } from "@/lib/settings";
import { inviteToken, resync, sharingApi, untilText, useHouseholds, useInvites, useSharingAvailable } from "@/lib/sharing";
import { useTheme } from "@/lib/theme";

export default function Households() {
  const s = useSettings();
  const available = useSharingAvailable();
  if (!available) {
    return (
      <SharingScreen title="Households">
        <Panel>
          <ItemRow icon={Server} title={s.server ? "Your server needs an update" : "Connect to a server"} />
          <Muted>
            {s.server
              ? s.server.needsReconnect
                ? "Reconnect to your server to share cards."
                : "Sharing needs a newer Stamp Card server. Update it, then come back here."
              : "Households and sharing work through a Stamp Card server. Your cards stay on this phone until you connect."}
          </Muted>
          {!s.server || s.server.needsReconnect ? <Button title={s.server ? "Reconnect" : "Connect to a server"} icon={Server} variant="outline" onPress={() => router.push("/connect")} /> : null}
        </Panel>
      </SharingScreen>
    );
  }
  return <HouseholdsOnline />;
}

function HouseholdsOnline() {
  const t = useTheme();
  const hs = useHouseholds();
  const inv = useInvites();
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const households = hs.data?.households ?? [];
  const invites = inv.data?.invites ?? [];

  const act = async (path: string, method: string, body?: unknown) => {
    setBusy(true);
    try {
      const r = await sharingApi<{ households: Household[]; url?: string }>(`/households${path}`, method, body);
      hs.setData({ households: r.households });
      resync();
      return r;
    } catch (e) {
      Alert.alert("Couldn't do that", errorMessage(e));
      return null;
    } finally {
      setBusy(false);
    }
  };

  const answer = async (i: IncomingInvite, accept: boolean) => {
    try {
      await sharingApi(`/invites/${i.id}/${accept ? "accept" : "decline"}`, "POST");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      void inv.reload();
      if (accept) {
        void hs.reload();
        resync();
      }
    } catch (e) {
      Alert.alert("Couldn't do that", errorMessage(e));
    }
  };

  return (
    <SharingScreen title="Households">
      {invites.length > 0 && (
        <View>
          <SectionTitle>Invitations</SectionTitle>
          <View style={{ gap: 10 }}>
            {invites.map((i) => (
              <Panel key={i.id} highlight>
                <ItemRow
                  icon={i.kind === "household" ? Home : CreditCard}
                  color={i.kind === "card" ? i.color : undefined}
                  title={i.name}
                  detail={`${i.invitedBy} invited you ${i.kind === "household" ? "to this household" : "to this card"} as ${HOUSEHOLD_ROLE_LABELS[i.role].toLowerCase()}`}
                />
                <View style={{ flexDirection: "row", gap: 10 }}>
                  <Button title="Join" onPress={() => void answer(i, true)} style={{ flex: 1 }} />
                  <Button title="Not now" variant="outline" onPress={() => void answer(i, false)} style={{ flex: 1 }} />
                </View>
              </Panel>
            ))}
          </View>
        </View>
      )}

      <JoinWithLink onJoined={() => (void inv.reload(), void hs.reload(), resync())} />

      <View>
        <SectionTitle>Your households</SectionTitle>
        <View style={{ gap: 12 }}>
          {hs.loading && !hs.data ? (
            <Muted>Loading…</Muted>
          ) : hs.error && !hs.data ? (
            <Panel>
              <Muted>{hs.error}</Muted>
              <Button title="Try again" variant="outline" onPress={() => void hs.reload()} />
            </Panel>
          ) : households.length === 0 ? (
            <Muted>Not in a household yet. Make one for the people you live with, then invite them.</Muted>
          ) : (
            households.map((h) => <HouseholdPanel key={h.id} h={h} act={act} busy={busy} />)
          )}
        </View>
      </View>

      <View>
        <SectionTitle>New household</SectionTitle>
        <Panel>
          <Input value={newName} onChangeText={setNewName} placeholder="Name, like “Home”" autoCapitalize="words" returnKeyType="done" />
          <Button
            title="Create household"
            icon={Plus}
            disabled={!newName.trim() || busy}
            onPress={() => void act("", "POST", { name: newName.trim() }).then((r) => r && setNewName(""))}
          />
        </Panel>
        <T size={13} color={t.muted} style={{ marginTop: 10, paddingHorizontal: 4 }}>
          Cards you share with a household show up for everyone in it. Share a card from its screen.
        </T>
      </View>
    </SharingScreen>
  );
}

/** Paste the link someone sent: see what it's for, then join in one tap. */
function JoinWithLink({ onJoined }: { onJoined: () => void }) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const join = async (raw: string) => {
    const token = inviteToken(raw);
    if (!token) return Alert.alert("That's not an invitation link", "Paste the whole link you were sent (…/invite/…).");
    setBusy(true);
    try {
      const { invite } = await sharingApi<{ invite: IncomingInvite }>(`/invites/link/${token}`);
      setBusy(false);
      Alert.alert(
        invite.name,
        `${invite.invitedBy} invited you ${invite.kind === "household" ? "to this household" : "to this card"} as ${HOUSEHOLD_ROLE_LABELS[invite.role].toLowerCase()}.`,
        [
          { text: "Not now", style: "cancel" },
          {
            text: "Join",
            onPress: () =>
              void sharingApi(`/invites/link/${token}/accept`, "POST")
                .then(() => {
                  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                  setText("");
                  onJoined();
                })
                .catch((e) => Alert.alert("Couldn't join", errorMessage(e))),
          },
        ],
      );
    } catch (e) {
      setBusy(false);
      Alert.alert("Couldn't open the invitation", errorMessage(e));
    }
  };
  return (
    <View>
      <SectionTitle>Join with a link</SectionTitle>
      <Panel>
        <Input value={text} onChangeText={setText} placeholder="Paste an invitation link" autoCapitalize="none" autoCorrect={false} onSubmitEditing={() => void join(text)} returnKeyType="go" />
        <View style={{ flexDirection: "row", gap: 10 }}>
          <Button
            title="Paste"
            icon={ClipboardPaste}
            variant="outline"
            style={{ flex: 1 }}
            onPress={() =>
              void Clipboard.getStringAsync().then((v) => {
                setText(v);
                if (inviteToken(v)) void join(v);
              })
            }
          />
          <Button title="Join" disabled={!text.trim() || busy} loading={busy} onPress={() => void join(text)} style={{ flex: 1 }} />
        </View>
      </Panel>
    </View>
  );
}

function HouseholdPanel({ h, act, busy }: { h: Household; act: (path: string, method: string, body?: unknown) => Promise<{ url?: string } | null>; busy: boolean }) {
  const t = useTheme();
  const s = useSettings();
  const me = s.server?.user.id;
  const manager = h.role === "manager";
  const [renaming, setRenaming] = useState<string | null>(null);
  const [inviting, setInviting] = useState(false);
  const [email, setEmail] = useState("");
  const [role, setRole] = useState<HouseholdRole>("viewer");
  const [link, setLink] = useState<string | null>(null);

  const changeRole = (m: Household["members"][number]) =>
    Alert.alert(m.name, "What can they do?", [
      ...(["viewer", "contributor", "manager"] as const).map((r) => ({
        text: `${HOUSEHOLD_ROLE_LABELS[r]}${r === m.role ? " ✓" : ""}`,
        onPress: () => r !== m.role && void act(`/${h.id}/members/${m.id}`, "PATCH", { role: r }),
      })),
      { text: "Cancel", style: "cancel" as const },
    ]);

  return (
    <Panel>
      {renaming !== null ? (
        <View style={{ gap: 10 }}>
          <Input value={renaming} onChangeText={setRenaming} autoFocus autoCapitalize="words" />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <Button title="Cancel" variant="outline" style={{ flex: 1 }} onPress={() => setRenaming(null)} />
            <Button
              title="Save"
              style={{ flex: 1 }}
              disabled={!renaming.trim()}
              onPress={() => void act(`/${h.id}`, "PATCH", { name: renaming.trim() }).then((r) => r && setRenaming(null))}
            />
          </View>
        </View>
      ) : (
        <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
          <View style={{ flex: 1 }}>
            <T weight="black" size={24} tight numberOfLines={1}>
              {h.name}
            </T>
            <T size={13} color={t.muted}>
              {`You're ${HOUSEHOLD_ROLE_LABELS[h.role].toLowerCase()} · ${h.cardCount} card${h.cardCount === 1 ? "" : "s"} shared`}
            </T>
          </View>
          {manager && <SmallButton icon={Pencil} onPress={() => setRenaming(h.name)} />}
        </View>
      )}

      <View style={{ gap: 12 }}>
        {h.members.map((m) => (
          <ItemRow
            key={m.id}
            title={m.id === me ? `${m.name} (you)` : m.name}
            detail={m.email}
            right={
              <View style={{ flexDirection: "row", gap: 6 }}>
                {manager ? <SmallButton title={HOUSEHOLD_ROLE_LABELS[m.role]} onPress={() => changeRole(m)} /> : (
                  <T size={13} color={t.muted}>
                    {HOUSEHOLD_ROLE_LABELS[m.role]}
                  </T>
                )}
                {manager && m.id !== me && (
                  <SmallButton
                    icon={X}
                    onPress={() =>
                      Alert.alert(`Remove ${m.name}?`, `They lose access to ${h.name}'s shared cards.`, [
                        { text: "Cancel", style: "cancel" },
                        { text: "Remove", style: "destructive", onPress: () => void act(`/${h.id}/members/${m.id}`, "DELETE") },
                      ])
                    }
                  />
                )}
              </View>
            }
          />
        ))}
        {h.invites.map((i) => (
          <ItemRow
            key={i.id}
            icon={Mail}
            title={i.email}
            detail={`Invited · ${HOUSEHOLD_ROLE_LABELS[i.role]} · expires ${untilText(i.expiresAt)}`}
            right={<SmallButton title="Cancel" onPress={() => void act(`/${h.id}/invites/${i.id}`, "DELETE")} />}
          />
        ))}
      </View>

      {manager &&
        (inviting ? (
          <View style={{ gap: 10 }}>
            <Input value={email} onChangeText={setEmail} placeholder="Their email address" keyboardType="email-address" autoCapitalize="none" autoCorrect={false} autoFocus />
            <RolePicker value={role} onChange={setRole} />
            <Button
              title="Invite"
              icon={UserPlus}
              disabled={!email.trim() || busy}
              onPress={() =>
                void act(`/${h.id}/invites`, "POST", { email: email.trim(), role }).then((r) => {
                  if (!r) return;
                  setEmail("");
                  setLink(r.url ?? null);
                  void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
                })
              }
            />
            {link && <LinkBox url={link} note="They'll see it in Households when they sign in with that address. Or send them this link (works once, for 14 days)." />}
          </View>
        ) : (
          <Button title="Invite someone" icon={UserPlus} variant="outline" onPress={() => setInviting(true)} />
        ))}

      <Button
        title={h.members.length === 1 ? "Delete household" : "Leave household"}
        icon={h.members.length === 1 ? Trash2 : LogOut}
        variant="ghost"
        onPress={() =>
          Alert.alert(
            h.members.length === 1 ? `Delete ${h.name}?` : `Leave ${h.name}?`,
            "Cards shared with it stop showing up for you (your own cards stay yours).",
            [
              { text: "Cancel", style: "cancel" },
              { text: h.members.length === 1 ? "Delete" : "Leave", style: "destructive", onPress: () => void act(`/${h.id}/members/${me}`, "DELETE") },
            ],
          )
        }
      />
      {manager && h.members.length > 1 && (
        <Button
          title="Delete household"
          icon={Trash2}
          variant="ghost"
          onPress={() =>
            Alert.alert(`Delete ${h.name}?`, "Everyone leaves it, and cards shared with it stop showing up for the others.", [
              { text: "Cancel", style: "cancel" },
              { text: "Delete", style: "destructive", onPress: () => void act(`/${h.id}`, "DELETE") },
            ])
          }
        />
      )}
    </Panel>
  );
}
