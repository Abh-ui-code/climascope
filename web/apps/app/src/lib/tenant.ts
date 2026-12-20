/**
 * Workspace (tenant) detection from the browser's host - same pattern as crediqs.
 *
 *   acme.localhost:3100      -> tenant "acme"        (a workspace)
 *   acme.climascope.com      -> tenant "acme"
 *   app.localhost:3100       -> null, app domain     (login, sign-up)
 *   localhost:3100           -> null, public root    (sends visitors to the app domain)
 *
 * Browsers resolve *.localhost to your own machine, so no hosts-file edits are needed in development.
 * Single-origin mode (Vercel previews, one-host demos) disables subdomains: set NEXT_PUBLIC_SINGLE_ORIGIN_MODE=true.
 */
const RESERVED = ["admin", "www", "api", "app"];

const SINGLE_ORIGIN_ENV = ["true", "1"].includes(process.env.NEXT_PUBLIC_SINGLE_ORIGIN_MODE ?? "");

export function isSingleOrigin(): boolean {
  if (SINGLE_ORIGIN_ENV) return true;
  return typeof window !== "undefined" && window.location.hostname.endsWith(".vercel.app");
}

/** Subdomain-based workspaces are active on this deployment. */
export const usesSubdomains = () => !isSingleOrigin();

export function getTenantFromHost(): string | null {
  if (typeof window === "undefined" || isSingleOrigin()) return null;
  const host = window.location.hostname;
  if (host === "localhost" || /^\d+\.\d+\.\d+\.\d+$/.test(host)) return null;
  const parts = host.split(".");
  if (host.endsWith(".localhost") || parts.length >= 3) return RESERVED.includes(parts[0]) ? null : parts[0];
  return null;
}

export function isAppDomain(): boolean {
  if (typeof window === "undefined") return false;
  return isSingleOrigin() || window.location.hostname.split(".")[0] === "app";
}

/** "localhost" for localhost / x.localhost, otherwise the last two labels (climascope.com). */
export function baseDomain(): string {
  const host = window.location.hostname;
  if (host === "localhost" || host.endsWith(".localhost")) return "localhost";
  const p = host.split(".");
  return p.length >= 2 ? p.slice(-2).join(".") : host;
}

function origin(sub: string | null): string {
  const { protocol, port } = window.location;
  return `${protocol}//${sub ? `${sub}.` : ""}${baseDomain()}${port ? `:${port}` : ""}`;
}

/** Absolute URL on the app domain (login and sign-up live there). */
export const appUrl = (path: string) => (isSingleOrigin() || typeof window === "undefined" ? path : `${origin("app")}${path}`);
/** Absolute URL inside a workspace. */
export const tenantUrl = (slug: string, path = "/") => (isSingleOrigin() || typeof window === "undefined" ? path : `${origin(slug)}${path}`);
