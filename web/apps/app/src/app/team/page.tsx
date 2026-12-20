"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, Pencil, ShieldCheck, Trash2, UserPlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { fmtDate } from "@/lib/format";
import { useAuth } from "@/lib/auth";
import type { AuthUser, Role } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input, Label, Select } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState, PageHeader } from "@/components/layout/page";

const ROLE_HELP: Record<Role, string> = { admin: "Manage the team, plus everything an analyst can do", analyst: "Create, edit and assess portfolios", viewer: "Read-only: view results and download reports" };

export default function TeamPage() {
  const { user: me, tenant, isAdmin, setTenantName } = useAuth();
  const qc = useQueryClient();
  const q = useQuery({ queryKey: ["users"], queryFn: api.users });
  const [adding, setAdding] = useState(false);
  const [f, setF] = useState({ name: "", email: "", password: "", role: "analyst" });
  const [err, setErr] = useState<string | null>(null);
  const [name, setName] = useState(tenant?.name ?? "");
  const [removing, setRemoving] = useState<AuthUser | null>(null);

  const refresh = () => qc.invalidateQueries({ queryKey: ["users"] });
  const add = useMutation({ mutationFn: () => api.addUser(f), onSuccess: () => { refresh(); setAdding(false); setF({ name: "", email: "", password: "", role: "analyst" }); toast.success("Teammate added"); }, onError: (e: Error) => setErr(e.message) });
  const patch = useMutation({ mutationFn: ({ id, body }: { id: string; body: Record<string, unknown> }) => api.patchUser(id, body), onSuccess: () => { refresh(); toast.success("Saved"); }, onError: (e: Error) => toast.error(e.message) });
  const del = useMutation({ mutationFn: (id: string) => api.deleteUser(id), onSuccess: () => { refresh(); setRemoving(null); toast.success("Teammate removed"); }, onError: (e: Error) => toast.error(e.message) });
  const rename = useMutation({ mutationFn: () => api.renameTenant(name), onSuccess: (t) => { setTenantName(t.name); toast.success("Workspace renamed"); }, onError: (e: Error) => toast.error(e.message) });

  return (
    <div className="mx-auto max-w-[900px]">
      <PageHeader eyebrow="Workspace" title="Team" description="Everyone here sees the same portfolios. Other companies can never see them."
        actions={isAdmin ? <Button onClick={() => { setErr(null); setAdding(true); }} data-testid="add-user"><UserPlus />Add teammate</Button> : undefined} />
      {isAdmin && (
        <Card className="mb-5"><CardHeader><CardTitle>Workspace name</CardTitle><CardDescription>Shown in the sidebar and on reports.</CardDescription></CardHeader>
          <CardContent className="flex gap-2"><Input aria-label="Workspace name" value={name} onChange={(e) => setName(e.target.value)} className="max-w-sm" /><Button variant="outline" disabled={!name.trim() || name === tenant?.name} loading={rename.isPending} onClick={() => rename.mutate()}><Check />Save</Button></CardContent></Card>
      )}
      <Card>
        <CardHeader><CardTitle>Members</CardTitle><CardDescription>{tenant?.name}</CardDescription></CardHeader>
        <CardContent className="pt-0">
          {q.isLoading ? <Skeleton className="h-32" /> : q.error ? <ErrorState error={q.error} retry={() => q.refetch()} /> : (
            <ul className="divide-y" data-testid="user-list">
              {q.data!.map((u) => (
                <li key={u.id} className="flex flex-wrap items-center gap-3 py-3" data-testid="user-row">
                  <span className="grid size-9 place-items-center rounded-full bg-primary-soft text-sm font-semibold text-primary">{u.name.slice(0, 1).toUpperCase()}</span>
                  <div className="min-w-0 flex-1"><div className="flex items-center gap-2 truncate text-sm font-medium">{u.name}{u.id === me?.id && <Badge variant="secondary">You</Badge>}{!u.is_active && <Badge variant="warning">Deactivated</Badge>}</div>
                    <div className="truncate text-xs text-muted-foreground">{u.email} · joined {fmtDate(u.created_at)}</div></div>
                  {isAdmin ? (
                    <div className="flex items-center gap-1.5">
                      <Select aria-label={`Role of ${u.name}`} className="h-9 w-[120px] text-[13px]" value={u.role} onChange={(e) => patch.mutate({ id: u.id, body: { role: e.target.value } })}>
                        {(["admin", "analyst", "viewer"] as Role[]).map((r) => <option key={r} value={r}>{r}</option>)}</Select>
                      <Button variant="outline" size="sm" onClick={() => patch.mutate({ id: u.id, body: { is_active: !u.is_active } })}>{u.is_active ? "Deactivate" : "Reactivate"}</Button>
                      <Button variant="ghost" size="icon" className="text-destructive hover:bg-destructive/10 hover:text-destructive" disabled={u.id === me?.id} aria-label={`Remove ${u.name}`} onClick={() => setRemoving(u)}><Trash2 /></Button>
                    </div>
                  ) : <Badge variant="secondary" className="capitalize">{u.role}</Badge>}
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
      <p className="mt-4 flex items-start gap-2 text-xs text-muted-foreground"><ShieldCheck className="mt-0.5 size-4 shrink-0 text-primary" />{(["admin", "analyst", "viewer"] as Role[]).map((r) => <span key={r} className="mr-3"><b className="capitalize text-foreground">{r}</b>: {ROLE_HELP[r]}.</span>)}</p>

      <Dialog open={adding} onOpenChange={setAdding}>
        <DialogContent>
          <div><DialogTitle>Add a teammate</DialogTitle><DialogDescription>Share the password with them securely; they can sign in straight away.</DialogDescription></div>
          <form className="space-y-3" onSubmit={(e) => { e.preventDefault(); setErr(null); add.mutate(); }}>
            <div><Label htmlFor="u-name">Name</Label><Input id="u-name" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} data-testid="user-name" /></div>
            <div><Label htmlFor="u-email">Email</Label><Input id="u-email" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} data-testid="user-email" /></div>
            <div className="grid gap-3 sm:grid-cols-2">
              <div><Label htmlFor="u-pw">Temporary password</Label><Input id="u-pw" type="text" required minLength={8} value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} data-testid="user-password" /></div>
              <div><Label htmlFor="u-role">Role</Label><Select id="u-role" value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })} data-testid="user-role"><option value="analyst">Analyst</option><option value="viewer">Viewer</option><option value="admin">Admin</option></Select></div>
            </div>
            {err && <p role="alert" className="text-sm text-destructive" data-testid="user-error">{err}</p>}
            <div className="flex justify-end gap-2 pt-1"><Button type="button" variant="ghost" onClick={() => setAdding(false)}>Cancel</Button><Button type="submit" loading={add.isPending} data-testid="user-save"><Pencil className="hidden" />Add teammate</Button></div>
          </form>
        </DialogContent>
      </Dialog>
      <Dialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent><div><DialogTitle>Remove {removing?.name}?</DialogTitle><DialogDescription>They lose access immediately. Portfolios they created stay in the workspace.</DialogDescription></div>
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setRemoving(null)}>Cancel</Button><Button variant="destructive" loading={del.isPending} onClick={() => removing && del.mutate(removing.id)}>Remove</Button></div></DialogContent>
      </Dialog>
    </div>
  );
}
