"use client";
import { LEVEL_HEX, LEVEL_NAMES, onLevel, toLevel } from "@/lib/risk";
import { cn } from "@/lib/utils";

/** Pill showing a 1-5 level with its name: never colour alone. */
export function RiskChip({ level, score, size = "md", className, showName = true }: {
  level: number | null | undefined; score?: number | null; size?: "sm" | "md" | "lg"; className?: string; showName?: boolean;
}) {
  if (!level) return <span className={cn("text-muted-foreground", className)}>–</span>;
  const s = { sm: "h-5 px-1.5 text-[11px] gap-1", md: "h-6 px-2 text-xs gap-1.5", lg: "h-8 px-3 text-sm gap-2" }[size];
  return (
    <span className={cn("inline-flex items-center rounded-full font-semibold tabular", s, className)} style={{ background: LEVEL_HEX[level], color: onLevel(level) }} title={`${LEVEL_NAMES[level]}${score != null ? ` (${score.toFixed(1)})` : ""}`}>
      <span>{score != null ? score.toFixed(1) : level}</span>
      {showName && <span className="font-medium opacity-90">{LEVEL_NAMES[level]}</span>}
    </span>
  );
}

/** Small square cell used in heat tables. */
export function ScoreCell({ score, className }: { score: number | null | undefined; className?: string }) {
  const l = toLevel(score);
  if (!l || score == null) return <div className={cn("grid h-9 min-w-[3.25rem] place-items-center rounded-md bg-muted text-xs text-muted-foreground", className)}>–</div>;
  return (
    <div className={cn("grid h-9 min-w-[3.25rem] place-items-center rounded-md text-sm font-semibold tabular", className)} style={{ background: LEVEL_HEX[l], color: onLevel(l) }} title={LEVEL_NAMES[l]}>
      {score.toFixed(1)}
    </div>
  );
}

/** Semicircle gauge from 1 to 5, with the low-high model range drawn as a lighter arc. */
export function ScoreDial({ score, low, high, size = 168, label }: { score: number | null; low?: number | null; high?: number | null; size?: number; label?: string }) {
  const R = 70, cx = 90, cy = 90;
  const pt = (v: number) => { const a = Math.PI * (1 - (v - 1) / 4); return [cx + R * Math.cos(a), cy - R * Math.sin(a)] as const; };
  const arc = (a: number, b: number) => { const [x1, y1] = pt(a), [x2, y2] = pt(b); return `M${x1} ${y1} A${R} ${R} 0 0 1 ${x2} ${y2}`; };
  const lv = toLevel(score);
  return (
    <div className="relative inline-block" style={{ width: size, height: size * 0.62 }} role="img" aria-label={`${label ?? "Score"} ${score?.toFixed(1) ?? "not available"} of 5`}>
      <svg viewBox="0 0 180 110" className="size-full overflow-visible">
        {[1, 2, 3, 4, 5].map((l) => <path key={l} d={arc(l - 0.5 < 1 ? 1 : l - 0.5, l + 0.5 > 5 ? 5 : l + 0.5)} stroke={LEVEL_HEX[l]} strokeWidth="11" fill="none" strokeLinecap="butt" opacity={score == null ? 0.25 : 0.9} />)}
        {score != null && low != null && high != null && high > low && (
          <path d={arc(Math.max(1, low), Math.min(5, high))} stroke="hsl(var(--foreground))" strokeWidth="3" fill="none" strokeLinecap="round" opacity=".55" transform="translate(0 -0)" strokeDasharray="1 5" />
        )}
        {score != null && (() => { const [x, y] = pt(Math.min(5, Math.max(1, score))); return <g><circle cx={x} cy={y} r="9" fill="hsl(var(--card))" stroke="hsl(var(--foreground))" strokeWidth="2.5" /></g>; })()}
      </svg>
      <div className="absolute inset-x-0 bottom-0 text-center leading-none">
        <div className="text-[34px] font-semibold tracking-tight tabular">{score == null ? "–" : score.toFixed(1)}</div>
        <div className="mt-1 text-xs font-medium text-muted-foreground">{lv ? LEVEL_NAMES[lv] : "No data"}</div>
      </div>
    </div>
  );
}

/** Five labelled segments with a marker at the site's band. */
export function BandScale({ bands, band, low, high, compact }: { bands: string[]; band: number | null; low?: number | null; high?: number | null; compact?: boolean }) {
  return (
    <div>
      <div className="flex gap-1">
        {bands.map((b, i) => {
          const l = i + 1;
          const active = band === l, inRange = low != null && high != null && l >= low && l <= high;
          return (
            <div key={b} className="min-w-0 flex-1">
              <div className={cn("h-2 rounded-full transition-all", active ? "h-3 -mt-0.5 ring-2 ring-foreground/70 ring-offset-1 ring-offset-card" : inRange ? "opacity-90" : "opacity-35")} style={{ background: LEVEL_HEX[l] }} />
              {!compact && <div className={cn("mt-1.5 truncate text-[10px] leading-tight", active ? "font-semibold text-foreground" : "text-muted-foreground")} title={b}>{b}</div>}
            </div>
          );
        })}
      </div>
    </div>
  );
}

/** Stacked horizontal bar: how many sites sit at each level. */
export function LevelBar({ dist, className }: { dist: Record<string, number>; className?: string }) {
  const total = [1, 2, 3, 4, 5].reduce((a, l) => a + (dist[String(l)] ?? 0), 0);
  if (!total) return <div className={cn("h-2.5 rounded-full bg-muted", className)} />;
  return (
    <div className={cn("flex h-2.5 w-full gap-px overflow-hidden rounded-full", className)} role="img" aria-label={[1, 2, 3, 4, 5].map((l) => `${dist[String(l)] ?? 0} ${LEVEL_NAMES[l]}`).join(", ")}>
      {[1, 2, 3, 4, 5].map((l) => (dist[String(l)] ?? 0) > 0 && <div key={l} style={{ width: `${((dist[String(l)] ?? 0) / total) * 100}%`, background: LEVEL_HEX[l] }} title={`${LEVEL_NAMES[l]}: ${dist[String(l)]}`} />)}
    </div>
  );
}

export function RiskLegend({ className }: { className?: string }) {
  return (
    <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-muted-foreground", className)}>
      {[1, 2, 3, 4, 5].map((l) => <span key={l} className="inline-flex items-center gap-1.5"><span className="size-2.5 rounded-full" style={{ background: LEVEL_HEX[l] }} />{LEVEL_NAMES[l]}</span>)}
    </div>
  );
}
