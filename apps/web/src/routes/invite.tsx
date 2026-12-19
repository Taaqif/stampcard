import { HOUSEHOLD_ROLE_LABELS, type IncomingInvite } from "@stampcard/shared";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Home, Loader2, Smartphone } from "lucide-react";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { toast } from "sonner";
import { StampMark } from "@/components/brand";
import { ROLE_HINTS } from "@/components/sharing-ui";
import { Button } from "@/components/ui/button";
import { api, errorMessage } from "@/lib/api";
import { useMe } from "@/hooks/use-auth";
import { FullPageSpinner } from "@/components/app-shell";

/** Phones: the app opens stampcard://invite/<token> (it joins with the account it's connected to). */
const onPhone = /android|iphone|ipad|ipod/i.test(navigator.userAgent);

/**
 * An invitation link (/invite/:token), opened by the person invited. Signed out, it offers to sign in (and come
 * back here) or, on a phone, to open the app; signed in, it shows what the invitation is for and joins in one tap.
 */
export function InvitePage() {
  const me = useMe();
  if (me.isPending) return <FullPageSpinner />;
  return me.data ? <SignedInInvite /> : <SignedOutInvite />;
}

function Shell({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh place-items-center bg-muted/50 p-6">
      <div className="w-full max-w-sm space-y-6 rounded-[2rem] bg-background p-8 text-center shadow-xl ring-1 ring-border">
        <StampMark className="mx-auto size-12" />
        {children}
      </div>
    </div>
  );
}

function OpenInApp({ token }: { token: string }) {
  if (!onPhone) return null;
  return (
    <Button variant="outline" className="h-12 w-full rounded-2xl font-bold" asChild>
      <a href={`stampcard://invite/${encodeURIComponent(token)}`}>
        <Smartphone /> Open in the Stamp Card app
      </a>
    </Button>
  );
}

function SignedOutInvite() {
  const { token } = useParams();
  const navigate = useNavigate();
  return (
    <Shell>
      <div className="space-y-1">
        <p className="text-3xl leading-tight font-black tracking-tighter">You're invited</p>
        <p className="text-muted-foreground">Sign in with the email address the invitation was sent to, then join in one tap.</p>
      </div>
      <div className="space-y-2">
        <Button className="h-12 w-full rounded-2xl font-bold" onClick={() => navigate("/login", { state: { from: `/invite/${token}` } })}>
          Sign in to join
        </Button>
        <OpenInApp token={token!} />
      </div>
    </Shell>
  );
}

function SignedInInvite() {
  const { token } = useParams();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [busy, setBusy] = useState(false);
  const { data, error, isPending } = useQuery({
    queryKey: ["invite-link", token],
    retry: false,
    queryFn: async () => (await api<{ invite: IncomingInvite }>(`/invites/link/${token}`)).invite,
  });

  const accept = async () => {
    setBusy(true);
    try {
      const r = await api<{ kind: "household" | "card"; cardId: string | null }>(`/invites/link/${token}/accept`, { method: "POST" });
      await Promise.all(["cards", "households", "invites"].map((k) => qc.invalidateQueries({ queryKey: [k] })));
      toast.success(r.kind === "household" ? `You joined ${data?.name}` : `${data?.name} added to your cards`);
      navigate(r.kind === "card" && r.cardId ? `/cards/${r.cardId}` : "/households", { replace: true });
    } catch (e) {
      toast.error(errorMessage(e));
      setBusy(false);
    }
  };

  return (
    <Shell>
        {isPending ? (
          <Loader2 className="mx-auto size-6 animate-spin text-muted-foreground" />
        ) : error || !data ? (
          <>
            <p className="text-2xl font-black tracking-tight">This invitation isn't valid any more.</p>
            <p className="text-muted-foreground">It may have expired, been used or been cancelled. Ask for a new one.</p>
            <Button asChild className="w-full">
              <Link to="/">Go to your cards</Link>
            </Button>
          </>
        ) : (
          <>
            {data.kind === "card" ? (
              <div className="mx-auto h-28 w-44 rounded-2xl shadow-lg" style={{ backgroundColor: data.color }} />
            ) : (
              <Home className="mx-auto size-10" />
            )}
            <div className="space-y-1">
              <p className="text-sm font-semibold text-muted-foreground">{data.invitedBy} invited you</p>
              <p className="text-3xl leading-tight font-black tracking-tighter">
                {data.kind === "household" ? `Join ${data.name}` : data.name}
              </p>
              <p className="text-muted-foreground">
                {HOUSEHOLD_ROLE_LABELS[data.role]}: {ROLE_HINTS[data.role].toLowerCase()}
              </p>
            </div>
            <div className="flex gap-2">
              <Button variant="outline" className="h-12 flex-1 rounded-2xl" asChild>
                <Link to="/">Not now</Link>
              </Button>
              <Button className="h-12 flex-1 rounded-2xl font-bold" disabled={busy} onClick={() => void accept()}>
                Join
              </Button>
            </div>
            <OpenInApp token={token!} />
          </>
        )}
    </Shell>
  );
}
