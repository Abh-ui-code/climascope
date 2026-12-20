"use client";
import { BadgeCheck, BookOpenText, CircleHelp, Database, Scale, ScrollText, ShieldAlert, Ruler } from "lucide-react";
import { useMethodology } from "@/hooks/use-api";
import { LEVEL_HEX, LEVEL_NAMES, onLevel } from "@/lib/risk";
import { cn } from "@/lib/utils";
import { Badge } from "@/components/ui/badge";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ErrorState, PageHeader } from "@/components/layout/page";

const STATUS = { checked: ["success", "Licence checked"], to_confirm: ["warning", "To confirm before launch"], planned: ["secondary", "Planned"] } as const;

export default function MethodologyPage() {
  const q = useMethodology();
  const m = q.data;
  if (q.error) return <ErrorState error={q.error} retry={() => q.refetch()} />;
  if (!m) return <div className="mx-auto max-w-[1100px] space-y-4"><Skeleton className="h-12 w-80" /><Skeleton className="h-96 rounded-xl" /></div>;
  const vv = (v: number) => { const t = (v - 0.5) / 1.0; return `hsl(${186 - t * 160} ${40 + t * 30}% ${92 - t * 36}%)`; };
  return (
    <div className="mx-auto max-w-[1100px]">
      <PageHeader eyebrow={`Method version ${m.method_version}`} title="Methodology" description="Every threshold, factor and source behind a score. Versioned, so a result can be reproduced a year later." />
      <Tabs defaultValue="how">
        <TabsList className="max-w-full overflow-x-auto">
          <TabsTrigger value="how"><BookOpenText />How scores work</TabsTrigger><TabsTrigger value="thresholds"><Ruler />Thresholds</TabsTrigger><TabsTrigger value="vuln"><Scale />Vulnerability</TabsTrigger>
          <TabsTrigger value="ifrs"><ScrollText />IFRS S2</TabsTrigger><TabsTrigger value="data" data-testid="tab-data"><Database />Data &amp; licences</TabsTrigger><TabsTrigger value="limits"><ShieldAlert />Limitations</TabsTrigger>
        </TabsList>

        <TabsContent value="how" className="space-y-5">
          <div className="grid gap-4 md:grid-cols-3">
            {[["1", "Hazard", "How intense or frequent is the hazard at the site? Cut into bands 1–5 using fixed global thresholds."], ["2", "Vulnerability", "How badly does this kind of asset suffer from this hazard? A multiplier from 0.5 to 1.5."], ["3", "Exposure", "How much of the portfolio sits here? The share of value weights every roll-up."]].map(([n, t, d]) => (
              <Card key={n} className="p-5"><span className="grid size-9 place-items-center rounded-xl bg-primary text-sm font-semibold text-primary-foreground">{n}</span><h3 className="mt-3 font-semibold">{t}</h3><p className="mt-1 text-[13px] text-muted-foreground">{d}</p></Card>
            ))}
          </div>
          <Card><CardHeader><CardTitle>The formulae</CardTitle></CardHeader><CardContent><dl className="divide-y text-sm">
            {Object.entries(m.formula).map(([k, v]) => <div key={k} className="grid gap-1 py-3 sm:grid-cols-[130px_1fr] sm:gap-4"><dt className="font-semibold capitalize">{k}</dt><dd className="text-muted-foreground">{v}</dd></div>)}
          </dl></CardContent></Card>
          <Card className="bg-primary-soft/40"><CardHeader><CardTitle>Worked example</CardTitle><CardDescription>A data centre where the 1-in-100-year flood depth is 1.0 m</CardDescription></CardHeader>
            <CardContent className="flex flex-wrap items-center gap-3 text-sm">
              <span className="rounded-lg border bg-card px-3 py-2">1.0 m → band <b>4</b></span><span>×</span><span className="rounded-lg border bg-card px-3 py-2">data-centre flood vulnerability <b>1.3</b></span><span>→</span>
              <span className="rounded-lg border bg-card px-3 py-2">1 + (4 − 1) × 1.3 = <b>4.9</b></span><span>→</span><span className="rounded-full px-3 py-1.5 font-semibold" style={{ background: LEVEL_HEX[5], color: onLevel(5) }}>5 · Very high</span>
            </CardContent></Card>
          <div className="flex flex-wrap gap-2">{[1, 2, 3, 4, 5].map((l) => <span key={l} className="inline-flex items-center gap-2 rounded-full px-3 py-1 text-xs font-semibold" style={{ background: LEVEL_HEX[l], color: onLevel(l) }}>{l} · {LEVEL_NAMES[l]}</span>)}</div>
        </TabsContent>

        <TabsContent value="thresholds" className="space-y-4">
          {Object.entries(m.hazards).map(([id, h]) => (
            <Card key={id}><CardHeader><div className="flex flex-wrap items-center justify-between gap-2"><CardTitle>{h.label}</CardTitle><Badge variant="secondary" className="capitalize">{h.kind}</Badge></div><CardDescription>{h.metric}</CardDescription></CardHeader>
              <CardContent><div className="grid grid-cols-5 gap-1.5 text-center">{h.bands.map((b, i) => <div key={b} className="rounded-lg px-1.5 py-3" style={{ background: LEVEL_HEX[i + 1], color: onLevel(i + 1) }}><div className="text-lg font-semibold">{i + 1}</div><div className="mt-0.5 text-[11px] leading-tight opacity-90">{b}</div></div>)}</div>
                <p className="mt-3 text-[13px] text-muted-foreground">{h.note}</p><p className="mt-1 text-xs text-muted-foreground">Source: {h.sources.join(", ")}</p></CardContent></Card>
          ))}
        </TabsContent>

        <TabsContent value="vuln"><Card><CardHeader><CardTitle>Vulnerability multipliers</CardTitle><CardDescription>Expert-set assumption (0.5 resilient → 1.5 highly sensitive). Versioned with the method.</CardDescription></CardHeader>
          <CardContent><div className="overflow-x-auto"><table className="w-full min-w-[560px] text-sm" data-testid="vuln-matrix"><thead><tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"><th className="py-2">Asset type</th>{Object.keys(m.hazards).map((h) => <th key={h} className="text-center">{m.hazards[h].label.split(" ")[0]}</th>)}</tr></thead>
            <tbody>{Object.entries(m.vulnerability).map(([a, row]) => <tr key={a} className="border-t"><td className="py-2 font-medium">{m.asset_types[a]}</td>{Object.keys(m.hazards).map((h) => <td key={h} className="p-1"><div className="grid h-10 place-items-center rounded-lg text-sm font-semibold tabular text-[hsl(193_48%_11%)]" style={{ background: vv(row[h]) }}>{row[h].toFixed(1)}</div></td>)}</tr>)}</tbody></table></div></CardContent></Card></TabsContent>

        <TabsContent value="ifrs"><Card><CardHeader><CardTitle>IFRS S2 mapping</CardTitle><CardDescription>How the outputs line up with the standard&apos;s physical-risk disclosure requirements.</CardDescription></CardHeader>
          <CardContent><ul className="divide-y">{m.ifrs_s2.map((r) => <li key={r.requirement} className="grid gap-1 py-3.5 md:grid-cols-[1fr_1.2fr] md:gap-6"><div className="flex gap-2 text-sm font-medium"><BadgeCheck className="mt-0.5 size-4 shrink-0 text-primary" />{r.requirement}</div><div className="text-sm text-muted-foreground">{r.provides}</div></li>)}</ul></CardContent></Card></TabsContent>

        <TabsContent value="data"><Card><CardHeader><CardTitle>Data sources and licences</CardTitle><CardDescription>Everything in the first version uses open data that allows commercial use with attribution. Items marked “to confirm” must be re-checked before launch.</CardDescription></CardHeader>
          <CardContent><div className="overflow-x-auto"><table className="w-full min-w-[760px] text-sm" data-testid="sources-table"><thead><tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"><th className="py-2">Source</th><th>Used for</th><th>Resolution</th><th>Licence</th><th>Status</th></tr></thead>
            <tbody>{m.data_sources.map((s) => { const [v, l] = STATUS[s.status as keyof typeof STATUS] ?? STATUS.planned; return <tr key={s.name} className={cn("border-t align-top", s.status === "planned" && "opacity-75")}><td className="py-2.5 pr-3 font-medium">{s.name}</td><td className="pr-3 text-muted-foreground">{s.used_for}</td><td className="pr-3 text-muted-foreground">{s.resolution}</td><td className="pr-3">{s.licence}</td><td><Badge variant={v as "success" | "warning" | "secondary"}>{l}</Badge></td></tr>; })}</tbody></table></div>
            <p className="mt-4 text-xs text-muted-foreground">Attribution text for each source is printed automatically on the PDF and Excel reports.</p></CardContent></Card></TabsContent>

        <TabsContent value="limits"><Card><CardHeader><CardTitle>Known limitations</CardTitle><CardDescription>Read these before using a score in a disclosure.</CardDescription></CardHeader>
          <CardContent><ul className="space-y-3">{m.limitations.map((l) => <li key={l} className="flex gap-3 text-sm"><CircleHelp className="mt-0.5 size-4 shrink-0 text-amber-600" /><span>{l}</span></li>)}</ul></CardContent></Card></TabsContent>
      </Tabs>
    </div>
  );
}
