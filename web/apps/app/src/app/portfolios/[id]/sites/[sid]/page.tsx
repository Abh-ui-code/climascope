"use client";
import Link from "next/link";
import { useParams, useRouter, useSearchParams } from "next/navigation";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Suspense, useState } from "react";
import { ArrowLeft, MapPin, Pencil, TriangleAlert, Trash2, Layers } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { useAuth } from "@/lib/auth";
import { fmtMoney } from "@/lib/format";
import { HAZARD_LABEL, toLevel } from "@/lib/risk";
import { useMeta } from "@/hooks/use-api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Select } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState, PageHeader } from "@/components/layout/page";
import { HazardMap } from "@/components/map/hazard-map";
import { RiskChip, ScoreDial } from "@/components/charts/risk";
import { ScenarioBar } from "@/components/portfolio/scenario-bar";
import { SiteDialog } from "@/components/portfolio/site-dialog";
import { HazardDetail } from "@/components/site/hazard-detail";

const KEYS = ["baseline", "ssp245_2030", "ssp245_2050", "ssp585_2030", "ssp585_2050"];

function SiteView() {
  const { id, sid } = useParams<{ id: string; sid: string }>();
  const sp = useSearchParams();
  const router = useRouter();
  const qc = useQueryClient();
  const meta = useMeta();
  const { canWrite } = useAuth();
  const kr = sp.get("key") ?? "ssp585_2050";
  const [keyId, setKeyId] = useState(KEYS.includes(kr) ? kr : "ssp585_2050");
  const [edit, setEdit] = useState(false);
  const [confirmDel, setConfirmDel] = useState(false);
  const [overlay, setOverlay] = useState("");
  const q = useQuery({ queryKey: ["site", id, sid], queryFn: () => api.site(id, Number(sid)) });
  const del = useMutation({ mutationFn: () => api.deleteSite(id, Number(sid)), onSuccess: () => { ["portfolio", "sites", "summary", "geojson", "portfolios"].forEach((k) => qc.invalidateQueries({ queryKey: [k] })); toast.success("Site removed"); router.push(`/portfolios/${id}?tab=sites`); }, onError: (e: Error) => toast.error(e.message) });

  if (q.isLoading) return <div className="mx-auto max-w-[1200px] space-y-4"><Skeleton className="h-10 w-80" /><Skeleton className="h-64 rounded-xl" /><Skeleton className="h-64 rounded-xl" /></div>;
  if (q.error || !q.data) return <div className="mx-auto max-w-2xl pt-10"><ErrorState error={q.error ?? new Error("Not found")} retry={() => q.refetch()} /></div>;
  const s = q.data;
  const r = s.result;
  const cur = r?.keys[keyId];
  const geom = s.geometry;
  const poly = geom && geom.type !== "Point" ? geom : null;

  return (
    <div className="mx-auto max-w-[1200px]">
      <PageHeader crumbs={[{ label: "Portfolios", href: "/portfolios" }, { label: "Portfolio", href: `/portfolios/${id}?tab=sites` }, { label: s.name }]}
        title={<span className="flex flex-wrap items-center gap-3">{s.name}{s.geo.status !== "ok" && <Badge variant="warning"><TriangleAlert className="size-3" />Check location</Badge>}</span>}
        description={<span className="flex flex-wrap items-center gap-x-3 gap-y-1"><span className="inline-flex items-center gap-1"><MapPin className="size-3.5" />{s.lat?.toFixed(4)}, {s.lon?.toFixed(4)}</span><span>{[s.region, s.country].filter(Boolean).join(", ")}</span><span>{meta.data?.asset_types[s.asset_type] ?? s.asset_type}</span>{s.value ? <span>Value {fmtMoney(s.value)}</span> : null}{s.is_polygon && <Badge variant="secondary">Area footprint</Badge>}</span>}
        actions={<><Button asChild variant="ghost" size="sm"><Link href={`/portfolios/${id}?tab=sites&key=${keyId}`}><ArrowLeft />All sites</Link></Button>
          {canWrite && <><Button variant="outline" size="sm" onClick={() => setEdit(true)} data-testid="edit-site"><Pencil />Edit</Button>
          <Button variant="outline" size="sm" className="text-destructive hover:bg-destructive/10 hover:text-destructive" onClick={() => setConfirmDel(true)} aria-label="Remove site"><Trash2 /></Button></>}</>} />

      <div className="sticky top-14 z-20 -mx-4 mb-5 border-b bg-background/85 px-4 py-3 backdrop-blur-md lg:-mx-8 lg:px-8"><ScenarioBar value={keyId} onChange={setKeyId} /></div>

      {!r || !cur ? <ErrorState error={new Error("This site has not been scored yet.")} /> : (
        <div className="space-y-5">
          <div className="grid gap-5 lg:grid-cols-[320px_1fr]">
            <Card className="flex flex-col items-center p-6 text-center" data-testid="site-overall">
              <div className="eyebrow mb-3">Overall score</div>
              <ScoreDial score={cur.overall.score.mid} low={cur.overall.score.low} high={cur.overall.score.high} size={210} label="Overall site score" />
              <div className="mt-3 text-sm text-muted-foreground">{keyId === "baseline" ? "Baseline (~2020)" : meta.data?.keys.find((k) => k.key === keyId)?.label}</div>
              {cur.overall.delta != null && keyId !== "baseline" && <div className="mt-1 text-xs"><span className={(cur.overall.delta ?? 0) > 0.05 ? "font-medium text-risk-5" : "text-muted-foreground"}>{cur.overall.delta > 0 ? "+" : ""}{cur.overall.delta.toFixed(2)}</span> <span className="text-muted-foreground">vs baseline</span></div>}
              <div className="mt-5 grid w-full grid-cols-2 gap-2 border-t pt-4">
                {["flood", "heat", "cyclone", "drought"].map((h) => <div key={h} className="flex items-center justify-between rounded-lg bg-muted/50 px-2.5 py-1.5 text-xs"><span className="capitalize text-muted-foreground">{h === "drought" ? "Drought" : HAZARD_LABEL[h].replace("Tropical ", "").replace("Extreme ", "")}</span><RiskChip level={cur.hazards[h]?.level} score={cur.hazards[h]?.score.mid} size="sm" showName={false} /></div>)}
              </div>
            </Card>
            <div className="relative">
              <HazardMap className="h-full min-h-[360px]" mode="view" marker={s.lat != null && !poly ? { lon: s.lon!, lat: s.lat } : null} polygon={poly} initialView={{ center: [s.lon ?? 0, s.lat ?? 0], zoom: poly ? 9 : 8 }} overlay={overlay ? { hazard: overlay, key: keyId } : null} ariaLabel="Site location" />
              <div className="absolute left-3 top-3 z-10 flex items-center gap-2 rounded-xl border bg-popover/95 p-2 shadow-card backdrop-blur"><Layers className="size-4 text-muted-foreground" />
                <Select aria-label="Hazard layer" className="h-8 w-[150px] text-xs" value={overlay} onChange={(e) => setOverlay(e.target.value)} data-testid="site-overlay"><option value="">No layer</option><option value="flood">Flood depth</option><option value="heat">Days above 35 °C</option><option value="cyclone">Cyclone wind</option></Select></div>
              {s.geo.status !== "ok" && <div className="absolute inset-x-3 bottom-8 z-10 rounded-xl border border-amber-500/40 bg-popover/95 p-3 text-xs shadow-card backdrop-blur"><b>Location needs review.</b> {s.geo.note}</div>}
            </div>
          </div>
          <div className="space-y-5">{["flood", "heat", "cyclone", "drought"].map((h) => <HazardDetail key={h} hazard={h} result={r} keyId={keyId} />)}</div>
          <p className="text-xs text-muted-foreground">Method v{r.method_version} · {meta.data?.asset_types[r.asset_type]} vulnerability applied · {toLevel(cur.overall.score.mid) ? "scores rounded half-up for the displayed level" : ""}. See the <Link className="font-medium text-primary hover:underline" href="/methodology">method note</Link>.</p>
        </div>
      )}
      <SiteDialog pid={id} site={s} open={edit} onOpenChange={setEdit} />
      <Dialog open={confirmDel} onOpenChange={setConfirmDel}><DialogContent><div><DialogTitle>Remove “{s.name}”?</DialogTitle><DialogDescription>The site and its scores are deleted from this portfolio.</DialogDescription></div>
        <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setConfirmDel(false)}>Cancel</Button><Button variant="destructive" loading={del.isPending} onClick={() => del.mutate()}>Remove</Button></div></DialogContent></Dialog>
    </div>
  );
}

export default function SitePage() {
  return <Suspense fallback={<Skeleton className="h-96 rounded-xl" />}><SiteView /></Suspense>;
}
