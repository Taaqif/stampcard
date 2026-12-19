import { HOUSEHOLD_ROLE_LABELS, type IncomingInvite } from "@stampcard/shared";
import * as Haptics from "expo-haptics";
import { router, useLocalSearchParams } from "expo-router";
import { CreditCard, Home, Server } from "lucide-react-native";
import { useEffect, useState } from "react";
import { View } from "react-native";
import { Button } from "@/components/buttons";
import { ItemRow, Muted, Panel, ROLE_HINTS, SharingScreen } from "@/components/sharing-ui";
import { errorMessage } from "@/lib/api";
import { useSettings } from "@/lib/settings";
import { resync, sharingApi, untilText, useSharingAvailable } from "@/lib/sharing";

/** Opened from an invitation link (stampcard://invite/<token>): what it's for, and Join. */
export default function Invite() {
  const { token } = useLocalSearchParams<{ token: string }>();
  const s = useSettings();
  const available = useSharingAvailable();
  const [invite, setInvite] = useState<IncomingInvite | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!available || !token) return;
    sharingApi<{ invite: IncomingInvite }>(`/invites/link/${token}`)
      .then((r) => setInvite(r.invite))
      .catch((e) => setError(errorMessage(e)));
  }, [available, token]);

  const join = async () => {
    setBusy(true);
    try {
      const r = await sharingApi<{ kind: "household" | "card"; cardId: string | null }>(`/invites/link/${token}/accept`, "POST");
      void Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success);
      resync();
      router.replace(r.kind === "household" ? "/households" : "/");
    } catch (e) {
      setError(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <SharingScreen title="Invitation">
      {!available ? (
        <Panel>
          <ItemRow icon={Server} title={s.server ? "Your server needs an update" : "Connect to your server first"} />
          <Muted>Invitations are for accounts on a Stamp Card server. Connect with the account the invitation was sent to, then open the link again.</Muted>
          <Button title="Connect to a server" icon={Server} variant="outline" onPress={() => router.push("/connect")} />
        </Panel>
      ) : error ? (
        <Panel>
          <Muted>{error}</Muted>
          <Muted>Links work once, for 14 days, and only on the server they came from{s.server ? ` (${s.server.url.replace(/^https?:\/\//, "")})` : ""}.</Muted>
          <Button title="Go to households" variant="outline" onPress={() => router.replace("/households")} />
        </Panel>
      ) : !invite ? (
        <Muted>Opening the invitation…</Muted>
      ) : (
        <Panel highlight>
          <ItemRow
            icon={invite.kind === "household" ? Home : CreditCard}
            color={invite.kind === "card" ? invite.color : undefined}
            title={invite.name}
            detail={`${invite.invitedBy} invited you ${invite.kind === "household" ? "to this household" : "to this card"}`}
          />
          <Muted>
            {`As ${HOUSEHOLD_ROLE_LABELS[invite.role].toLowerCase()}: ${ROLE_HINTS[invite.role].toLowerCase()}. Expires ${untilText(invite.expiresAt)}.`}
          </Muted>
          <View style={{ gap: 10 }}>
            <Button title="Join" onPress={() => void join()} loading={busy} />
            <Button title="Not now" variant="ghost" onPress={() => router.replace("/")} />
          </View>
        </Panel>
      )}
    </SharingScreen>
  );
}
