export type Band3 = { low: number | null; mid: number | null; high: number | null };

export type HazardBlock = {
  metric: Band3;
  band: Band3;
  score: Band3;
  level: number | null;
  vulnerability: number;
  delta: number | null;
  extra: Record<string, number | string | null>;
};

export type KeyResult = {
  hazards: Record<string, HazardBlock>;
  overall: { score: Band3; level: number | null; delta: number | null };
};

export type Facts = {
  country?: string; country_code?: string; region?: string; basin_id?: number;
  observed_storms?: { storms: number; max_wind_ms: number | null; years: [number, number]; radius_km: number };
};

export type AssessResult = {
  method_version: string;
  asset_type: string;
  facts: Facts;
  coverage: Record<string, boolean>;
  keys: Record<string, KeyResult>;
  geometry?: GeoJSON.Geometry;
  location?: { lat: number; lon: number; kind: string; area_km2: number | null };
};

export type KeyMeta = { key: string; label: string; scenario: string | null; year: number };

export type Meta = {
  app: string;
  method_version: string;
  max_sites: number;
  keys: KeyMeta[];
  scenarios: Record<string, { label: string; name: string; short: string }>;
  hazards: Record<string, { label: string; kind: string; icon: string; metric: string; unit: string; bands: string[]; note: string }>;
  asset_types: Record<string, string>;
  levels: Record<string, string>;
  layers: Record<string, { built: string[]; complete: boolean }>;
  overlay_legends: Record<string, { unit: string; title: string; stops: number[] }>;
};

export type Portfolio = {
  id: string; name: string; entity: string | null; status: "draft" | "assessing" | "complete" | "failed"; progress: number;
  error: string | null; created_at: string; assessed_at: string | null; method_version: string | null;
  sites: number; assessed: number; needs_review: number; total_value: number | null; is_sample: boolean; source_file: string | null;
  headline?: { overall: number | null; any_vulnerable_share: number | null };
  import_report?: { issues: { row: number; level: string; message: string }[]; issue_count: number; stats: Record<string, unknown> };
  countries?: string[];
  bounds?: [number, number, number, number] | null;
};

export type SiteRow = {
  id: number; row: number | null; name: string; address: string | null; lat: number | null; lon: number | null;
  asset_type: string; value: number | null; country: string | null; region: string | null; is_polygon: boolean;
  geo: { status: string; source: string; precision: string; note: string | null };
  assessed: boolean;
  levels?: Record<string, number>; scores?: Record<string, number>; baseline_levels?: Record<string, number>; delta?: number | null;
};

export type SiteDetail = SiteRow & { geometry: GeoJSON.Geometry | null; result: AssessResult | null };

export type VulnStat = { count: number; share_sites: number; share_value: number };
export type HazardSummary = {
  hazard: string; label: string; kind: string; avg_score: number | null; delta: number | null;
  distribution: Record<string, number>; vulnerable: VulnStat;
};
export type GroupRow = { name: string; sites: number; value_share: number; overall: number | null; hazards: Record<string, number | null> };
export type Summary = {
  key: string; key_label: string; sites: number; assessed: number; empty?: boolean; total_value?: number | null;
  hazards: HazardSummary[];
  overall: { avg_score: number | null; delta: number | null; distribution: Record<string, number> };
  any_vulnerable: VulnStat;
  trend: Record<string, Record<string, { score: number | null; low: number | null; high: number | null; vulnerable_share_sites: number }>>;
  by_country: GroupRow[]; by_asset_type: GroupRow[]; needs_review: number; portfolio: Portfolio;
};

export type SitesPage = { total: number; page: number; page_size: number; key: string; items: SiteRow[] };

export type Methodology = {
  method_version: string;
  formula: Record<string, string>;
  hazards: Record<string, { label: string; kind: string; metric: string; unit: string; thresholds: number[]; bands: string[]; sources: string[]; note: string }>;
  asset_types: Record<string, string>;
  vulnerability: Record<string, Record<string, number>>;
  ifrs_s2: { requirement: string; provides: string }[];
  data_sources: { name: string; used_for: string; resolution: string; licence: string; status: string; attribution: string }[];
  limitations: string[];
  levels: Record<string, string>;
  overall_weight: number;
};

export type GeocodeResult =
  | { found: true; lat: number; lon: number; label: string; precision: string; source: string; confidence: number }
  | { found: false; candidates: { label: string; lat: number; lon: number }[] };

export type Role = "admin" | "analyst" | "viewer";
export type AuthUser = { id: string; name: string; email: string; role: Role; is_active: boolean; created_at: string };
export type Tenant = { id: string; name: string; slug: string | null };
export type AuthSession = { token: string; user: AuthUser; tenant: Tenant };
