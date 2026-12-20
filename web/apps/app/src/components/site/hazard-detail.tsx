"use client";
import { Droplets, Thermometer, Waves, Wind } from "lucide-react";
import { CartesianGrid, ComposedChart, Line, ResponsiveContainer, Tooltip, XAxis, YAxis, Area, Legend } from "recharts";
import { fmtDelta, fmtMetric } from "@/lib/format";
import { HAZARD_LABEL, LEVEL_NAMES } from "@/lib/risk";
import { cn } from "@/lib/utils";
import { useMeta } from "@/hooks/use-api";
import type { AssessResult } from "@/lib/types";
import { BandScale, RiskChip } from "@/components/charts/risk";
import { Card } from "@/components/ui/card";
import { Tip } from "@/components/ui/tooltip";

const ICON: Record<string, React.ElementType> = { flood: Waves, heat: Thermometer, cyclone: Wind, drought: Droplets };
const X = [{ k: "baseline", l: "Baseline" }, { k: "2030", l: "2030" }, { k: "2050", l: "2050" }];

export function HazardDetail({ hazard, result, keyId, compact }: { hazard: string; result: AssessResult; keyId: string; compact?: boolean }) {
  const meta = useMeta();
  const m = meta.data?.hazards[hazard];
  const blk = result.keys[keyId]?.hazards[hazard];
  const Icon = ICON[hazard] ?? Waves;
  const series = (scen: string) => X.map((x) => {
    const b = result.keys[x.k === "baseline" ? "baseline" : `${scen}_${x.k}`]?.hazards[hazard];
    return { b, x: x.l };
  });
  const data = X.map((x, i) => {
    const a = series("ssp245")[i].b, c = series("ssp585")[i].b;
    return { x: x.l, ssp245: a?.score.mid ?? null, ssp585: c?.score.mid ?? null, r245: a ? [a.score.low, a.score.high] : null, r585: c ? [c.score.low, c.score.high] : null };
  });
  if (!blk || !m) {
    return (
      <Card className="p-5" data-testid={`hazard-${hazard}`}><div className="flex items-center gap-3"><span className="grid size-10 place-items-center rounded-xl bg-muted text-muted-foreground"><Icon className="size-5" /></span>
        <div><div className="font-semibold">{HAZARD_LABEL[hazard]}</div><div className="text-sm text-muted-foreground">No data for this location (layer not available).</div></div></div></Card>
    );
  }
  const isNone = blk.metric.mid != null && blk.metric.mid === 0 && (hazard === "cyclone" || hazard === "flood");
  const extra = blk.extra;
  return (
    <Card className="p-5" data-testid={`hazard-${hazard}`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-center gap-3"><span className="grid size-11 place-items-center rounded-xl bg-primary-soft text-primary"><Icon className="size-5" /></span>
          <div><div className="font-semibold">{m.label}</div><div className="text-xs capitalize text-muted-foreground">{m.kind} · {m.metric}</div></div></div>
        <div className="flex items-center gap-2"><span className={cn("text-xs font-medium tabular", (blk.delta ?? 0) > 0.05 ? "text-risk-5" : (blk.delta ?? 0) < -0.05 ? "text-risk-1" : "text-muted-foreground")}>{fmtDelta(blk.delta)} vs baseline</span><RiskChip level={blk.level} score={blk.score.mid} size="lg" /></div>
      </div>

      <div className={cn("mt-5 grid gap-6", !compact && "lg:grid-cols-[1fr_1.05fr]")}>
        <div>
          <div className="mb-3 flex items-baseline gap-2"><span className="text-3xl font-semibold tracking-tight tabular" data-testid={`metric-${hazard}`}>{fmtMetric(hazard, blk.metric.mid)}</span>
            {blk.metric.low != null && blk.metric.high != null && blk.metric.high !== blk.metric.low && <Tip content="Spread across the climate models in this layer."><span className="cursor-help text-xs text-muted-foreground tabular underline decoration-dotted">range {fmtMetric(hazard, blk.metric.low)} – {fmtMetric(hazard, blk.metric.high)}</span></Tip>}</div>
          <BandScale bands={m.bands} band={blk.band.mid} low={blk.band.low} high={blk.band.high} />
          <dl className="mt-4 grid grid-cols-3 gap-3 border-t pt-4 text-xs">
            <div><dt className="text-muted-foreground">Hazard band</dt><dd className="mt-0.5 text-sm font-semibold tabular">{blk.band.mid ?? "–"} <span className="font-normal text-muted-foreground">/ 5</span></dd></div>
            <div><dt className="text-muted-foreground">Vulnerability</dt><dd className="mt-0.5 text-sm font-semibold tabular">× {blk.vulnerability.toFixed(1)}</dd></div>
            <div><dt className="text-muted-foreground">Score</dt><dd className="mt-0.5 text-sm font-semibold tabular">{blk.score.mid?.toFixed(2)} <span className="font-normal text-muted-foreground">({LEVEL_NAMES[blk.level ?? 1]})</span></dd></div>
          </dl>
          <div className="mt-3 space-y-1 text-xs text-muted-foreground">
            {hazard === "flood" && <p>River {fmtMetric("flood", extra.river_m as number)} · coastal {fmtMetric("flood", extra.coastal_m as number)}. {isNone && "No modelled flooding within ~2 km; defences are not modelled."}</p>}
            {hazard === "heat" && <p>Hottest day about {extra.tmax_c != null ? `${Number(extra.tmax_c).toFixed(0)} °C` : "–"} · {extra.days40 != null ? `${Number(extra.days40).toFixed(0)} days above 40 °C` : ""}</p>}
            {hazard === "cyclone" && <p>{isNone ? "Outside the tropical-cyclone belt: no 1-in-100-year cyclone wind." : "Sustained 10-minute wind at 10 m, 1-in-100-year return level."}{result.facts.observed_storms ? ` ${result.facts.observed_storms.storms} observed storms passed within ${result.facts.observed_storms.radius_km} km since ${result.facts.observed_storms.years[0]}${result.facts.observed_storms.max_wind_ms ? ` (strongest ${result.facts.observed_storms.max_wind_ms} m/s)` : ""}.` : ""}</p>}
            {hazard === "drought" && <p>Water stress = withdrawals ÷ available supply{extra.label ? `: “${extra.label}”` : ""}. Aqueduct drought-risk score {extra.drought_score != null ? Number(extra.drought_score).toFixed(1) : "–"} / 5.</p>}
          </div>
        </div>
        <div>
          <div className="mb-1 text-xs font-medium text-muted-foreground">Score over time · shaded = model range</div>
          <div className="h-[190px]" role="img" aria-label={`${m.label} score over time`}>
            <ResponsiveContainer width="100%" height="100%"><ComposedChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: -18 }}>
              <CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))" />
              <XAxis dataKey="x" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
              <YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
              <Tooltip contentStyle={{ borderRadius: 12, border: "1px solid hsl(var(--border))", background: "hsl(var(--popover))", color: "hsl(var(--popover-foreground))", fontSize: 12 }} formatter={(v: unknown, n: string) => (Array.isArray(v) ? [`${(v[0] as number)?.toFixed(1)} – ${(v[1] as number)?.toFixed(1)}`, n] : [(v as number)?.toFixed(2), n])} />
              <Legend iconType="circle" wrapperStyle={{ fontSize: 11 }} payload={[{ value: "SSP2-4.5", type: "circle", color: "#0e7c86", id: "a" }, { value: "SSP5-8.5", type: "circle", color: "#c4343e", id: "b" }]} />
              <Area dataKey="r245" name="SSP2-4.5 range" legendType="none" stroke="none" fill="#0e7c86" fillOpacity={0.15} isAnimationActive={false} />
              <Area dataKey="r585" name="SSP5-8.5 range" legendType="none" stroke="none" fill="#c4343e" fillOpacity={0.15} isAnimationActive={false} />
              <Line dataKey="ssp245" name="SSP2-4.5" stroke="#0e7c86" strokeWidth={2.5} isAnimationActive={false} dot={{ r: 3.5, fill: "hsl(var(--card))", strokeWidth: 2 }} />
              <Line dataKey="ssp585" name="SSP5-8.5" stroke="#c4343e" strokeWidth={2.5} isAnimationActive={false} dot={{ r: 3.5, fill: "hsl(var(--card))", strokeWidth: 2 }} />
            </ComposedChart></ResponsiveContainer>
          </div>
          <table className="mt-2 w-full text-xs tabular" aria-label={`${m.label} by scenario`}>
            <thead><tr className="text-left text-[10px] uppercase tracking-wider text-muted-foreground"><th className="py-1 font-semibold">Scenario</th><th className="font-semibold">Baseline</th><th className="font-semibold">2030</th><th className="font-semibold">2050</th></tr></thead>
            <tbody>{["ssp245", "ssp585"].map((sc) => (
              <tr key={sc} className="border-t"><td className="py-1.5 font-medium">{sc === "ssp245" ? "SSP2-4.5" : "SSP5-8.5"}</td>
                {["baseline", `${sc}_2030`, `${sc}_2050`].map((k) => { const b = result.keys[k]?.hazards[hazard]; return <td key={k}>{b ? <span className="inline-flex items-center gap-1.5">{fmtMetric(hazard, b.metric.mid)}<span className="text-muted-foreground">·</span><span className="font-semibold">{b.score.mid?.toFixed(1)}</span></span> : "–"}</td>; })}</tr>
            ))}</tbody>
          </table>
        </div>
      </div>
    </Card>
  );
}
