"use client";
import Link from "next/link";
import { ArrowDownRight, ArrowRight, ArrowUpRight, Building2, Droplets, Globe2, ShieldAlert, Thermometer, TrendingUp, Waves, Wind } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { api } from "@/lib/api";
import { fmtDelta, fmtInt, fmtMoney, fmtPct } from "@/lib/format";
import { HAZARD_LABEL, toLevel } from "@/lib/risk";
import type { Summary } from "@/lib/types";
import { cn } from "@/lib/utils";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/input";
import { LevelBar, RiskChip, RiskLegend, ScoreDial } from "@/components/charts/risk";
import { ScenarioChart } from "@/components/charts/scenario-chart";
import { LevelStack } from "@/components/charts/level-stack";
import { Skeleton } from "@/components/ui/skeleton";

const ICON: Record<string, React.ElementType> = { flood: Waves, heat: Thermometer, cyclone: Wind, drought: Droplets };

function Delta({ v, className }: { v: number | null | undefined; className?: string }) {
  if (v == null) return null;
  const up = v > 0.05, down = v < -0.05;
  return <span className={cn("inline-flex items-center gap-0.5 text-xs font-medium tabular", up ? "text-risk-5" : down ? "text-risk-1" : "text-muted-foreground", className)} title="Change from baseline">
    {up ? <ArrowUpRight className="size-3.5" /> : down ? <ArrowDownRight className="size-3.5" /> : null}{fmtDelta(v)}<span className="font-normal text-muted-foreground"> vs baseline</span></span>;
}

export function OverviewTab({ s, pid, keyId, goSites }: { s: Summary; pid: string; keyId: string; goSites: (hazard: string) => void }) {
  const [trendHz, setTrendHz] = useState("overall");
  const top = useQuery({ queryKey: ["sites", pid, "top", keyId], queryFn: () => api.sites(pid, { key: keyId, page_size: 6, sort: "score", order: "desc" }) });
  const ov = s.overall;
  const lvl = toLevel(ov.avg_score);
  const trend = s.trend[trendHz];
  const base = s.trend.overall?.baseline;
  return (
    <div className="space-y-6">
      <div className="grid gap-4 lg:grid-cols-[1.15fr_1fr_1fr_1fr]">
        <Card className="flex items-center gap-4 p-5" data-testid="kpi-overall">
          <ScoreDial score={ov.avg_score} low={base?.low ?? undefined} high={base?.high ?? undefined} size={150} label="Overall portfolio score" />
          <div className="min-w-0"><div className="eyebrow">Overall score</div><div className="mt-1 text-xs text-muted-foreground">Value-weighted mean of every site, {s.key_label}</div><div className="mt-2"><Delta v={ov.delta} /></div></div>
        </Card>
        <Card className="p-5" data-testid="kpi-vulnerable">
          <div className="flex items-center justify-between"><span className="eyebrow">Sites vulnerable</span><ShieldAlert className="size-4 text-muted-foreground/70" /></div>
          <div className="mt-2 text-[34px] font-semibold leading-none tracking-tight tabular">{fmtInt(s.any_vulnerable.count)}<span className="text-lg font-normal text-muted-foreground"> / {fmtInt(s.assessed)}</span></div>
          <div className="mt-2 text-xs text-muted-foreground"><b className="text-foreground">{fmtPct(s.any_vulnerable.share_sites)}</b> of sites score 4–5 on at least one hazard</div>
        </Card>
        <Card className="p-5">
          <div className="flex items-center justify-between"><span className="eyebrow">Value exposed</span><Building2 className="size-4 text-muted-foreground/70" /></div>
          <div className="mt-2 text-[34px] font-semibold leading-none tracking-tight tabular">{fmtPct(s.any_vulnerable.share_value)}</div>
          <div className="mt-2 text-xs text-muted-foreground">of {s.total_value ? fmtMoney(s.total_value) : "portfolio"} value sits in vulnerable sites</div>
        </Card>
        <Card className="p-5">
          <div className="flex items-center justify-between"><span className="eyebrow">Coverage</span><Globe2 className="size-4 text-muted-foreground/70" /></div>
          <div className="mt-2 text-[34px] font-semibold leading-none tracking-tight tabular">{s.by_country.length}<span className="text-lg font-normal text-muted-foreground"> {s.by_country.length === 1 ? "country" : "countries"}</span></div>
          <div className="mt-2 text-xs text-muted-foreground">{fmtInt(s.assessed)} sites · {s.by_asset_type.length} asset types</div>
        </Card>
      </div>

      <div>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3"><h2 className="text-lg font-semibold">By hazard · <span className="font-normal text-muted-foreground">{s.key_label}</span></h2><RiskLegend /></div>
        <div className="grid gap-4 md:grid-cols-2 xl:grid-cols-4">
          {s.hazards.map((h) => {
            const Icon = ICON[h.hazard] ?? Waves;
            return (
              <button key={h.hazard} onClick={() => goSites(h.hazard)} className="card-surface group p-5 text-left transition-all hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-pop" data-testid={`hazard-card-${h.hazard}`}>
                <div className="flex items-start justify-between"><span className="grid size-10 place-items-center rounded-xl bg-primary-soft text-primary"><Icon className="size-5" /></span><RiskChip level={toLevel(h.avg_score)} score={h.avg_score} /></div>
                <div className="mt-3 text-[15px] font-semibold">{HAZARD_LABEL[h.hazard]}</div>
                <div className="mt-0.5 flex items-center gap-2 text-xs capitalize text-muted-foreground">{h.kind}<Delta v={h.delta} /></div>
                <LevelBar dist={h.distribution} className="mt-4" />
                <div className="mt-3 flex items-center justify-between text-xs"><span className="text-muted-foreground"><b className="text-foreground tabular">{h.vulnerable.count}</b> vulnerable ({fmtPct(h.vulnerable.share_sites)})</span><ArrowRight className="size-3.5 text-muted-foreground opacity-0 transition group-hover:opacity-100" /></div>
              </button>
            );
          })}
        </div>
      </div>

      <div className="grid gap-4 xl:grid-cols-[1.35fr_1fr]">
        <Card>
          <CardHeader className="flex-row items-start justify-between gap-3">
            <div><CardTitle className="flex items-center gap-2"><TrendingUp className="size-4 text-primary" />Scenario analysis</CardTitle><CardDescription>Score by time horizon. Shaded band = climate-model range (low–high).</CardDescription></div>
            <Select className="h-9 w-[170px] text-[13px]" aria-label="Hazard for the chart" value={trendHz} onChange={(e) => setTrendHz(e.target.value)} data-testid="trend-hazard">
              <option value="overall">Overall</option>{s.hazards.map((h) => <option key={h.hazard} value={h.hazard}>{HAZARD_LABEL[h.hazard]}</option>)}
            </Select>
          </CardHeader>
          <CardContent><ScenarioChart trend={trend} /></CardContent>
        </Card>
        <Card>
          <CardHeader><CardTitle>Sites by risk level</CardTitle><CardDescription>{s.key_label}</CardDescription></CardHeader>
          <CardContent><LevelStack s={s} /></CardContent>
        </Card>
      </div>

      <Card>
        <CardHeader className="flex-row items-center justify-between"><div><CardTitle>Highest-risk sites</CardTitle><CardDescription>Ranked by overall score, {s.key_label}</CardDescription></div>
          <Link href="?tab=sites" scroll={false} className="text-sm font-medium text-primary hover:underline">All sites →</Link></CardHeader>
        <CardContent className="pt-0">
          {top.isLoading ? <div className="space-y-2">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12" />)}</div> : (
            <ul className="divide-y">
              {top.data?.items.map((x, i) => (
                <li key={x.id}>
                  <Link href={`/portfolios/${pid}/sites/${x.id}?key=${keyId}`} className="flex items-center gap-4 py-3 transition hover:bg-accent/40 sm:px-2 sm:-mx-2 sm:rounded-lg" data-testid="top-site">
                    <span className="w-5 text-center text-xs font-semibold text-muted-foreground tabular">{i + 1}</span>
                    <div className="min-w-0 flex-1"><div className="truncate text-sm font-medium">{x.name}</div><div className="truncate text-xs text-muted-foreground">{[x.country, x.asset_type.replace("_", " ")].filter(Boolean).join(" · ")}</div></div>
                    <div className="hidden items-center gap-1.5 md:flex">{["flood", "heat", "cyclone", "drought"].map((h) => x.levels?.[h] ? <RiskChip key={h} level={x.levels[h]} score={x.scores?.[h]} size="sm" showName={false} className="min-w-[34px] justify-center" /> : <span key={h} className="min-w-[34px] text-center text-muted-foreground">–</span>)}</div>
                    <RiskChip level={x.levels?.overall} score={x.scores?.overall} />
                  </Link>
                </li>
              ))}
            </ul>
          )}
          <div className="mt-2 hidden justify-end gap-6 pr-1 text-[10px] uppercase tracking-wider text-muted-foreground md:flex"><span>Flood · Heat · Cyclone · Drought</span></div>
        </CardContent>
      </Card>
    </div>
  );
}
