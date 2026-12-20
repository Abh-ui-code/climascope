"use client";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { HAZARD_LABEL, LEVEL_HEX, LEVEL_NAMES } from "@/lib/risk";
import type { Summary } from "@/lib/types";

/** Stacked bars: how many sites sit at each risk level, per hazard. */
export function LevelStack({ s, height = 280 }: { s: Summary; height?: number }) {
  const rows = [{ id: "overall", dist: s.overall.distribution }, ...s.hazards.map((h) => ({ id: h.hazard, dist: h.distribution }))].map((r) => ({
    name: HAZARD_LABEL[r.id]?.replace("Drought & water stress", "Drought"), ...Object.fromEntries([1, 2, 3, 4, 5].map((l) => [LEVEL_NAMES[l], r.dist[String(l)] ?? 0])),
  }));
  return (
    <div style={{ height }} role="img" aria-label="Number of sites at each risk level, by hazard">
      <ResponsiveContainer width="100%" height="100%">
        <BarChart data={rows} layout="vertical" margin={{ top: 4, right: 12, bottom: 0, left: 4 }} barCategoryGap={14}>
          <CartesianGrid strokeDasharray="3 3" stroke="hsl(var(--border))" horizontal={false} />
          <XAxis type="number" tickLine={false} axisLine={false} allowDecimals={false} tick={{ fontSize: 12, fill: "hsl(var(--muted-foreground))" }} />
          <YAxis type="category" dataKey="name" width={86} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "hsl(var(--foreground))" }} />
          <Tooltip cursor={{ fill: "hsl(var(--muted) / .5)" }} contentStyle={{ borderRadius: 12, border: "1px solid hsl(var(--border))", background: "hsl(var(--popover))", color: "hsl(var(--popover-foreground))", fontSize: 12 }} />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 12 }} />
          {[1, 2, 3, 4, 5].map((l) => <Bar key={l} dataKey={LEVEL_NAMES[l]} stackId="a" fill={LEVEL_HEX[l]} radius={l === 5 ? [0, 6, 6, 0] : l === 1 ? [6, 0, 0, 6] : 0} />)}
        </BarChart>
      </ResponsiveContainer>
    </div>
  );
}
