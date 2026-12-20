"use client";
import type { GeoJSONSource, ImageSource, Map as MlMap, Marker } from "maplibre-gl";
import { useTheme } from "next-themes";
import { forwardRef, useCallback, useEffect, useImperativeHandle, useRef, useState } from "react";
import { api } from "@/lib/api";
import { LEVEL_HEX, LEVEL_NAMES } from "@/lib/risk";
import { cn } from "@/lib/utils";

export type MapMode = "view" | "point" | "polygon";
export type MapHandle = {
  flyTo: (lon: number, lat: number, zoom?: number) => void;
  fitBounds: (b: [number, number, number, number], maxZoom?: number) => void;
  finishDraw: () => void;
  undoVertex: () => void;
  cancelDraw: () => void;
  vertexCount: () => number;
};
export type Overlay = { hazard: string; key: string } | null;

type Props = {
  className?: string;
  points?: GeoJSON.FeatureCollection | null;
  onPointClick?: (id: number) => void;
  popupHref?: (id: number) => string;
  overlay?: Overlay;
  mode?: MapMode;
  onPickPoint?: (lon: number, lat: number) => void;
  onPolygon?: (ring: [number, number][]) => void;
  onVertexCount?: (n: number) => void;
  marker?: { lon: number; lat: number } | null;
  draggableMarker?: boolean;
  onMarkerDrag?: (lon: number, lat: number) => void;
  polygon?: GeoJSON.Geometry | null;
  initialView?: { center: [number, number]; zoom: number };
  bounds?: [number, number, number, number] | null;
  focusId?: number | null;
  ariaLabel?: string;
};

// Keyless OpenStreetMap tiles. Fine for development and light use; production should point
// NEXT_PUBLIC_TILE_URL at a hosted tile service (see docs/OPERATIONS.md) because the public OSM
// servers have a fair-use policy.
const TILE_URL = process.env.NEXT_PUBLIC_TILE_URL || "https://tile.openstreetmap.org/{z}/{x}/{y}.png";
const ATTRIBUTION = process.env.NEXT_PUBLIC_TILE_ATTRIBUTION || "© OpenStreetMap contributors";

function esc(s: string) {
  return s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
}

export const HazardMap = forwardRef<MapHandle, Props>(function HazardMap(props, ref) {
  const { className, points, overlay, mode = "view", marker, polygon, bounds, focusId } = props;
  const el = useRef<HTMLDivElement>(null);
  const mapRef = useRef<MlMap | null>(null);
  const mlRef = useRef<typeof import("maplibre-gl") | null>(null);
  const markerRef = useRef<Marker | null>(null);
  const verts = useRef<[number, number][]>([]);
  const cb = useRef(props);
  cb.current = props;
  const { resolvedTheme } = useTheme();
  const [ready, setReady] = useState(false);

  const drawSource = useCallback((hover?: [number, number]) => {
    const m = mapRef.current;
    const src = m?.getSource("draw") as GeoJSONSource | undefined;
    if (!src) return;
    const v = verts.current;
    const ring = hover ? [...v, hover] : v;
    const feats: GeoJSON.Feature[] = v.map((c, i) => ({ type: "Feature", properties: { first: i === 0 }, geometry: { type: "Point", coordinates: c } }));
    if (ring.length >= 3) feats.push({ type: "Feature", properties: {}, geometry: { type: "Polygon", coordinates: [[...ring, ring[0]]] } });
    else if (ring.length === 2) feats.push({ type: "Feature", properties: {}, geometry: { type: "LineString", coordinates: ring } });
    src.setData({ type: "FeatureCollection", features: feats });
    cb.current.onVertexCount?.(v.length);
  }, []);

  useImperativeHandle(ref, () => ({
    flyTo: (lon, lat, zoom = 9) => mapRef.current?.flyTo({ center: [lon, lat], zoom, duration: 900, essential: true }),
    fitBounds: (b, maxZoom = 11) => mapRef.current?.fitBounds([[b[0], b[1]], [b[2], b[3]]], { padding: 60, maxZoom, duration: 800 }),
    finishDraw: () => {
      if (verts.current.length >= 3) { const r = [...verts.current]; verts.current = []; drawSource(); cb.current.onPolygon?.(r); }
    },
    undoVertex: () => { verts.current = verts.current.slice(0, -1); drawSource(); },
    cancelDraw: () => { verts.current = []; drawSource(); },
    vertexCount: () => verts.current.length,
  }), [drawSource]);

  // ---- create the map once ------------------------------------------------------------------
  useEffect(() => {
    let disposed = false;
    (async () => {
      const ml = await import("maplibre-gl");
      if (disposed || !el.current) return;
      mlRef.current = ml;
      const iv = cb.current.initialView ?? { center: [15, 22] as [number, number], zoom: 1.6 };
      const map = new ml.Map({
        container: el.current,
        center: iv.center, zoom: iv.zoom, minZoom: 1, maxZoom: 16, attributionControl: { compact: true }, cooperativeGestures: false,
        style: {
          version: 8,
          sources: { base: { type: "raster", tiles: [TILE_URL], tileSize: 256, attribution: ATTRIBUTION, maxzoom: 19 } },
          layers: [{ id: "basemap", type: "raster", source: "base", paint: { "raster-saturation": -0.55, "raster-contrast": -0.08, "raster-brightness-min": 0.06 } }],
        },
      });
      mapRef.current = map;
      map.addControl(new ml.NavigationControl({ showCompass: false }), "top-right");
      map.addControl(new ml.ScaleControl({ maxWidth: 110 }), "bottom-left");

      map.on("load", () => {
        const levelColor: unknown[] = ["match", ["get", "level"], ...[1, 2, 3, 4, 5].flatMap((l) => [l, LEVEL_HEX[l]]), "#94a3a8"];
        map.addSource("sites", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({ id: "area-fill", type: "fill", source: "sites", filter: ["==", ["get", "kind"], "area"], paint: { "fill-color": levelColor as never, "fill-opacity": 0.28 } });
        map.addLayer({ id: "area-line", type: "line", source: "sites", filter: ["==", ["get", "kind"], "area"], paint: { "line-color": levelColor as never, "line-width": 2 } });
        map.addLayer({ id: "site-review", type: "circle", source: "sites", filter: ["all", ["!=", ["get", "kind"], "area"], ["==", ["get", "needs_review"], true]],
          paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 9, 10, 15], "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": "#f59e0b", "circle-stroke-width": 2.5, "circle-stroke-opacity": 0.95 } });
        map.addLayer({ id: "site-pts", type: "circle", source: "sites", filter: ["!=", ["get", "kind"], "area"],
          paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 5, 6, 7, 12, 10], "circle-color": levelColor as never, "circle-stroke-color": "#ffffff", "circle-stroke-width": 1.8, "circle-opacity": 0.95 } });
        map.addLayer({ id: "site-focus", type: "circle", source: "sites", filter: ["==", ["get", "id"], -1],
          paint: { "circle-radius": ["interpolate", ["linear"], ["zoom"], 1, 11, 12, 17], "circle-color": "rgba(0,0,0,0)", "circle-stroke-color": "hsl(186,84%,27%)", "circle-stroke-width": 3 } });

        map.addSource("poly", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({ id: "poly-fill", type: "fill", source: "poly", paint: { "fill-color": "#0e7c86", "fill-opacity": 0.2 } });
        map.addLayer({ id: "poly-line", type: "line", source: "poly", paint: { "line-color": "#0e7c86", "line-width": 2.5 } });

        map.addSource("draw", { type: "geojson", data: { type: "FeatureCollection", features: [] } });
        map.addLayer({ id: "draw-fill", type: "fill", source: "draw", filter: ["==", ["geometry-type"], "Polygon"], paint: { "fill-color": "#0e7c86", "fill-opacity": 0.18 } });
        map.addLayer({ id: "draw-line", type: "line", source: "draw", filter: ["in", ["geometry-type"], ["literal", ["Polygon", "LineString"]]], paint: { "line-color": "#0e7c86", "line-width": 2.5, "line-dasharray": [2, 1.5] } });
        map.addLayer({ id: "draw-pts", type: "circle", source: "draw", filter: ["==", ["geometry-type"], "Point"], paint: { "circle-radius": ["case", ["get", "first"], 7, 5], "circle-color": "#fff", "circle-stroke-color": "#0e7c86", "circle-stroke-width": 2.5 } });

        const popup = new ml.Popup({ closeButton: false, closeOnClick: false, offset: 12, maxWidth: "260px" });
        map.on("mousemove", "site-pts", (e) => {
          if (cb.current.mode && cb.current.mode !== "view") return;
          map.getCanvas().style.cursor = "pointer";
          const f = e.features?.[0];
          if (!f) return;
          const p = f.properties as Record<string, string | number | boolean | null>;
          const lvl = Number(p.level) || 0;
          popup.setLngLat((f.geometry as GeoJSON.Point).coordinates as [number, number]).setHTML(
            `<div style="padding:10px 12px;min-width:170px"><div style="font-weight:600;font-size:13px;margin-bottom:3px">${esc(String(p.name))}</div>` +
            `<div style="font-size:11px;color:hsl(var(--muted-foreground));margin-bottom:6px">${esc(String(p.country ?? ""))}${p.country ? " · " : ""}${esc(String(p.asset_type).replace("_", " "))}</div>` +
            (lvl ? `<span style="display:inline-block;border-radius:999px;padding:2px 9px;font-size:11px;font-weight:600;background:${LEVEL_HEX[lvl]};color:${lvl === 2 || lvl === 3 ? "#1c2a1c" : "#fff"}">${Number(p.score).toFixed(1)} · ${LEVEL_NAMES[lvl]}</span>` : "") +
            (p.needs_review ? `<div style="margin-top:6px;font-size:11px;color:#b45309">Location needs review</div>` : "") + `</div>`).addTo(map);
        });
        map.on("mouseleave", "site-pts", () => { map.getCanvas().style.cursor = ""; popup.remove(); });
        map.on("click", "site-pts", (e) => {
          if (cb.current.mode && cb.current.mode !== "view") return;
          const id = Number(e.features?.[0]?.properties?.id);
          if (id) cb.current.onPointClick?.(id);
        });

        // pointer interactions for the pick / draw tools
        map.on("click", (e) => {
          const mode = cb.current.mode;
          if (mode === "point") cb.current.onPickPoint?.(e.lngLat.lng, e.lngLat.lat);
          if (mode === "polygon") {
            const v = verts.current;
            const first = v[0];
            if (first && v.length >= 3) {
              const a = map.project(first), b = map.project(e.lngLat);
              if (Math.hypot(a.x - b.x, a.y - b.y) < 12) { verts.current = []; drawSource(); cb.current.onPolygon?.([...v]); return; }
            }
            verts.current = [...v, [e.lngLat.lng, e.lngLat.lat]];
            drawSource();
          }
        });
        map.on("dblclick", (e) => { if (cb.current.mode === "polygon") e.preventDefault(); });
        map.on("mousemove", (e) => { if (cb.current.mode === "polygon" && verts.current.length) drawSource([e.lngLat.lng, e.lngLat.lat]); });
        setReady(true);
      });
    })();
    return () => { disposed = true; markerRef.current?.remove(); mapRef.current?.remove(); mapRef.current = null; setReady(false); };
  }, [drawSource]);

  // ---- theme ------------------------------------------------------------------------------------
  useEffect(() => {
    const m = mapRef.current;
    if (!ready || !m) return;
    const dark = resolvedTheme === "dark";
    m.setPaintProperty("basemap", "raster-brightness-max", dark ? 0.34 : 1);
    m.setPaintProperty("basemap", "raster-brightness-min", dark ? 0 : 0.06);
    m.setPaintProperty("basemap", "raster-saturation", dark ? -0.85 : -0.55);
    m.setPaintProperty("basemap", "raster-contrast", dark ? 0.25 : -0.08);
  }, [ready, resolvedTheme]);

  // ---- mode / cursor ------------------------------------------------------------------------------
  useEffect(() => {
    const m = mapRef.current;
    if (!ready || !m) return;
    m.getCanvas().style.cursor = mode === "view" ? "" : "crosshair";
    if (mode === "polygon") m.doubleClickZoom.disable(); else m.doubleClickZoom.enable();
    if (mode !== "polygon") { verts.current = []; drawSource(); }
  }, [mode, ready, drawSource]);

  useEffect(() => {
    if (mode !== "polygon") return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { verts.current = []; drawSource(); }
      if (e.key === "Backspace" && !(e.target instanceof HTMLInputElement)) { verts.current = verts.current.slice(0, -1); drawSource(); }
      if (e.key === "Enter" && verts.current.length >= 3) { const r = [...verts.current]; verts.current = []; drawSource(); cb.current.onPolygon?.(r); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [mode, drawSource]);

  // ---- data ---------------------------------------------------------------------------------------
  useEffect(() => {
    const m = mapRef.current;
    if (!ready || !m) return;
    (m.getSource("sites") as GeoJSONSource).setData(points ?? { type: "FeatureCollection", features: [] });
  }, [points, ready]);

  useEffect(() => {
    const m = mapRef.current;
    if (!ready || !m) return;
    m.setFilter("site-focus", ["==", ["get", "id"], focusId ?? -1]);
  }, [focusId, ready]);

  useEffect(() => {
    const m = mapRef.current;
    if (!ready || !m) return;
    (m.getSource("poly") as GeoJSONSource).setData(polygon ? { type: "Feature", properties: {}, geometry: polygon } : { type: "FeatureCollection", features: [] });
  }, [polygon, ready]);

  useEffect(() => {
    const m = mapRef.current;
    if (!ready || !m || !bounds) return;
    m.fitBounds([[bounds[0], bounds[1]], [bounds[2], bounds[3]]], { padding: 70, maxZoom: bounds[0] === bounds[2] ? 7 : 11, duration: 700 });
  }, [bounds, ready]);

  // ---- pin ------------------------------------------------------------------------------------------
  useEffect(() => {
    const m = mapRef.current, ml = mlRef.current;
    if (!ready || !m || !ml) return;
    if (!marker) { markerRef.current?.remove(); markerRef.current = null; return; }
    if (!markerRef.current) {
      const d = document.createElement("div");
      d.innerHTML = `<svg width="30" height="40" viewBox="0 0 30 40"><path d="M15 39C15 39 28 25.5 28 14.5 28 7 22.2 1 15 1S2 7 2 14.5C2 25.5 15 39 15 39Z" fill="#0e7c86" stroke="#fff" stroke-width="2.5"/><circle cx="15" cy="14.5" r="5" fill="#fff"/></svg>`;
      d.style.cursor = props.draggableMarker ? "grab" : "default";
      markerRef.current = new ml.Marker({ element: d, anchor: "bottom", draggable: !!props.draggableMarker }).setLngLat([marker.lon, marker.lat]).addTo(m);
      markerRef.current.on("dragend", () => { const p = markerRef.current!.getLngLat(); cb.current.onMarkerDrag?.(p.lng, p.lat); });
    } else {
      markerRef.current.setLngLat([marker.lon, marker.lat]);
    }
  }, [marker, ready, props.draggableMarker]);

  // ---- hazard overlay ----------------------------------------------------------------------------------
  useEffect(() => {
    const m = mapRef.current;
    if (!ready || !m) return;
    const remove = () => { if (m.getLayer("hz-overlay")) m.removeLayer("hz-overlay"); if (m.getSource("hz-overlay")) m.removeSource("hz-overlay"); };
    if (!overlay) { remove(); return; }
    let timer: ReturnType<typeof setTimeout>;
    const update = () => {
      const b = m.getBounds();
      const w = Math.max(-180, b.getWest()), e = Math.min(180, b.getEast()), s = Math.max(-84, b.getSouth()), n = Math.min(84, b.getNorth());
      const width = Math.min(1280, Math.round(m.getCanvas().clientWidth * 1.25));
      const url = api.overlayUrl(overlay.hazard, overlay.key, [w, s, e, n], width);
      const coords: [[number, number], [number, number], [number, number], [number, number]] = [[w, n], [e, n], [e, s], [w, s]];
      const src = m.getSource("hz-overlay") as ImageSource | undefined;
      if (src) src.updateImage({ url, coordinates: coords });
      else {
        m.addSource("hz-overlay", { type: "image", url, coordinates: coords });
        m.addLayer({ id: "hz-overlay", type: "raster", source: "hz-overlay", paint: { "raster-opacity": 0.85, "raster-fade-duration": 200, "raster-resampling": "nearest" } }, "area-fill");
      }
    };
    const debounced = () => { clearTimeout(timer); timer = setTimeout(update, 350); };
    remove();
    update();
    m.on("moveend", debounced);
    return () => { clearTimeout(timer); m.off("moveend", debounced); };
  }, [overlay?.hazard, overlay?.key, ready]); // eslint-disable-line react-hooks/exhaustive-deps

  return <div ref={el} className={cn("relative overflow-hidden rounded-xl border bg-muted", className)} role="application" aria-label={props.ariaLabel ?? "Map"} data-ready={ready} data-testid="map" />;
});
