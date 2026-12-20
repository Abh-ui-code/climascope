"use client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { AlertTriangle, CheckCircle2, ChevronDown, MapPin, Play, Plus, Trash2, Info } from "lucide-react";
import { useMemo, useRef, useState } from "react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useMeta } from "@/hooks/use-api";
import type { Portfolio, SiteRow } from "@/lib/types";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { HazardMap, type MapHandle } from "@/components/map/hazard-map";
import { PlaceSearch } from "@/components/map/place-search";
import { SiteDialog } from "./site-dialog";
import { fmtMoney } from "@/lib/format";

export function ReviewView({ pf }: { pf: Portfolio }) {
  const qc = useQueryClient();
  const router = useRouter();
  const meta = useMeta();
  const map = useRef<MapHandle>(null);
  const [placing, setPlacing] = useState<number | null>(null);
  const [focus, setFocus] = useState<number | null>(null);
  const [showAll, setShowAll] = useState(false);
  const [adding, setAdding] = useState(false);
  const [showIssues, setShowIssues] = useState(false);

  const review = useQuery({ queryKey: ["sites", pf.id, "review"], queryFn: () => api.sites(pf.id, { geo: "review", key: "baseline", page_size: 200, sort: "name", order: "asc" }) });
  const all = useQuery({ queryKey: ["sites", pf.id, "all"], queryFn: () => api.sites(pf.id, { key: "baseline", page_size: 200, sort: "name", order: "asc" }), enabled: showAll });
  const geo = useQuery({ queryKey: ["geojson", pf.id, "review"], queryFn: () => api.geojson(pf.id, "baseline", "overall") });

  const refresh = () => { ["portfolio", "sites", "geojson", "portfolios"].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); };
  const patch = useMutation({
    mutationFn: ({ id, body }: { id: number; body: Record<string, unknown> }) => api.patchSite(pf.id, id, body),
    onSuccess: () => { refresh(); setPlacing(null); toast.success("Location saved"); },
    onError: (e: Error) => toast.error(e.message),
  });
  const del = useMutation({ mutationFn: (id: number) => api.deleteSite(pf.id, id), onSuccess: () => { refresh(); toast.success("Site removed"); }, onError: (e: Error) => toast.error(e.message) });
  const run = useMutation({
    mutationFn: () => api.runAssessment(pf.id),
    onSuccess: () => { qc.invalidateQueries({ queryKey: ["portfolio", pf.id] }); },
    onError: (e: Error) => toast.error(e.message),
  });

  const located = pf.sites - (review.data?.items.filter((s) => s.geo.status === "failed").length ?? 0);
  const issues = pf.import_report?.issues ?? [];
  const items = review.data?.items ?? [];
  const bounds = useMemo(() => pf.bounds ?? null, [pf.bounds]);
  const rows = showAll ? all.data?.items ?? [] : items;

  return (
    <div className="space-y-5">
      <div className="grid gap-4 sm:grid-cols-3">
        <Card className="p-4"><div className="eyebrow">Sites in file</div><div className="mt-1 text-2xl font-semibold tabular">{pf.sites}</div><div className="text-xs text-muted-foreground">{fmtMoney(pf.total_value)} total value</div></Card>
        <Card className="p-4"><div className="eyebrow">Placed</div><div className="mt-1 flex items-center gap-2 text-2xl font-semibold tabular"><CheckCircle2 className="size-5 text-risk-1" />{pf.sites - pf.needs_review}</div><div className="text-xs text-muted-foreground">coordinates confirmed</div></Card>
        <Card className={cn("p-4", pf.needs_review > 0 && "border-amber-500/50 bg-amber-500/5")}><div className="eyebrow">Needs a look</div><div className="mt-1 flex items-center gap-2 text-2xl font-semibold tabular">{pf.needs_review > 0 && <AlertTriangle className="size-5 text-amber-600" />}{pf.needs_review}</div><div className="text-xs text-muted-foreground">{pf.needs_review ? "low-confidence matches or no location" : "nothing to fix"}</div></Card>
      </div>

      <div className="grid gap-5 xl:grid-cols-[1.25fr_1fr]">
        <div className="relative">
          <HazardMap ref={map} className="h-[560px]" points={geo.data} bounds={bounds} focusId={focus} mode={placing ? "point" : "view"} ariaLabel="Map of all sites"
            onPickPoint={(lon, lat) => placing && patch.mutate({ id: placing, body: { lat: +lat.toFixed(5), lon: +lon.toFixed(5) } })}
            onPointClick={(id) => { setFocus(id); setShowAll(true); }} />
          {placing && (
            <div className="absolute left-1/2 top-4 z-10 flex -translate-x-1/2 items-center gap-3 rounded-full border bg-popover py-2 pl-4 pr-2 text-sm shadow-pop" role="status">
              <MapPin className="size-4 text-primary" />Click the map to place the site<Button size="sm" variant="ghost" onClick={() => setPlacing(null)}>Cancel</Button>
            </div>
          )}
          <div className="absolute bottom-8 left-3 z-10 flex flex-col gap-1.5 rounded-xl border bg-popover/95 p-2.5 text-[11px] shadow-card backdrop-blur">
            <span className="flex items-center gap-2"><span className="size-3 rounded-full border-[3px] border-amber-500" />Needs review</span>
            <span className="flex items-center gap-2"><span className="size-3 rounded-full bg-[#94a3a8] ring-2 ring-white" />Placed</span>
          </div>
        </div>

        <Card className="flex max-h-[560px] flex-col overflow-hidden">
          <CardHeader className="pb-3">
            <div className="flex items-center justify-between gap-2">
              <div><CardTitle>{showAll ? "All sites" : "Sites to review"}</CardTitle><CardDescription>{showAll ? "Edit any site." : items.length ? "Place each pin, or fix its coordinates." : "Every site has a location."}</CardDescription></div>
              <div className="flex gap-1.5">
                <Button size="sm" variant="outline" onClick={() => setShowAll((v) => !v)} data-testid="toggle-all">{showAll ? "Only review" : "Show all"}</Button>
                <Button size="sm" variant="outline" onClick={() => setAdding(true)} data-testid="add-site"><Plus />Add</Button>
              </div>
            </div>
          </CardHeader>
          <CardContent className="min-h-0 flex-1 space-y-2 overflow-y-auto pb-4">
            {(showAll ? all.isLoading : review.isLoading) && [0, 1, 2, 3].map((i) => <Skeleton key={i} className="h-[74px] rounded-lg" />)}
            {!rows.length && !review.isLoading && !all.isLoading && (
              <div className="grid place-items-center gap-2 rounded-lg border border-dashed py-10 text-center text-sm text-muted-foreground"><CheckCircle2 className="size-7 text-risk-1" />All sites have a location.<br />You are ready to run the assessment.</div>
            )}
            {rows.map((s) => <ReviewRow key={s.id} s={s} types={meta.data?.asset_types ?? {}} placing={placing === s.id} focused={focus === s.id}
              onFocus={() => { setFocus(s.id); if (s.lat != null && s.lon != null) map.current?.flyTo(s.lon, s.lat, 9); }}
              onPlace={() => setPlacing(placing === s.id ? null : s.id)}
              onCoords={(lat, lon) => patch.mutate({ id: s.id, body: { lat, lon } })}
              onFound={(lat, lon) => { patch.mutate({ id: s.id, body: { lat, lon } }); map.current?.flyTo(lon, lat, 9); }}
              onAsset={(a) => patch.mutate({ id: s.id, body: { asset_type: a } })}
              onConfirm={() => s.lat != null && s.lon != null && patch.mutate({ id: s.id, body: { lat: s.lat, lon: s.lon } })}
              onDelete={() => del.mutate(s.id)} />)}
          </CardContent>
        </Card>
      </div>

      {issues.length > 0 && (
        <Card>
          <button className="flex w-full items-center justify-between px-5 py-4 text-left" onClick={() => setShowIssues((v) => !v)} aria-expanded={showIssues}>
            <span className="flex items-center gap-2 font-medium"><Info className="size-4 text-amber-600" />Import notes <Badge variant="warning">{pf.import_report?.issue_count}</Badge></span>
            <ChevronDown className={cn("size-4 transition", showIssues && "rotate-180")} />
          </button>
          {showIssues && <ul className="max-h-60 divide-y overflow-auto border-t text-sm">{issues.map((i, k) => <li key={k} className="flex gap-3 px-5 py-2"><span className="w-16 shrink-0 tabular text-muted-foreground">Row {i.row}</span><span className={i.level === "error" ? "text-destructive" : ""}>{i.message}</span></li>)}</ul>}
        </Card>
      )}

      <div className="sticky bottom-3 z-20 flex flex-wrap items-center justify-between gap-3 rounded-2xl border bg-popover/95 p-4 shadow-pop backdrop-blur">
        <div className="text-sm"><span className="font-medium">{located > 0 ? `${located} site${located === 1 ? "" : "s"} ready to score` : "No site has a location yet"}</span>
          <span className="text-muted-foreground"> · flood, heat, cyclone and drought for 5 scenario/time points{items.some((s) => s.geo.status === "failed") ? ". Sites without a location are skipped." : "."}</span></div>
        <Button size="lg" disabled={located <= 0} loading={run.isPending} onClick={() => run.mutate()} data-testid="run-assessment"><Play />Run assessment</Button>
      </div>
      <SiteDialog pid={pf.id} open={adding} onOpenChange={setAdding} onSaved={() => refresh()} />
      <span className="hidden" data-testid="review-ready" onClick={() => router.refresh()} />
    </div>
  );
}

function ReviewRow({ s, types, placing, focused, onFocus, onPlace, onCoords, onFound, onAsset, onConfirm, onDelete }: {
  s: SiteRow; types: Record<string, string>; placing: boolean; focused: boolean; onFocus: () => void; onPlace: () => void;
  onCoords: (lat: number, lon: number) => void; onFound: (lat: number, lon: number) => void; onAsset: (a: string) => void; onConfirm: () => void; onDelete: () => void;
}) {
  const [lat, setLat] = useState(s.lat != null ? String(s.lat) : "");
  const [lon, setLon] = useState(s.lon != null ? String(s.lon) : "");
  const bad = s.geo.status !== "ok";
  const apply = () => { const a = parseFloat(lat), b = parseFloat(lon); if (Number.isFinite(a) && Number.isFinite(b) && a >= -90 && a <= 90 && b >= -180 && b <= 180) onCoords(a, b); else toast.error("Latitude must be −90…90 and longitude −180…180"); };
  return (
    <div className={cn("rounded-xl border p-3 transition-colors", bad ? "border-amber-500/40 bg-amber-500/5" : "bg-card", focused && "ring-2 ring-primary/50", placing && "ring-2 ring-primary")} data-testid="review-row" onClick={onFocus}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0"><div className="truncate text-sm font-medium">{s.name}</div><div className="truncate text-xs text-muted-foreground">{s.address ?? "No address"}{s.value ? ` · ${fmtMoney(s.value)}` : ""}</div></div>
        <div className="flex shrink-0 items-center gap-1">
          {bad && s.geo.status !== "failed" && s.lat != null && <Button size="sm" variant="outline" className="h-7 px-2 text-xs" onClick={(e) => { e.stopPropagation(); onConfirm(); }}>Confirm</Button>}
          <button className="rounded-md p-1.5 text-muted-foreground hover:bg-destructive/10 hover:text-destructive" aria-label={`Remove ${s.name}`} onClick={(e) => { e.stopPropagation(); onDelete(); }}><Trash2 className="size-3.5" /></button>
        </div>
      </div>
      {bad && <p className="mt-1.5 text-xs text-amber-700 dark:text-amber-400">{s.geo.note ?? "Needs a location"}</p>}
      <div className="mt-2.5 space-y-2" onClick={(e) => e.stopPropagation()}>
        <div className="flex gap-2">
          <Input className="h-8 text-xs" aria-label="Latitude" placeholder="Latitude" value={lat} onChange={(e) => setLat(e.target.value)} onBlur={() => lat && lon && (parseFloat(lat) !== s.lat || parseFloat(lon) !== s.lon) && apply()} onKeyDown={(e) => e.key === "Enter" && apply()} />
          <Input className="h-8 text-xs" aria-label="Longitude" placeholder="Longitude" value={lon} onChange={(e) => setLon(e.target.value)} onBlur={() => lat && lon && (parseFloat(lat) !== s.lat || parseFloat(lon) !== s.lon) && apply()} onKeyDown={(e) => e.key === "Enter" && apply()} />
          <Button size="sm" variant={placing ? "default" : "outline"} className="h-8 shrink-0 px-2.5 text-xs" onClick={onPlace} data-testid="place-on-map"><MapPin />{placing ? "Placing…" : "On map"}</Button>
        </div>
        {bad && <PlaceSearch className="[&_input]:h-8 [&_input]:text-xs" placeholder="…or search a city" onSelect={(p) => { setLat(String(p.lat)); setLon(String(p.lon)); onFound(p.lat, p.lon); }} />}
        <Select className="h-8 text-xs" aria-label="Asset type" value={s.asset_type} onChange={(e) => onAsset(e.target.value)}>{Object.entries(types).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select>
      </div>
    </div>
  );
}
