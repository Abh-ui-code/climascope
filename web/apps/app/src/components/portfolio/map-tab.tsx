"use client";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { Layers } from "lucide-react";
import { useState } from "react";
import { api } from "@/lib/api";
import { HAZARD_LABEL } from "@/lib/risk";
import { useMeta } from "@/hooks/use-api";
import type { Portfolio } from "@/lib/types";
import { Select } from "@/components/ui/input";
import { HazardMap } from "@/components/map/hazard-map";
import { RiskLegend } from "@/components/charts/risk";
import { MapOverlayLegend } from "@/components/map/overlay-legend";

export function MapTab({ pf, keyId, hazard, setHazard }: { pf: Portfolio; keyId: string; hazard: string; setHazard: (h: string) => void }) {
  const router = useRouter();
  const meta = useMeta();
  const [overlay, setOverlay] = useState<string>("");
  const geo = useQuery({ queryKey: ["geojson", pf.id, keyId, hazard], queryFn: () => api.geojson(pf.id, keyId, hazard), placeholderData: (p) => p });
  const legend = overlay ? meta.data?.overlay_legends[overlay] : null;
  return (
    <div className="relative">
      <HazardMap className="h-[calc(100vh-290px)] min-h-[520px]" points={geo.data} bounds={pf.bounds} overlay={overlay ? { hazard: overlay, key: keyId } : null}
        onPointClick={(id) => router.push(`/portfolios/${pf.id}/sites/${id}?key=${keyId}`)} ariaLabel="Portfolio map" />
      <div className="absolute left-3 top-3 z-10 flex flex-col gap-2 rounded-xl border bg-popover/95 p-3 shadow-card backdrop-blur" style={{ width: 232 }}>
        <label className="text-[11px] font-semibold uppercase tracking-wider text-muted-foreground" htmlFor="map-hz">Colour sites by</label>
        <Select id="map-hz" className="h-9 text-[13px]" value={hazard} onChange={(e) => setHazard(e.target.value)} data-testid="map-hazard">
          <option value="overall">Overall score</option>{["flood", "heat", "cyclone", "drought"].map((h) => <option key={h} value={h}>{HAZARD_LABEL[h]}</option>)}
        </Select>
        <label className="mt-1 flex items-center gap-1.5 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground" htmlFor="map-ov"><Layers className="size-3.5" />Hazard layer</label>
        <Select id="map-ov" className="h-9 text-[13px]" value={overlay} onChange={(e) => setOverlay(e.target.value)} data-testid="map-overlay">
          <option value="">None</option><option value="flood">Flood depth</option><option value="heat">Days above 35 °C</option><option value="cyclone">Cyclone wind</option>
        </Select>
        {overlay && <p className="text-[11px] leading-snug text-muted-foreground">Showing the layer for <b>{keyId === "baseline" ? "baseline" : keyId.replace("_", " ").toUpperCase()}</b>. Zoom in for detail.</p>}
      </div>
      <div className="absolute bottom-8 right-3 z-10 space-y-2">
        {legend && overlay && <MapOverlayLegend hazard={overlay} legend={legend} />}
        <div className="rounded-xl border bg-popover/95 p-2.5 shadow-card backdrop-blur"><RiskLegend /></div>
      </div>
    </div>
  );
}
