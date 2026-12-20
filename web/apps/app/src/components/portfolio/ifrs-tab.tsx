"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { CheckCircle2, Download, FileSpreadsheet, FileText, Info } from "lucide-react";
import { api } from "@/lib/api";
import { fmtPct } from "@/lib/format";
import { useMethodology } from "@/hooks/use-api";
import type { Portfolio, Summary } from "@/lib/types";
import { Button } from "@/components/ui/button";
import { DownloadButton } from "@/components/portfolio/download-button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Skeleton } from "@/components/ui/skeleton";

export function IfrsTab({ pf, s585 }: { pf: Portfolio; s585: Summary }) {
  const meth = useMethodology();
  const s245 = useQuery({ queryKey: ["summary", pf.id, "ssp245_2050"], queryFn: () => api.summary(pf.id, "ssp245_2050") });
  const vul = (s?: Summary, h?: string) => (h ? s?.hazards.find((x) => x.hazard === h)?.vulnerable : s?.any_vulnerable);
  const cell = (v?: { count: number; share_sites: number; share_value: number }) => v ? <><b className="tabular">{v.count}</b> <span className="text-muted-foreground">({fmtPct(v.share_sites)})</span></> : "–";
  return (
    <div className="space-y-5">
      <Card className="border-primary/30 bg-primary-soft/40">
        <CardContent className="flex flex-wrap items-center justify-between gap-4 p-5">
          <div className="flex items-start gap-3"><span className="grid size-11 place-items-center rounded-xl bg-primary text-primary-foreground"><FileText className="size-5" /></span>
            <div><div className="font-semibold">IFRS S2 physical-risk report</div><p className="max-w-xl text-[13px] text-muted-foreground">Scenario analysis, vulnerable assets, concentration, highest-risk sites, method note and data attribution, structured for your IFRS S2 climate-related disclosures.</p></div></div>
          <div className="flex gap-2">
            <DownloadButton id={pf.id} kind="pdf" size="lg" testId="download-pdf"><Download />PDF report</DownloadButton>
            <DownloadButton id={pf.id} kind="xlsx" size="lg" variant="outline" testId="download-xlsx"><FileSpreadsheet />Excel workbook</DownloadButton>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Assets vulnerable to physical risk</CardTitle><CardDescription>Cross-industry metric (IFRS S2 ¶29(b)): sites scoring 4 or 5, count and share of sites, and share of asset value.</CardDescription></CardHeader>
        <CardContent>
          <div className="overflow-x-auto"><table className="w-full min-w-[620px] text-sm" data-testid="vuln-table">
            <thead><tr className="text-left text-[11px] font-semibold uppercase tracking-wider text-muted-foreground"><th className="py-2">Hazard</th><th>Type</th><th>Sites · SSP2-4.5 2050</th><th>Sites · SSP5-8.5 2050</th><th className="text-right">Value · SSP5-8.5 2050</th></tr></thead>
            <tbody>
              {s585.hazards.map((h) => (
                <tr key={h.hazard} className="border-t"><td className="py-2.5 font-medium">{h.label}</td><td className="capitalize text-muted-foreground">{h.kind}</td><td>{s245.isLoading ? <Skeleton className="h-4 w-16" /> : cell(vul(s245.data, h.hazard))}</td><td>{cell(h.vulnerable)}</td><td className="text-right tabular">{fmtPct(h.vulnerable.share_value)}</td></tr>
              ))}
              <tr className="border-t-2 bg-muted/40 font-semibold"><td className="py-2.5">Any hazard</td><td className="text-muted-foreground">–</td><td>{s245.isLoading ? <Skeleton className="h-4 w-16" /> : cell(vul(s245.data))}</td><td>{cell(s585.any_vulnerable)}</td><td className="text-right tabular">{fmtPct(s585.any_vulnerable.share_value)}</td></tr>
            </tbody>
          </table></div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader><CardTitle>Where each IFRS S2 requirement is covered</CardTitle></CardHeader>
        <CardContent>
          {meth.isLoading ? <Skeleton className="h-40" /> : (
            <ul className="divide-y">{meth.data?.ifrs_s2.map((r) => (
              <li key={r.requirement} className="grid gap-1 py-3 md:grid-cols-[1fr_1.2fr] md:gap-6"><div className="flex gap-2 text-sm font-medium"><CheckCircle2 className="mt-0.5 size-4 shrink-0 text-risk-1" />{r.requirement}</div><div className="text-sm text-muted-foreground">{r.provides}</div></li>
            ))}</ul>
          )}
        </CardContent>
      </Card>
      <div className="flex items-start gap-2 rounded-xl border bg-card/60 p-4 text-xs text-muted-foreground"><Info className="mt-0.5 size-4 shrink-0 text-primary" /><span>These scores support, but do not replace, an entity&apos;s own assessment. Hazards are modelled at global resolution (about 1–25 km) without flood defences. Read the <Link href="/methodology" className="font-medium text-primary hover:underline">method note and limitations</Link> before disclosing.</span></div>
    </div>
  );
}
