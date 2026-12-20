export const fmtScore = (x: number | null | undefined, nd = 1) => (x == null ? "–" : x.toFixed(nd));
export const fmtPct = (x: number | null | undefined, nd = 0) => (x == null ? "–" : `${(x * 100).toFixed(nd)}%`);
export const fmtInt = (x: number | null | undefined) => (x == null ? "–" : x.toLocaleString("en-US"));

export function fmtMoney(x: number | null | undefined): string {
  if (!x) return "–";
  for (const [d, u] of [[1e9, "bn"], [1e6, "m"], [1e3, "k"]] as const) if (x >= d) return `${(x / d).toLocaleString("en-US", { maximumFractionDigits: 1 })}${u}`;
  return x.toLocaleString("en-US", { maximumFractionDigits: 0 });
}

export function fmtDelta(x: number | null | undefined): string {
  if (x == null) return "–";
  if (Math.abs(x) < 0.05) return "±0.0";
  return `${x > 0 ? "+" : "−"}${Math.abs(x).toFixed(1)}`;
}

export function fmtMetric(hazard: string, v: number | null | undefined): string {
  if (v == null) return "–";
  if (hazard === "flood") return `${v.toFixed(2)} m`;
  if (hazard === "heat") return `${Math.round(v)} days`;
  if (hazard === "cyclone") return `${v.toFixed(0)} m/s`;
  if (hazard === "drought") return `${(v * 100).toFixed(0)}%`;
  return String(v);
}

export function fmtDate(iso: string | null | undefined): string {
  if (!iso) return "–";
  return new Date(iso).toLocaleString("en-GB", { day: "numeric", month: "short", year: "numeric", hour: "2-digit", minute: "2-digit" });
}
