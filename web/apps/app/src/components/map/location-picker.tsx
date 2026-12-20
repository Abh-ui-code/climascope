"use client";
import { useRef } from "react";
import { HazardMap, type MapHandle } from "./hazard-map";
import { PlaceSearch } from "./place-search";
import { Input, Label } from "@/components/ui/input";

export type LatLon = { lat: number | null; lon: number | null };

/** Search a city, click the map or drag the pin, or type coordinates. */
export function LocationPicker({ value, onChange, height = "h-64" }: { value: LatLon; onChange: (v: LatLon) => void; height?: string }) {
  const map = useRef<MapHandle>(null);
  const has = value.lat != null && value.lon != null;
  const set = (lon: number, lat: number) => onChange({ lat: +lat.toFixed(5), lon: +lon.toFixed(5) });
  return (
    <div className="space-y-3">
      <PlaceSearch placeholder="Search a city to jump there…" onSelect={(p) => { set(p.lon, p.lat); map.current?.flyTo(p.lon, p.lat, 10); }} />
      <HazardMap ref={map} className={height} mode="point" ariaLabel="Click to place the site"
        initialView={has ? { center: [value.lon!, value.lat!], zoom: 8 } : undefined}
        marker={has ? { lon: value.lon!, lat: value.lat! } : null} draggableMarker onMarkerDrag={(lon, lat) => set(lon, lat)} onPickPoint={(lon, lat) => set(lon, lat)} />
      <div className="grid grid-cols-2 gap-3">
        <div><Label htmlFor="lp-lat">Latitude</Label><Input id="lp-lat" inputMode="decimal" value={value.lat ?? ""} placeholder="e.g. 19.0760" onChange={(e) => { const n = parseFloat(e.target.value); onChange({ ...value, lat: Number.isFinite(n) ? Math.max(-90, Math.min(90, n)) : null }); }} /></div>
        <div><Label htmlFor="lp-lon">Longitude</Label><Input id="lp-lon" inputMode="decimal" value={value.lon ?? ""} placeholder="e.g. 72.8777" onChange={(e) => { const n = parseFloat(e.target.value); onChange({ ...value, lon: Number.isFinite(n) ? Math.max(-180, Math.min(180, n)) : null }); }} /></div>
      </div>
    </div>
  );
}
