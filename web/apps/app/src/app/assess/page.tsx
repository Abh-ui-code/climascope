"use client";
import { useSearchParams } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Suspense, useEffect, useMemo, useRef, useState } from "react";
import { Braces, Check, Crosshair, MapPin, Pentagon, Undo2, X } from "lucide-react";
import { toast } from "sonner";
import { api } from "@/lib/api";
import { cn } from "@/lib/utils";
import { useMeta } from "@/hooks/use-api";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Select, Label } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import { ErrorState, PageHeader } from "@/components/layout/page";
import { HazardMap, type MapHandle, type MapMode } from "@/components/map/hazard-map";
import { PlaceSearch } from "@/components/map/place-search";
import { ScoreDial } from "@/components/charts/risk";
import { ScenarioBar } from "@/components/portfolio/scenario-bar";
import { HazardDetail } from "@/components/site/hazard-detail";
import { MapOverlayLegend } from "@/components/map/overlay-legend";

const EXAMPLES = [
  { label: "Mumbai", lon: 72.8777, lat: 19.076 }, { label: "Rotterdam", lon: 4.4777, lat: 51.9244 },
  { label: "Miami", lon: -80.1918, lat: 25.7617 }, { label: "Phoenix", lon: -112.074, lat: 33.4484 },
];

function AssessView() {
  const sp = useSearchParams();
  const meta = useMeta();
  const map = useRef<MapHandle>(null);
  const [mode, setMode] = useState<MapMode>("point");
  const [geom, setGeom] = useState<GeoJSON.Geometry | null>(null);
  const [asset, setAsset] = useState("office");
  const [keyId, setKeyId] = useState("ssp585_2050");
  const [overlay, setOverlay] = useState("");
  const [verts, setVerts] = useState(0);
  const [pasteOpen, setPasteOpen] = useState(false);
  const [paste, setPaste] = useState("");
  const [pasteErr, setPasteErr] = useState<string | null>(null);

  useEffect(() => {
    const lat = parseFloat(sp.get("lat") ?? ""), lon = parseFloat(sp.get("lon") ?? "");
    if (Number.isFinite(lat) && Number.isFinite(lon)) { setGeom({ type: "Point", coordinates: [lon, lat] }); setMode("view"); setTimeout(() => map.current?.flyTo(lon, lat, 9), 400); }
  }, [sp]);

  const res = useQuery({
    queryKey: ["assess", JSON.stringify(geom), asset], enabled: !!geom,
    queryFn: () => api.assess({ geometry: geom!, asset_type: asset }), staleTime: 300_000, retry: 0,
  });
  const point = geom?.type === "Point" ? { lon: geom.coordinates[0], lat: geom.coordinates[1] } : null;
  const poly = geom && geom.type !== "Point" ? geom : null;
  const legend = overlay ? meta.data?.overlay_legends[overlay] : null;
  const cur = res.data?.keys[keyId];

  const place = (lon: number, lat: number, fly = false) => { setGeom({ type: "Point", coordinates: [+lon.toFixed(5), +lat.toFixed(5)] }); if (fly) map.current?.flyTo(lon, lat, 9); setMode("view"); };
  const examples = useMemo(() => EXAMPLES, []);

  function applyPaste() {
    try {
      let o = JSON.parse(paste);
      if (o.type === "FeatureCollection") o = o.features?.[0]?.geometry; else if (o.type === "Feature") o = o.geometry;
      if (!o || !["Point", "Polygon", "MultiPolygon"].includes(o.type)) throw new Error("Paste a GeoJSON Point, Polygon or MultiPolygon");
      setGeom(o); setPasteOpen(false); setPaste(""); setPasteErr(null); setMode("view");
      const xs: number[] = [], ys: number[] = [];
      const walk = (c: unknown): void => { if (Array.isArray(c) && typeof c[0] === "number") { xs.push(c[0] as number); ys.push(c[1] as number); } else if (Array.isArray(c)) c.forEach(walk); };
      walk(o.coordinates);
      map.current?.fitBounds([Math.min(...xs), Math.min(...ys), Math.max(...xs), Math.max(...ys)], 11);
    } catch (e) { setPasteErr(e instanceof Error ? e.message : "Invalid JSON"); }
  }

  const modeBtn = (m: MapMode, icon: React.ReactNode, label: string, testid: string) => (
    <button onClick={() => { setMode(m); }} aria-pressed={mode === m} data-testid={testid}
      className={cn("inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium transition-all", mode === m ? "bg-primary text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-accent hover:text-foreground")}>{icon}{label}</button>
  );

  return (
    <div className="mx-auto max-w-[1500px]">
      <PageHeader eyebrow="Instant assessment" title="Quick assess" description="Score any place without uploading a file: drop a pin or draw the area of a site, and see flood, heat, cyclone and drought risk under both scenarios." />
      <div className="grid gap-5 xl:grid-cols-[1fr_480px]">
        <div className="relative">
          <HazardMap ref={map} className="h-[calc(100vh-210px)] min-h-[560px]" mode={mode} marker={point} polygon={poly} overlay={overlay ? { hazard: overlay, key: keyId } : null} ariaLabel="Click the map to choose a place"
            onPickPoint={(lon, lat) => place(lon, lat)} onVertexCount={setVerts}
            onPolygon={(ring) => { setGeom({ type: "Polygon", coordinates: [[...ring, ring[0]].map(([x, y]) => [+x.toFixed(5), +y.toFixed(5)])] }); setMode("view"); }}
            draggableMarker onMarkerDrag={(lon, lat) => place(lon, lat)} />
          <div className="absolute left-3 right-3 top-3 z-10 flex flex-wrap items-start gap-2">
            <div className="flex gap-1 rounded-xl border bg-popover/95 p-1 shadow-card backdrop-blur" role="group" aria-label="Tool">
              {modeBtn("point", <MapPin className="size-4" />, "Drop pin", "tool-point")}{modeBtn("polygon", <Pentagon className="size-4" />, "Draw area", "tool-polygon")}
              <button onClick={() => setPasteOpen(true)} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm font-medium text-muted-foreground transition-all hover:bg-accent hover:text-foreground" data-testid="tool-paste"><Braces className="size-4" />GeoJSON</button>
            </div>
            <PlaceSearch className="w-[260px] [&_input]:bg-popover/95 [&_input]:backdrop-blur" onSelect={(p) => place(p.lon, p.lat, true)} />
          </div>
          {mode === "polygon" && (
            <div className="absolute left-1/2 top-[68px] z-10 flex -translate-x-1/2 items-center gap-2 rounded-full border bg-popover py-1.5 pl-4 pr-1.5 text-sm shadow-pop" role="status" data-testid="draw-bar">
              <Pentagon className="size-4 text-primary" />{verts < 3 ? `Click to add corners (${verts}/3 min)` : `${verts} corners · click the first point or press Enter`}
              <Button size="sm" variant="ghost" disabled={verts === 0} onClick={() => map.current?.undoVertex()} aria-label="Undo last corner"><Undo2 /></Button>
              <Button size="sm" disabled={verts < 3} onClick={() => map.current?.finishDraw()} data-testid="draw-finish"><Check />Finish</Button>
              <Button size="sm" variant="ghost" onClick={() => { map.current?.cancelDraw(); setMode("view"); }} aria-label="Cancel drawing"><X /></Button>
            </div>
          )}
          <div className="absolute bottom-8 left-3 z-10 flex items-center gap-2 rounded-xl border bg-popover/95 p-2 shadow-card backdrop-blur">
            <Select aria-label="Hazard layer" className="h-8 w-[160px] text-xs" value={overlay} onChange={(e) => setOverlay(e.target.value)} data-testid="assess-overlay"><option value="">No hazard layer</option><option value="flood">Flood depth</option><option value="heat">Days above 35 °C</option><option value="cyclone">Cyclone wind</option></Select>
          </div>
          {legend && overlay && <div className="absolute bottom-8 right-3 z-10"><MapOverlayLegend hazard={overlay} legend={legend} /></div>}
        </div>

        <aside className="min-w-0 space-y-4" aria-live="polite" data-testid="assess-panel">
          <Card className="p-4">
            <div className="grid gap-3 sm:grid-cols-2">
              <div><Label htmlFor="qa-asset">Asset type</Label><Select id="qa-asset" value={asset} onChange={(e) => setAsset(e.target.value)} data-testid="assess-asset">{Object.entries(meta.data?.asset_types ?? { office: "Office" }).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</Select></div>
              <div><div className="mb-1.5 text-[13px] font-medium">Location</div><div className="flex h-10 items-center rounded-lg border bg-muted/40 px-3 text-sm tabular text-muted-foreground" data-testid="assess-location">
                {res.data?.location ? `${res.data.location.lat.toFixed(3)}, ${res.data.location.lon.toFixed(3)}${res.data.location.area_km2 ? ` · ${res.data.location.area_km2.toLocaleString()} km²` : ""}` : point ? `${point.lat.toFixed(3)}, ${point.lon.toFixed(3)}` : "Not chosen"}</div></div>
            </div>
            <div className="mt-4 overflow-x-auto pb-1"><ScenarioBar value={keyId} onChange={setKeyId} /></div>
          </Card>

          {!geom && (
            <Card className="p-6 text-center" data-testid="assess-empty">
              <div className="mx-auto mb-3 grid size-12 place-items-center rounded-2xl bg-primary-soft text-primary"><Crosshair className="size-6" /></div>
              <h2 className="font-semibold">Pick a place</h2>
              <p className="mx-auto mt-1 max-w-xs text-sm text-muted-foreground">Click anywhere on the map, search a city, or switch to <b>Draw area</b> to outline a site boundary.</p>
              <div className="mt-4 flex flex-wrap justify-center gap-2">{examples.map((e) => <Button key={e.label} size="sm" variant="outline" onClick={() => place(e.lon, e.lat, true)}>{e.label}</Button>)}</div>
            </Card>
          )}
          {geom && res.isLoading && <div className="space-y-3"><Skeleton className="h-52 rounded-xl" /><Skeleton className="h-64 rounded-xl" /></div>}
          {geom && res.error && <ErrorState error={res.error} retry={() => res.refetch()} />}
          {res.data && cur && (
            <>
              <Card className="flex flex-col items-center p-5 text-center" data-testid="assess-overall">
                <div className="eyebrow mb-2">Overall score · {meta.data?.keys.find((k) => k.key === keyId)?.label}</div>
                <ScoreDial score={cur.overall.score.mid} low={cur.overall.score.low} high={cur.overall.score.high} size={190} label="Overall score" />
                <div className="mt-2 text-xs text-muted-foreground">{[res.data.facts.region, res.data.facts.country].filter(Boolean).join(", ") || "Open water / no country"}{res.data.location?.kind !== "Point" ? " · area" : ""}</div>
              </Card>
              {["flood", "heat", "cyclone", "drought"].map((h) => <HazardDetail key={h} hazard={h} result={res.data!} keyId={keyId} compact />)}
            </>
          )}
        </aside>
      </div>

      <Dialog open={pasteOpen} onOpenChange={setPasteOpen}>
        <DialogContent wide>
          <div><DialogTitle>Paste GeoJSON</DialogTitle><DialogDescription>A Point, Polygon or MultiPolygon (or a Feature / FeatureCollection holding one). Coordinates are [longitude, latitude].</DialogDescription></div>
          <textarea value={paste} onChange={(e) => { setPaste(e.target.value); setPasteErr(null); }} rows={10} spellCheck={false} placeholder='{"type":"Polygon","coordinates":[[[72.85,19.05],[72.9,19.05],[72.9,19.1],[72.85,19.1],[72.85,19.05]]]}' data-testid="paste-box"
            className="w-full rounded-lg border bg-card p-3 font-mono text-xs focus-visible:border-ring focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring/30" />
          {pasteErr && <p role="alert" className="text-sm text-destructive" data-testid="paste-error">{pasteErr}</p>}
          <div className="flex justify-end gap-2"><Button variant="ghost" onClick={() => setPasteOpen(false)}>Cancel</Button><Button onClick={applyPaste} disabled={!paste.trim()} data-testid="paste-apply">Assess this geometry</Button></div>
        </DialogContent>
      </Dialog>
    </div>
  );
}

export default function AssessPage() {
  return <Suspense fallback={<Skeleton className="h-[600px] rounded-xl" />}><AssessView /></Suspense>;
}
