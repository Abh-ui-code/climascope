import { getTenantFromHost } from "./tenant";
import type {
  AssessResult, AuthSession, AuthUser, GeocodeResult, Tenant, Meta, Methodology, Portfolio, SiteDetail, SiteRow, SitesPage, Summary,
} from "./types";

export const API_URL = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:8100/api").replace(/\/$/, "");

const TOKEN_KEY = "climascope.token";
export const tokenStore = {
  get: () => (typeof window === "undefined" ? null : window.localStorage.getItem(TOKEN_KEY)),
  set: (t: string) => window.localStorage.setItem(TOKEN_KEY, t),
  clear: () => window.localStorage.removeItem(TOKEN_KEY),
};
/** Fired when the server says the session is gone (expired token, deactivated user). */
export const SESSION_EXPIRED = "climascope:session-expired";

export class ApiError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

/** Tells the API which workspace subdomain this page is served from. */
const workspaceHeader = (): Record<string, string> => { const w = getTenantFromHost(); return w ? { "X-Workspace": w } : {}; };

async function req<T>(path: string, init?: RequestInit): Promise<T> {
  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, { ...init, headers: { Accept: "application/json", ...(tokenStore.get() ? { Authorization: `Bearer ${tokenStore.get()}` } : {}), ...workspaceHeader(), ...(init?.body && !(init.body instanceof FormData) ? { "Content-Type": "application/json" } : {}), ...init?.headers } });
  } catch {
    throw new ApiError(0, "Cannot reach the ClimaScope API. Is the backend running?");
  }
  if (res.status === 204) return undefined as T;
  const text = await res.text();
  let data: unknown = null;
  try { data = text ? JSON.parse(text) : null; } catch { /* not JSON */ }
  if (res.status === 401 && !path.startsWith("/auth/login") && !path.startsWith("/auth/register") && typeof window !== "undefined") {
    tokenStore.clear();
    window.dispatchEvent(new Event(SESSION_EXPIRED));
  }
  if (!res.ok) {
    const d = data as { detail?: unknown } | null;
    const msg = typeof d?.detail === "string" ? d.detail : Array.isArray(d?.detail) ? (d!.detail as { msg: string }[]).map((e) => e.msg).join("; ") : `Request failed (${res.status})`;
    throw new ApiError(res.status, msg);
  }
  return data as T;
}

const qs = (o: Record<string, string | number | boolean | undefined | null>) => {
  const p = new URLSearchParams();
  Object.entries(o).forEach(([k, v]) => { if (v !== undefined && v !== null && v !== "" && v !== false) p.set(k, String(v)); });
  const s = p.toString();
  return s ? `?${s}` : "";
};

export const api = {
  meta: () => req<Meta>("/meta"),
  methodology: () => req<Methodology>("/methodology"),
  assess: (body: { geometry?: GeoJSON.Geometry; lat?: number; lon?: number; asset_type: string }) =>
    req<AssessResult>("/assess", { method: "POST", body: JSON.stringify(body) }),
  geocode: (query: string) => req<GeocodeResult>("/geocode", { method: "POST", body: JSON.stringify({ query }) }),
  places: (q: string) => req<{ label: string; lat: number; lon: number }[]>(`/places${qs({ q })}`),

  portfolios: () => req<Portfolio[]>("/portfolios"),
  portfolio: (id: string) => req<Portfolio>(`/portfolios/${id}`),
  createPortfolio: (file: File, name: string, entity: string) => {
    const f = new FormData();
    f.append("file", file); f.append("name", name); f.append("entity", entity);
    return req<Portfolio>("/portfolios", { method: "POST", body: f });
  },
  createSample: () => req<Portfolio>("/portfolios/sample", { method: "POST" }),
  patchPortfolio: (id: string, body: { name?: string; entity?: string }) => req<Portfolio>(`/portfolios/${id}`, { method: "PATCH", body: JSON.stringify(body) }),
  deletePortfolio: (id: string) => req<void>(`/portfolios/${id}`, { method: "DELETE" }),
  runAssessment: (id: string) => req<Portfolio>(`/portfolios/${id}/assess`, { method: "POST" }),
  summary: (id: string, key: string) => req<Summary>(`/portfolios/${id}/summary${qs({ key })}`),
  geojson: (id: string, key: string, hazard: string) => req<GeoJSON.FeatureCollection>(`/portfolios/${id}/geojson${qs({ key, hazard })}`),
  filters: (id: string) => req<{ countries: string[]; asset_types: string[] }>(`/portfolios/${id}/filters`),
  sites: (id: string, p: Record<string, string | number | boolean | undefined>) => req<SitesPage>(`/portfolios/${id}/sites${qs(p)}`),
  site: (id: string, sid: number) => req<SiteDetail>(`/portfolios/${id}/sites/${sid}`),
  addSite: (id: string, body: Record<string, unknown>) => req<SiteRow>(`/portfolios/${id}/sites`, { method: "POST", body: JSON.stringify(body) }),
  patchSite: (id: string, sid: number, body: Record<string, unknown>) => req<SiteRow>(`/portfolios/${id}/sites/${sid}`, { method: "PATCH", body: JSON.stringify(body) }),
  deleteSite: (id: string, sid: number) => req<void>(`/portfolios/${id}/sites/${sid}`, { method: "DELETE" }),

  /** Reports need the sign-in token, so they are fetched and saved as a file instead of opened as a plain link. */
  downloadReport: async (id: string, kind: "pdf" | "xlsx") => {
    const res = await fetch(`${API_URL}/portfolios/${id}/report.${kind}`, { headers: { Authorization: `Bearer ${tokenStore.get() ?? ""}`, ...workspaceHeader() } });
    if (!res.ok) throw new ApiError(res.status, res.status === 409 ? "Run the assessment first" : `Download failed (${res.status})`);
    const name = /filename="([^"]+)"/.exec(res.headers.get("Content-Disposition") ?? "")?.[1] ?? `report.${kind}`;
    const url = URL.createObjectURL(await res.blob());
    const a = Object.assign(document.createElement("a"), { href: url, download: name });
    document.body.appendChild(a); a.click(); a.remove(); setTimeout(() => URL.revokeObjectURL(url), 5000);
  },

  register: (b: { company: string; name: string; email: string; password: string; slug?: string }) => req<AuthSession>("/auth/register", { method: "POST", body: JSON.stringify(b) }),
  login: (b: { email: string; password: string; workspace?: string | null }) => req<AuthSession>("/auth/login", { method: "POST", body: JSON.stringify(b) }),
  lookupTenant: (slug: string) => req<{ name: string; slug: string }>(`/tenants/lookup${qs({ slug })}`),
  slugAvailable: (slug: string) => req<{ available: boolean; reason: string | null }>(`/tenants/available${qs({ slug })}`),
  me: () => req<{ user: AuthUser; tenant: Tenant }>("/auth/me"),
  renameTenant: (name: string) => req<Tenant>("/tenant", { method: "PATCH", body: JSON.stringify({ name }) }),
  users: () => req<AuthUser[]>("/users"),
  addUser: (b: { name: string; email: string; password: string; role: string }) => req<AuthUser>("/users", { method: "POST", body: JSON.stringify(b) }),
  patchUser: (id: string, b: Record<string, unknown>) => req<AuthUser>(`/users/${id}`, { method: "PATCH", body: JSON.stringify(b) }),
  deleteUser: (id: string) => req<void>(`/users/${id}`, { method: "DELETE" }),

  templateUrl: (kind: "csv" | "xlsx") => `${API_URL}/template.${kind}`,
  overlayUrl: (hazard: string, key: string, bbox: number[], width: number) =>
    `${API_URL}/layers/${hazard}/overlay.png${qs({ key, bbox: bbox.join(","), width })}`,
};
