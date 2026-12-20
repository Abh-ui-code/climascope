"use client";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState } from "react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { appUrl, getTenantFromHost } from "@/lib/tenant";
import { AuthLayout } from "@/components/auth/auth-layout";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

function LoginForm() {
  const { signIn } = useAuth();
  const router = useRouter();
  const next = useSearchParams().get("next");
  const [tenant, setTenant] = useState<string | null>(null);
  const [wsName, setWsName] = useState<string | null>(null);
  const [wsMissing, setWsMissing] = useState(false);
  const [email, setEmail] = useState(""); const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const t = getTenantFromHost();
    setTenant(t);
    if (t) api.lookupTenant(t).then((r) => setWsName(r.name)).catch(() => setWsMissing(true));
  }, []);

  if (wsMissing)
    return (
      <AuthLayout title="Workspace not found" subtitle={`There is no workspace at “${tenant}”. Check the address, or sign in to find yours.`} footer={null}>
        <Button asChild size="lg" className="w-full"><a href={appUrl("/login")} data-testid="ws-missing-link">Go to sign in</a></Button>
      </AuthLayout>
    );

  return (
    <AuthLayout title={wsName ? `Sign in to ${wsName}` : "Welcome back"}
      subtitle={tenant ? "Use your account for this workspace." : "Sign in and we will take you to your workspace."}
      footer={tenant ? <>Another company? <a href={appUrl("/login")} className="font-medium text-primary hover:underline">Sign in elsewhere</a></>
        : <>New here? <Link href="/register" className="font-medium text-primary hover:underline" data-testid="to-register">Create a workspace</Link></>}>
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError(null);
        try { await signIn(email, password); if (tenant) router.replace(next && next.startsWith("/") ? next : "/"); } catch (err) { setError(err instanceof Error ? err.message : "Could not sign in"); setBusy(false); }
      }}>
        {tenant && <div className="flex items-center justify-between rounded-lg border bg-muted/40 px-3 py-2 text-sm" data-testid="workspace-badge"><span className="text-muted-foreground">Workspace</span><span className="font-medium tabular">{typeof window !== "undefined" ? window.location.host : tenant}</span></div>}
        <div><Label htmlFor="email">Work email</Label><Input id="email" type="email" autoComplete="email" required autoFocus value={email} onChange={(e) => setEmail(e.target.value)} data-testid="login-email" /></div>
        <div><Label htmlFor="password">Password</Label><Input id="password" type="password" autoComplete="current-password" required value={password} onChange={(e) => setPassword(e.target.value)} data-testid="login-password" /></div>
        {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive" data-testid="login-error">{error}</p>}
        <Button type="submit" size="lg" className="w-full" loading={busy} data-testid="login-submit">Sign in</Button>
      </form>
    </AuthLayout>
  );
}

export default function LoginPage() { return <Suspense><LoginForm /></Suspense>; }
