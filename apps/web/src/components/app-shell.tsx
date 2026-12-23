import { ArrowLeft, CircleArrowUp, LogOut, Settings, Shield, Smartphone, Wallet } from "lucide-react";
import { useState } from "react";
import { PairPhoneDialog } from "./pair-phone";
import { Link, Navigate, Outlet, useLocation, useNavigate } from "react-router";
import { Avatar, AvatarFallback } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { useLogout, useMe, useServerInfo } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { useUpdate } from "@/hooks/use-update";
import { REPO_URL, useVersionLabel } from "@/lib/version";
import { StampMark } from "./brand";

export function RequireAuth() {
  const me = useMe();
  const location = useLocation();
  if (me.isPending) return <FullPageSpinner />;
  if (!me.data) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return <Outlet />;
}

export function RequireAdmin() {
  const me = useMe();
  if (me.data?.role !== "admin") return <Navigate to="/" replace />;
  return <Outlet />;
}

/** No top bar: each page's own header carries navigation (profile menu on home, back arrow elsewhere). */
export function AppShell() {
  return (
    <div className="min-h-dvh bg-muted/50">
      <DemoBanner />
      <main className="pb-[calc(4rem+env(safe-area-inset-bottom))]">
        <Outlet />
      </main>
    </div>
  );
}

/** On a demo server: everyone shares this account, and it all resets on a timer. */
function DemoBanner() {
  const demo = useServerInfo().data?.demo;
  if (!demo) return null;
  const next = demo.nextResetAt ? new Date(demo.nextResetAt) : null;
  return (
    <div className="bg-[#F27655] px-4 py-2 text-center text-sm font-bold text-[#0F1115]">
      Demo: a shared account that resets every {demo.resetMinutes} minutes
      {next && next > new Date() ? ` (next at ${next.toLocaleTimeString([], { hour: "numeric", minute: "2-digit" })})` : ""}. Don't add real cards.
    </div>
  );
}

/** Profile avatar (with a small app-logo badge) that opens the account menu. */
export function ProfileMenu() {
  const me = useMe().data!;
  const logout = useLogout();
  const version = useVersionLabel();
  const update = useUpdate();
  const [pairOpen, setPairOpen] = useState(false);
  const initials = me.name
    .split(/\s+/)
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  return (
    <>
      <DropdownMenu>
        <DropdownMenuTrigger
          className="relative shrink-0 rounded-full outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label="Account menu"
        >
          <Avatar className="size-11">
            <AvatarFallback className="bg-foreground font-bold text-background">{initials}</AvatarFallback>
          </Avatar>
          {update && <span aria-hidden className="absolute -top-0.5 -right-0.5 size-3 rounded-full bg-[#F27655] ring-2 ring-background" />}
          {/* The stamp on the avatar's corner: charcoal stamp, white window, and a white border that traces the
              perforated edge so it stands out on any background. Same in both themes. */}
          <StampMark
            paper="#fff"
            outline="#fff"
            outlineWidth={1.6}
            className="absolute -right-2 -bottom-2.5 size-8 text-[#0F1115] drop-shadow-[0_1px_2px_rgb(0_0_0/0.3)] dark:drop-shadow-[0_1px_3px_rgb(0_0_0/0.6)]"
          />
        </DropdownMenuTrigger>
        <DropdownMenuContent align="start" className="w-56">
          <DropdownMenuLabel>
            <p className="font-bold">{me.name}</p>
            <p className="truncate text-xs font-normal text-muted-foreground">{me.email}</p>
          </DropdownMenuLabel>
          <DropdownMenuSeparator />
          <DropdownMenuItem asChild>
            <Link to="/">
              <Wallet /> Cards
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem asChild>
            <Link to="/settings">
              <Settings /> Settings
            </Link>
          </DropdownMenuItem>
          <DropdownMenuItem onSelect={() => setPairOpen(true)}>
            <Smartphone /> Get the mobile app
          </DropdownMenuItem>
          {me.role === "admin" && (
            <DropdownMenuItem asChild>
              <Link to="/admin">
                <Shield /> Admin
              </Link>
            </DropdownMenuItem>
          )}
          <DropdownMenuSeparator />
          <DropdownMenuItem onSelect={() => void logout()}>
            <LogOut /> Sign out
          </DropdownMenuItem>
          <DropdownMenuSeparator />
          {update && (
            <DropdownMenuItem asChild>
              <a href={update.url} target="_blank" rel="noreferrer">
                <CircleArrowUp /> Update available · v{update.version}
              </a>
            </DropdownMenuItem>
          )}
          <DropdownMenuItem asChild className="text-xs text-muted-foreground">
            <a href={REPO_URL} target="_blank" rel="noreferrer" title="Stamp Card on GitHub">
              {version}
            </a>
          </DropdownMenuItem>
        </DropdownMenuContent>
      </DropdownMenu>
      <PairPhoneDialog open={pairOpen} onOpenChange={setPairOpen} />
    </>
  );
}

export function FullPageSpinner() {
  return (
    <div className="grid min-h-dvh place-items-center">
      <div className="size-8 animate-spin rounded-full border-4 border-muted border-t-foreground" />
    </div>
  );
}

type PageHeaderProps = {
  title: string;
  /** Show a back arrow: `true` goes back in history (or home), or pass a handler. */
  back?: boolean | (() => void);
  /** Element before the title (e.g. the profile menu on the home screen). */
  leading?: React.ReactNode;
  /** Stay at the top while the page scrolls (forms: their Save button stays in reach). */
  sticky?: boolean;
  children?: React.ReactNode;
};

export function PageHeader({ title, back, leading, sticky, children }: PageHeaderProps) {
  const navigate = useNavigate();
  const location = useLocation();
  const goBack =
    typeof back === "function"
      ? back
      : () => (location.key !== "default" ? navigate(-1) : navigate("/", { replace: true }));
  return (
    <div
      className={cn(
        "flex items-center justify-between gap-3 pt-[max(2rem,calc(env(safe-area-inset-top)+1rem))] pb-6",
        // Solid, in the page's own colour (the shell's bg-muted/50 over the background, made opaque), full width of
        // the page's padding, so the form scrolls away behind it with no band showing.
        sticky && "sticky top-0 z-20 -mx-4 bg-[color-mix(in_oklab,var(--color-muted)_50%,var(--color-background))] px-4 pt-[max(1rem,env(safe-area-inset-top))] pb-4 sm:-mx-6 sm:px-6",
      )}
    >
      <div className="flex min-w-0 items-center gap-3">
        {back && (
          <Button
            variant="ghost"
            size="icon"
            className="size-11 shrink-0 rounded-full"
            aria-label="Back"
            onClick={goBack}
          >
            <ArrowLeft className="size-5" strokeWidth={2.5} />
          </Button>
        )}
        {leading}
        <h1 className="truncate text-3xl font-black tracking-tighter sm:text-5xl">{title}</h1>
      </div>
      {children && <div className="flex shrink-0 items-center gap-2">{children}</div>}
    </div>
  );
}

/** Standard page width for everything inside the shell — keep pages aligned. */
export function Page({ children, className }: { children: React.ReactNode; className?: string }) {
  return <div className={cn("mx-auto max-w-5xl px-4 sm:px-6", className)}>{children}</div>;
}
