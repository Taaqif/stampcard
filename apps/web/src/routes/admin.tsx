import type { Household, User } from "@stampcard/shared";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Pencil, Plus, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import { toast } from "sonner";
import { PageHeader } from "@/components/app-shell";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { useMe } from "@/hooks/use-auth";
import { api, errorMessage } from "@/lib/api";

type AdminUser = User & { cardCount: number };
const NONE = "__none";

function useAdminData() {
  const users = useQuery({ queryKey: ["admin", "users"], queryFn: async () => (await api<{ users: AdminUser[] }>("/admin/users")).users });
  const households = useQuery({
    queryKey: ["admin", "households"],
    queryFn: async () => (await api<{ households: Household[] }>("/admin/households")).households,
  });
  return { users, households };
}

function useAdminMutation<T>(fn: (v: T) => Promise<unknown>, success?: string) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => {
      if (success) toast.success(success);
      void qc.invalidateQueries({ queryKey: ["admin"] });
      void qc.invalidateQueries({ queryKey: ["me"] });
      void qc.invalidateQueries({ queryKey: ["household"] });
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
}

export function AdminPage() {
  return (
    <div className="mx-auto max-w-5xl px-4">
      <PageHeader title="Admin" />
      <Tabs defaultValue="users">
        <TabsList className="mb-6">
          <TabsTrigger value="users" className="font-bold">Users</TabsTrigger>
          <TabsTrigger value="households" className="font-bold">Households</TabsTrigger>
          <TabsTrigger value="server" className="font-bold">Server</TabsTrigger>
        </TabsList>
        <TabsContent value="users"><UsersTab /></TabsContent>
        <TabsContent value="households"><HouseholdsTab /></TabsContent>
        <TabsContent value="server"><ServerTab /></TabsContent>
      </Tabs>
    </div>
  );
}

function Panel({ children }: { children: React.ReactNode }) {
  return <div className="overflow-hidden rounded-[1.5rem] bg-background shadow-sm ring-1 ring-border">{children}</div>;
}

function UsersTab() {
  const me = useMe().data!;
  const { users, households } = useAdminData();
  const patch = useAdminMutation(({ id, ...body }: { id: string } & Record<string, unknown>) =>
    api(`/admin/users/${id}`, { method: "PATCH", body }),
  );
  const remove = useAdminMutation((id: string) => api(`/admin/users/${id}`, { method: "DELETE" }), "User deleted");

  return (
    <div className="space-y-4">
      <div className="flex justify-end">
        <CreateUserDialog />
      </div>
      <Panel>
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="pl-6">User</TableHead>
              <TableHead>Role</TableHead>
              <TableHead>Household</TableHead>
              <TableHead className="text-right">Cards</TableHead>
              <TableHead className="pr-6" />
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.data?.map((u) => (
              <TableRow key={u.id}>
                <TableCell className="pl-6">
                  <p className="font-bold">
                    {u.name} {u.id === me.id && <Badge variant="secondary">You</Badge>}
                  </p>
                  <p className="text-sm text-muted-foreground">
                    {u.email}
                    {u.oidcLinked && " · SSO"}
                  </p>
                </TableCell>
                <TableCell>
                  <Select value={u.role} onValueChange={(role) => patch.mutate({ id: u.id, role })}>
                    <SelectTrigger className="w-28"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="user">User</SelectItem>
                      <SelectItem value="admin">Admin</SelectItem>
                    </SelectContent>
                  </Select>
                </TableCell>
                <TableCell>
                  <Select
                    value={u.householdId ?? NONE}
                    onValueChange={(v) => patch.mutate({ id: u.id, householdId: v === NONE ? null : v })}
                  >
                    <SelectTrigger className="w-40"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value={NONE}>None</SelectItem>
                      {households.data?.map((h) => (
                        <SelectItem key={h.id} value={h.id}>{h.name}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </TableCell>
                <TableCell className="text-right font-mono font-bold">{u.cardCount}</TableCell>
                <TableCell className="pr-6 text-right whitespace-nowrap">
                  <ResetPasswordDialog user={u} />
                  {u.id !== me.id && (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label={`Delete ${u.name}`}
                      onClick={() => {
                        if (confirm(`Delete ${u.name} and all ${u.cardCount} of their cards? This cannot be undone.`)) remove.mutate(u.id);
                      }}
                    >
                      <Trash2 className="text-destructive" />
                    </Button>
                  )}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Panel>
    </div>
  );
}

function CreateUserDialog() {
  const [open, setOpen] = useState(false);
  const [role, setRole] = useState("user");
  const create = useAdminMutation((body: Record<string, unknown>) => api("/admin/users", { method: "POST", body }), "User created");
  function submit(e: FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const body = { ...Object.fromEntries(new FormData(e.currentTarget).entries()), role };
    create.mutate(body, { onSuccess: () => setOpen(false) });
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="font-bold"><Plus /> New user</Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>New user</DialogTitle></DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="space-y-2"><Label htmlFor="nu-name">Name</Label><Input id="nu-name" name="name" required /></div>
          <div className="space-y-2"><Label htmlFor="nu-email">Email</Label><Input id="nu-email" name="email" type="email" required /></div>
          <div className="space-y-2"><Label htmlFor="nu-pw">Temporary password</Label><Input id="nu-pw" name="password" type="password" minLength={10} required /></div>
          <div className="space-y-2">
            <Label>Role</Label>
            <Select value={role} onValueChange={setRole}>
              <SelectTrigger className="w-full"><SelectValue /></SelectTrigger>
              <SelectContent><SelectItem value="user">User</SelectItem><SelectItem value="admin">Admin</SelectItem></SelectContent>
            </Select>
          </div>
          <DialogFooter><Button type="submit" disabled={create.isPending} className="font-bold">Create</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function ResetPasswordDialog({ user }: { user: AdminUser }) {
  const [open, setOpen] = useState(false);
  const patch = useAdminMutation(
    (password: string) => api(`/admin/users/${user.id}`, { method: "PATCH", body: { password } }),
    "Password reset. The user was signed out everywhere.",
  );
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Reset password for ${user.name}`}><Pencil /></Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Reset password for {user.name}</DialogTitle></DialogHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            patch.mutate(String(new FormData(e.currentTarget).get("password")), { onSuccess: () => setOpen(false) });
          }}
          className="space-y-3"
        >
          <Input name="password" type="password" minLength={10} required placeholder="New password (10+ characters)" />
          <DialogFooter><Button type="submit" className="font-bold">Reset password</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

function HouseholdsTab() {
  const { households } = useAdminData();
  const [name, setName] = useState("");
  const create = useAdminMutation((n: string) => api("/admin/households", { method: "POST", body: { name: n } }), "Household created");
  const rename = useAdminMutation(({ id, n }: { id: string; n: string }) => api(`/admin/households/${id}`, { method: "PATCH", body: { name: n } }));
  const remove = useAdminMutation((id: string) => api(`/admin/households/${id}`, { method: "DELETE" }), "Household deleted");

  return (
    <div className="space-y-4">
      <form
        onSubmit={(e) => {
          e.preventDefault();
          create.mutate(name, { onSuccess: () => setName("") });
        }}
        className="flex gap-2"
      >
        <Input value={name} onChange={(e) => setName(e.target.value)} placeholder="New household name" required className="max-w-xs bg-background" />
        <Button type="submit" className="font-bold"><Plus /> Create</Button>
      </form>
      <p className="text-sm text-muted-foreground">Assign people to a household on the Users tab. Members see each other's shared cards.</p>
      <div className="grid gap-4 sm:grid-cols-2">
        {households.data?.map((h) => (
          <div key={h.id} className="rounded-[1.5rem] bg-background p-5 shadow-sm ring-1 ring-border">
            <div className="flex items-start justify-between gap-2">
              <p className="text-xl font-black tracking-tight">{h.name}</p>
              <div className="flex">
                <Button variant="ghost" size="icon" aria-label="Rename" onClick={() => {
                  const n = prompt("Rename household", h.name);
                  if (n?.trim()) rename.mutate({ id: h.id, n: n.trim() });
                }}><Pencil /></Button>
                <Button variant="ghost" size="icon" aria-label="Delete" onClick={() => confirm(`Delete ${h.name}? Members keep their cards.`) && remove.mutate(h.id)}>
                  <Trash2 className="text-destructive" />
                </Button>
              </div>
            </div>
            <p className="mt-2 text-sm text-muted-foreground">
              {h.members.length ? h.members.map((m) => m.name).join(", ") : "No members yet"}
            </p>
          </div>
        ))}
      </div>
    </div>
  );
}

function ServerTab() {
  const { data } = useQuery({
    queryKey: ["admin", "settings"],
    queryFn: () => api<{ stats: Record<string, number>; settings: Record<string, string | number | boolean | null> }>("/admin/settings"),
  });
  if (!data) return null;
  return (
    <div className="space-y-6">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">
        {Object.entries(data.stats).map(([k, v]) => (
          <div key={k} className="rounded-[1.5rem] bg-foreground p-5 text-background">
            <p className="text-4xl font-black tracking-tighter">{v}</p>
            <p className="text-xs font-bold tracking-widest uppercase opacity-60">{k.replace(/([A-Z])/g, " $1")}</p>
          </div>
        ))}
      </div>
      <Panel>
        <div className="border-b p-5">
          <p className="font-extrabold">Configuration</p>
          <p className="text-sm text-muted-foreground">Read-only. Change these in your <code>.env</code> file and restart the container.</p>
        </div>
        <Table>
          <TableBody>
            {Object.entries(data.settings).map(([k, v]) => (
              <TableRow key={k}>
                <TableCell className="pl-5 font-mono text-xs font-semibold">{k}</TableCell>
                <TableCell className="pr-5 font-mono text-xs break-all whitespace-normal">
                  {v === null ? <span className="text-muted-foreground">unset</span> : typeof v === "boolean" ? (
                    <Badge variant={v ? "default" : "secondary"}>{String(v)}</Badge>
                  ) : String(v)}
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </Panel>
    </div>
  );
}
