"use client";
import { Bar, BarChart, CartesianGrid, Cell, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { fmtPct } from "@/lib/format";
import { HAZARD_SHORT, LEVEL_HEX, toLevel } from "@/lib/risk";
import { useMeta } from "@/hooks/use-api";
import type { GroupRow, Summary } from "@/lib/types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { RiskLegend, ScoreCell } from "@/components/charts/risk";

const HZ = ["flood", "heat", "cyclone", "drought"];

function Matrix({ rows, label, nameOf }: { rows: GroupRow[]; label: string; nameOf?: (n: string) => string }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full min-w-[640px] text-sm" data-testid={`matrix-${label.toLowerCase().replace(" ", "-")}`}>
        <thead><tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          <th className="py-2 pr-3">{label}</th><th className="px-2 text-right">Sites</th><th className="px-2 text-right">Value</th><th className="px-1 text-center">Overall</th>{HZ.map((h) => <th key={h} className="px-1 text-center">{HAZARD_SHORT[h]}</th>)}
        </tr></thead>
        <tbody>
          {rows.map((r) => (
            <tr key={r.name} className="border-t">
              <td className="max-w-[180px] truncate py-1.5 pr-3 font-medium">{nameOf ? nameOf(r.name) : r.name}</td>
              <td className="px-2 text-right tabular text-muted-foreground">{r.sites}</td>
              <td className="px-2 text-right tabular text-muted-foreground">{fmtPct(r.value_share)}</td>
              <td className="px-1 py-1"><ScoreCell score={r.overall} /></td>
              {HZ.map((h) => <td key={h} className="px-1 py-1"><ScoreCell score={r.hazards[h]} /></td>)}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

export function RollupsTab({ s }: { s: Summary }) {
  const meta = useMeta();
  const bars = s.by_country.slice(0, 10).map((r) => ({ name: r.name, share: +(r.value_share * 100).toFixed(1), level: toLevel(r.overall) ?? 1, overall: r.overall }));
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3"><p className="max-w-2xl text-sm text-muted-foreground">Concentration of risk (IFRS S2 ¶B8–B9). Scores are value-weighted means for {s.key_label}; the bar chart shows where the value sits and how risky that country is.</p><RiskLegend /></div>
      <div className="grid gap-5 xl:grid-cols-[1.5fr_1fr]">
        <Card><CardHeader><CardTitle>By country</CardTitle><CardDescription>Sorted by overall score</CardDescription></CardHeader><CardContent><Matrix rows={s.by_country} label="Country" /></CardContent></Card>
        <Card><CardHeader><CardTitle>Share of value by country</CardTitle><CardDescription>Bar colour = overall risk level</CardDescription></CardHeader>
          <CardContent><div style={{ height: Math.max(220, bars.length * 34) }} role="img" aria-label="Share of portfolio value by country, coloured by risk">
            <ResponsiveContainer width="100%" height="100%"><BarChart data={bars} layout="vertical" margin={{ left: 4, right: 24, top: 0, bottom: 0 }}>
              <CartesianGrid strokeDasharray="3 3" horizontal={false} stroke="hsl(var(--border))" />
              <XAxis type="number" unit="%" tickLine={false} axisLine={false} tick={{ fontSize: 11, fill: "hsl(var(--muted-foreground))" }} />
              <YAxis type="category" dataKey="name" width={104} tickLine={false} axisLine={false} tick={{ fontSize: 12, fill: "hsl(var(--foreground))" }} />
              <Tooltip cursor={{ fill: "hsl(var(--muted) / .5)" }} contentStyle={{ borderRadius: 12, border: "1px solid hsl(var(--border))", background: "hsl(var(--popover))", color: "hsl(var(--popover-foreground))", fontSize: 12 }} formatter={(v: number, _n, p) => [`${v}% of value · overall ${p.payload.overall?.toFixed(1)}`, ""]} />
              <Bar dataKey="share" radius={[0, 6, 6, 0]}>{bars.map((b) => <Cell key={b.name} fill={LEVEL_HEX[b.level]} />)}</Bar>
            </BarChart></ResponsiveContainer></div></CardContent></Card>
      </div>
      <Card><CardHeader><CardTitle>By asset type</CardTitle><CardDescription>Vulnerability differs by asset type: a data centre feels heat more than an office.</CardDescription></CardHeader>
        <CardContent><Matrix rows={s.by_asset_type} label="Asset type" nameOf={(n) => meta.data?.asset_types[n] ?? n} /></CardContent></Card>
    </div>
  );
}
