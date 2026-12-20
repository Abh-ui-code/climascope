"use client";
import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { SESSION_EXPIRED, api, tokenStore } from "./api";
import { getTenantFromHost, tenantUrl, usesSubdomains } from "./tenant";
import type { AuthSession, AuthUser, Tenant } from "./types";

type State = { status: "loading" | "authed" | "anon"; user: AuthUser | null; tenant: Tenant | null };
type Ctx = State & {
  signIn: (email: string, password: string) => Promise<void>;
  signUp: (b: { company: string; name: string; email: string; password: string }) => Promise<void>;
  signOut: () => void;
  setTenantName: (name: string) => void;
  canWrite: boolean;
  isAdmin: boolean;
};

const AuthContext = createContext<Ctx | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const qc = useQueryClient();
  const [s, setS] = useState<State>({ status: "loading", user: null, tenant: null });

  const accept = useCallback((r: AuthSession) => {
    // Sessions live on the workspace's own subdomain. Signing in on the app domain hands the token to that subdomain.
    if (usesSubdomains() && !getTenantFromHost() && r.tenant.slug) {
      window.location.href = `${tenantUrl(r.tenant.slug, "/auth/handoff")}#token=${encodeURIComponent(r.token)}`;
      return;
    }
    qc.clear(); tokenStore.set(r.token); setS({ status: "authed", user: r.user, tenant: r.tenant });
  }, [qc]);
  const signOut = useCallback(() => { tokenStore.clear(); qc.clear(); setS({ status: "anon", user: null, tenant: null }); }, [qc]);

  useEffect(() => {
    // The app domain never holds a session: it only signs people in and sends them to their workspace.
    if (usesSubdomains() && !getTenantFromHost()) { tokenStore.clear(); setS({ status: "anon", user: null, tenant: null }); return; }
    if (!tokenStore.get()) { setS({ status: "anon", user: null, tenant: null }); return; }
    api.me().then((r) => setS({ status: "authed", ...r })).catch(() => { tokenStore.clear(); setS({ status: "anon", user: null, tenant: null }); });
  }, []);
  useEffect(() => { window.addEventListener(SESSION_EXPIRED, signOut); return () => window.removeEventListener(SESSION_EXPIRED, signOut); }, [signOut]);

  const value = useMemo<Ctx>(() => ({
    ...s,
    signIn: async (email, password) => accept(await api.login({ email, password, workspace: getTenantFromHost() })),
    signUp: async (b) => accept(await api.register(b)),
    signOut,
    setTenantName: (name) => setS((p) => (p.tenant ? { ...p, tenant: { ...p.tenant, name } } : p)),
    canWrite: s.user?.role === "admin" || s.user?.role === "analyst",
    isAdmin: s.user?.role === "admin",
  }), [s, accept, signOut]);
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const c = useContext(AuthContext);
  if (!c) throw new Error("useAuth outside AuthProvider");
  return c;
}
