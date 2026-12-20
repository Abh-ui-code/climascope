"use client";
import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { ArrowDown, ArrowUp, ChevronLeft, ChevronRight, Search, SearchX, TriangleAlert } from "lucide-react";
import { useEffect, useState } from "react";
import { api } from "@/lib/api";
import { fmtDelta, fmtMoney } from "@/lib/format";
import { HAZARD_LABEL, HAZARD_SHORT } from "@/lib/risk";
import { cn } from "@/lib/utils";
import { useMeta } from "@/hooks/use-api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { RiskChip } from "@/components/charts/risk";
import { EmptyState, ErrorState } from "@/components/layout/page";

const HZ = ["flood", "heat", "cyclone", "drought"];

export function SitesTab({ pid, keyId, hazard, setHazard }: { pid: string; keyId: string; hazard: string; setHazard: (h: string) => void }) {
  const meta = useMeta();
  const [q, setQ] = useState(""); const [dq, setDq] = useState("");
  const [country, setCountry] = useState(""); const [asset, setAsset] = useState(""); const [minLevel, setMinLevel] = useState(0);
  const [sort, setSort] = useState("score"); const [order, setOrder] = useState<"asc" | "desc">("desc"); const [page, setPage] = useState(1);
  useEffect(() => { const t = setTimeout(() => { setDq(q); setPage(1); }, 250); return () => clearTimeout(t); }, [q]);
  useEffect(() => setPage(1), [country, asset, minLevel, hazard, keyId]);
  const filters = useQuery({ queryKey: ["filters", pid], queryFn: () => api.filters(pid) });
  const res = useQuery({
    queryKey: ["sites", pid, "table", keyId, hazard, dq, country, asset, minLevel, sort, order, page],
    queryFn: () => api.sites(pid, { key: keyId, hazard, q: dq, country, asset_type: asset, min_level: minLevel, sort, order, page, page_size: 15 }),
    placeholderData: (p) => p,
  });
  const th = (key: string, label: string, cls?: string) => (
    <th className={cn("px-3 py-2.5 text-left", cls)} aria-sort={sort === key ? (order === "asc" ? "ascending" : "descending") : "none"}>
      <button className="inline-flex items-center gap-1 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground hover:text-foreground" onClick={() => { if (sort === key) setOrder(order === "asc" ? "desc" : "asc"); else { setSort(key); setOrder(key === "name" || key === "country" ? "asc" : "desc"); } }}>
        {label}{sort === key && (order === "asc" ? <ArrowUp className="size-3" /> : <ArrowDown className="size-3" />)}
      </button>
    </th>
  );
  const d = res.data;
  const pages = d ? Math.max(1, Math.ceil(d.total / d.page_size)) : 1;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="relative min-w-[220px] flex-1 sm:max-w-xs"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input aria-label="Search sites" placeholder="Search name, address, country…" className="pl-9" value={q} onChange={(e) => setQ(e.target.value)} data-testid="site-search" /></div>
        <Select aria-label="Country" className="w-[160px]" value={country} onChange={(e) => setCountry(e.target.value)}><option value="">All countries</option>{filters.data?.countries.map((c) => <option key={c}>{c}</option>)}</Select>
        <Select aria-label="Asset type" className="w-[170px]" value={asset} onChange={(e) => setAsset(e.target.value)}><option value="">All asset types</option>{filters.data?.asset_types.map((a) => <option key={a} value={a}>{meta.data?.asset_types[a] ?? a}</option>)}</Select>
        <Select aria-label="Rank by hazard" className="w-[190px]" value={hazard} onChange={(e) => setHazard(e.target.value)} data-testid="rank-hazard"><option value="overall">Rank by: Overall</option>{HZ.map((h) => <option key={h} value={h}>Rank by: {HAZARD_LABEL[h]}</option>)}</Select>
        <Select aria-label="Minimum level" className="w-[150px]" value={minLevel} onChange={(e) => setMinLevel(Number(e.target.value))}><option value={0}>Any level</option><option value={3}>Elevated +</option><option value={4}>High +</option><option value={5}>Very high</option></Select>
      </div>
      {res.error ? <ErrorState error={res.error} retry={() => res.refetch()} /> : (
        <Card className="overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full min-w-[860px] text-sm" data-testid="sites-table">
              <thead className="border-b bg-muted/40"><tr>
                {th("name", "Site", "min-w-[220px]")}{th("asset_type", "Asset")}{th("value", "Value")}{th("score", HAZARD_SHORT[hazard] ?? "Overall")}
                {HZ.map((h) => <th key={h} className="px-3 py-2.5 text-center text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">{HAZARD_SHORT[h]}</th>)}
                <th className="px-3 py-2.5 text-right text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">Δ base</th>
              </tr></thead>
              <tbody className="divide-y">
                {res.isLoading && [0, 1, 2, 3, 4].map((i) => <tr key={i}><td colSpan={9} className="p-3"><Skeleton className="h-8" /></td></tr>)}
                {d?.items.map((s) => (
                  <tr key={s.id} className="group transition-colors hover:bg-accent/40" data-testid="site-row">
                    <td className="px-3 py-2.5"><Link href={`/portfolios/${pid}/sites/${s.id}?key=${keyId}`} className="block"><div className="flex items-center gap-1.5 font-medium group-hover:text-primary">{s.name}{s.geo.status !== "ok" && <TriangleAlert className="size-3.5 text-amber-600" aria-label="Location needs review" />}</div><div className="text-xs text-muted-foreground">{s.country ?? "Unknown country"}{s.is_polygon ? " · area" : ""}</div></Link></td>
                    <td className="px-3 py-2.5 capitalize text-muted-foreground">{meta.data?.asset_types[s.asset_type]?.split(" /")[0] ?? s.asset_type}</td>
                    <td className="px-3 py-2.5 tabular text-muted-foreground">{fmtMoney(s.value)}</td>
                    <td className="px-3 py-2.5"><RiskChip level={s.levels?.[hazard]} score={s.scores?.[hazard]} /></td>
                    {HZ.map((h) => <td key={h} className="px-3 py-2.5 text-center">{s.levels?.[h] ? <RiskChip level={s.levels[h]} score={s.scores?.[h]} size="sm" showName={false} className="min-w-[34px] justify-center" /> : <span className="text-muted-foreground">–</span>}</td>)}
                    <td className={cn("px-3 py-2.5 text-right tabular text-xs font-medium", (s.delta ?? 0) > 0.05 ? "text-risk-5" : (s.delta ?? 0) < -0.05 ? "text-risk-1" : "text-muted-foreground")}>{fmtDelta(s.delta)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          {d && d.items.length === 0 && <EmptyState icon={SearchX} title="No sites match" description="Try clearing a filter." />}
          {d && d.total > 0 && (
            <div className="flex items-center justify-between border-t px-4 py-3 text-sm">
              <span className="text-muted-foreground tabular" data-testid="sites-count">{(d.page - 1) * d.page_size + 1}–{Math.min(d.page * d.page_size, d.total)} of {d.total}</span>
              <div className="flex items-center gap-1.5"><Button size="icon" variant="outline" className="size-8" disabled={page <= 1} onClick={() => setPage(page - 1)} aria-label="Previous page"><ChevronLeft /></Button><span className="px-2 text-xs tabular text-muted-foreground">{page} / {pages}</span><Button size="icon" variant="outline" className="size-8" disabled={page >= pages} onClick={() => setPage(page + 1)} aria-label="Next page"><ChevronRight /></Button></div>
            </div>
          )}
        </Card>
      )}
    </div>
  );
}
