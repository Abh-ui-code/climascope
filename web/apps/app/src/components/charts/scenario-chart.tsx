"use client";
import { Area, CartesianGrid, ComposedChart, Legend, Line, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import type { Summary } from "@/lib/types";

const C245 = "#0e7c86", C585 = "#c4343e";
const X = [{ k: "baseline", label: "Baseline" }, { k: "2030", label: "2030" }, { k: "2050", label: "2050" }];

/** Score by time horizon for both scenarios, with the climate-model range as a band. */
export function ScenarioChart({ trend, height = 280 }: { trend: Summary["trend"][string] | undefined; height?: number }) {
  if (!trend) return null;
  const row = (x: string) => {
    const g = (s: string) => (x === "baseline" ? trend.baseline : trend[`${s}_${x}`]);
    const a = g("ssp245"), b = g("ssp585");
    return {
      x: X.find((t) => t.k === x)!.label,
      ssp245: a?.score ?? null, ssp585: b?.score ?? null,
      r245: a?.low != null && a?.high != null ? [a.low, a.high] : null,
      r585: b?.low != null && b?.high != null ? [b.low, b.high] : null,
    };
  };
  const data = X.map((t) => row(t.k));
  return (
    <div style={{ height }} role="img" aria-label="Score by time horizon for SSP2-4.5 and SSP5-8.5">
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 10, right: 16, bottom: 0, left: -12 }}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" vertical={false} />
          <XAxis dataKey="x" tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
          <YAxis domain={[1, 5]} ticks={[1, 2, 3, 4, 5]} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
          <Tooltip cursor={{ stroke: "hsl(var(--border))" }} contentStyle={{ borderRadius: 12, border: "1px solid hsl(var(--border))", background: "hsl(var(--popover))", color: "hsl(var(--popover-foreground))", fontSize: 12, boxShadow: "0 8px 30px -6px rgb(15 42 46 / .22)" }}
            formatter={(v: unknown, n: string) => (Array.isArray(v) ? [`${(v[0] as number).toFixed(1)} – ${(v[1] as number).toFixed(1)}`, n] : [(v as number)?.toFixed(2), n])} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12, paddingTop: 8 }} payload={[{ value: "SSP2-4.5 (shaded = model range)", type: "circle", color: C245, id: "a" }, { value: "SSP5-8.5 (shaded = model range)", type: "circle", color: C585, id: "b" }]} />
          <Area type="monotone" dataKey="r245" name="SSP2-4.5 model range" stroke="none" fill={C245} fillOpacity={0.14} isAnimationActive={false} legendType="none" />
          <Area type="monotone" dataKey="r585" name="SSP5-8.5 model range" stroke="none" fill={C585} fillOpacity={0.14} isAnimationActive={false} legendType="none" />
          <Line type="monotone" dataKey="ssp245" name="SSP2-4.5" stroke={C245} strokeWidth={2.5} isAnimationActive={false} dot={{ r: 4, strokeWidth: 2, fill: "hsl(var(--card))" }} activeDot={{ r: 6 }} />
          <Line type="monotone" dataKey="ssp585" name="SSP5-8.5" stroke={C585} strokeWidth={2.5} isAnimationActive={false} dot={{ r: 4, strokeWidth: 2, fill: "hsl(var(--card))" }} activeDot={{ r: 6 }} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}
