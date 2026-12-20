"use client";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { appUrl, getTenantFromHost, isAppDomain, usesSubdomains } from "@/lib/tenant";
import { Logo } from "@/components/brand/logo";
import { AppShell } from "./app-shell";

const PUBLIC = ["/login", "/register", "/auth/handoff"];

const Splash = () => <div className="grid min-h-screen place-items-center" role="status" aria-label="Loading"><div className="animate-pulse"><Logo /></div></div>;

/**
 * Routes by host, like crediqs:
 *   localhost            -> bounced to app.localhost
 *   app.localhost        -> login and sign-up only; signing in forwards you to your workspace
 *   <workspace>.localhost -> the app itself; signed-out visitors go to that workspace's login
 */
export function ShellGate({ children }: { children: React.ReactNode }) {
  const path = usePathname();
  const router = useRouter();
  const { status } = useAuth();
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);

  const subdomains = mounted && usesSubdomains();
  const tenant = mounted ? getTenantFromHost() : null;
  const platform = subdomains && !tenant;                // bare root or app.*
  const bareRoot = platform && !isAppDomain();
  const isPublic = PUBLIC.includes(path);

  useEffect(() => {
    if (!mounted) return;
    if (bareRoot) { window.location.replace(appUrl(`${path === "/" ? "/login" : path}${window.location.search}`)); return; }
    if (platform) { if (!["/login", "/register"].includes(path)) router.replace("/login"); return; }
    if (tenant && path === "/register") { window.location.replace(appUrl("/register")); return; }
    if (status === "anon" && !isPublic) router.replace(`/login${path !== "/" ? `?next=${encodeURIComponent(path + window.location.search)}` : ""}`);
    if (status === "authed" && (path === "/login" || path === "/register")) router.replace("/");
  }, [mounted, bareRoot, platform, tenant, status, isPublic, path, router]);

  if (!mounted || bareRoot) return <Splash />;
  if (platform) return ["/login", "/register"].includes(path) ? <>{children}</> : <Splash />;
  if (tenant && path === "/register") return <Splash />;
  if (path === "/auth/handoff") return <>{children}</>;
  if (status === "loading" || (status === "anon" && !isPublic) || (status === "authed" && (path === "/login" || path === "/register"))) return <Splash />;
  return isPublic ? <>{children}</> : <AppShell>{children}</AppShell>;
}
