"use client";
import Link from "next/link";
import { useEffect, useState } from "react";
import { CheckCircle2, XCircle } from "lucide-react";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { baseDomain, usesSubdomains } from "@/lib/tenant";
import { AuthLayout } from "@/components/auth/auth-layout";
import { Button } from "@/components/ui/button";
import { Input, Label } from "@/components/ui/input";

const slugify = (t: string) => t.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 30);

export default function RegisterPage() {
  const { signUp } = useAuth();
  const [f, setF] = useState({ company: "", name: "", email: "", password: "" });
  const [slug, setSlug] = useState(""); const [slugTouched, setSlugTouched] = useState(false);
  const [avail, setAvail] = useState<{ ok: boolean; reason: string | null } | null>(null);
  const [base, setBase] = useState("localhost");
  const [busy, setBusy] = useState(false); const [error, setError] = useState<string | null>(null);
  const subs = typeof window !== "undefined" ? usesSubdomains() : true;
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement>) => setF({ ...f, [k]: e.target.value });

  useEffect(() => setBase(baseDomain()), []);
  useEffect(() => { if (!slugTouched) setSlug(slugify(f.company)); }, [f.company, slugTouched]);
  useEffect(() => {
    if (!subs || slug.length < 3) { setAvail(null); return; }
    const t = setTimeout(() => api.slugAvailable(slug).then((r) => setAvail({ ok: r.available, reason: r.reason })).catch(() => setAvail(null)), 300);
    return () => clearTimeout(t);
  }, [slug, subs]);

  return (
    <AuthLayout title="Create your workspace" subtitle="One workspace per company, with its own address. You become its admin and can invite your team."
      footer={<>Already have an account? <Link href="/login" className="font-medium text-primary hover:underline">Sign in</Link></>}>
      <form className="space-y-4" onSubmit={async (e) => {
        e.preventDefault(); setBusy(true); setError(null);
        try { await signUp({ ...f, ...(subs && slug ? { slug } : {}) }); } catch (err) { setError(err instanceof Error ? err.message : "Could not create the workspace"); setBusy(false); }
      }}>
        <div><Label htmlFor="company">Company</Label><Input id="company" required minLength={2} autoFocus value={f.company} onChange={set("company")} data-testid="reg-company" /></div>
        {subs && (
          <div><Label htmlFor="slug">Workspace address</Label>
            <div className="flex items-stretch overflow-hidden rounded-lg border bg-card focus-within:border-ring focus-within:ring-2 focus-within:ring-ring/30">
              <input id="slug" value={slug} onChange={(e) => { setSlugTouched(true); setSlug(e.target.value.toLowerCase().replace(/[^a-z0-9-]/g, "")); }} className="min-w-0 flex-1 bg-transparent px-3 py-2.5 text-sm outline-none" data-testid="reg-slug" aria-describedby="slug-hint" required minLength={3} />
              <span className="grid place-items-center border-l bg-muted/50 px-3 text-sm text-muted-foreground">.{base}</span></div>
            <p id="slug-hint" className="mt-1.5 flex items-center gap-1.5 text-xs" data-testid="slug-status" aria-live="polite">
              {avail === null ? <span className="text-muted-foreground">Your team signs in at {slug || "your-company"}.{base}</span>
                : avail.ok ? <><CheckCircle2 className="size-3.5 text-risk-1" /><span className="text-risk-1">{slug}.{base} is available</span></>
                : <><XCircle className="size-3.5 text-destructive" /><span className="text-destructive">{avail.reason}</span></>}</p></div>
        )}
        <div><Label htmlFor="name">Your name</Label><Input id="name" required autoComplete="name" value={f.name} onChange={set("name")} data-testid="reg-name" /></div>
        <div><Label htmlFor="email">Work email</Label><Input id="email" type="email" required autoComplete="email" value={f.email} onChange={set("email")} data-testid="reg-email" /></div>
        <div><Label htmlFor="password">Password</Label><Input id="password" type="password" required minLength={8} autoComplete="new-password" value={f.password} onChange={set("password")} data-testid="reg-password" aria-describedby="pw-hint" /><p id="pw-hint" className="mt-1.5 text-xs text-muted-foreground">At least 8 characters.</p></div>
        {error && <p role="alert" className="rounded-lg border border-destructive/30 bg-destructive/5 px-3 py-2 text-sm text-destructive" data-testid="reg-error">{error}</p>}
        <Button type="submit" size="lg" className="w-full" loading={busy} disabled={subs && avail?.ok === false} data-testid="reg-submit">Create workspace</Button>
      </form>
    </AuthLayout>
  );
}
