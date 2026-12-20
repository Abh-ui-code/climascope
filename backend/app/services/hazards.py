"""Hazard lookup: turn a point or polygon into hazard metrics, from the precomputed layers.

No external calls and no heavy compute at request time: flood is a windowed read of a cloud-friendly
GeoTIFF, heat/cyclone grids live in memory (a few MB), water stress is a spatial-index lookup.
"""
from __future__ import annotations

import threading
from functools import lru_cache
from pathlib import Path

import numpy as np
import rasterio
from rasterio import features
from rasterio.enums import Resampling
from rasterio.windows import Window, from_bounds
from shapely.geometry import Point, box
from shapely.geometry.base import BaseGeometry

from app.config import get_settings
from app.core.method import KEYS

S = get_settings()
LAYERS = S.layers_dir
MAX_POLY_PIXELS = 2048  # polygons wider than this many ~1 km cells are read decimated

FUT_COL = {  # layer key -> Aqueduct future water-stress column prefix (bau = SSP3-RCP7.0 proxy, pes = SSP5-8.5)
    "ssp245_2030": "bau30", "ssp245_2050": "bau50", "ssp585_2030": "pes30", "ssp585_2050": "pes50",
}


def _f(x) -> float | None:
    if x is None:
        return None
    x = float(x)
    return None if x != x else round(x, 4)


# --------------------------------------------------------------------------------- in-memory grids
class Grid:
    """A small global raster held in memory (heat, cyclone)."""

    def __init__(self, path: Path):
        with rasterio.open(path) as ds:
            self.a = ds.read().astype(np.float32)  # (bands, rows, cols)
            self.tf = ds.transform
            self.nodata = ds.nodata
        self.rows, self.cols = self.a.shape[1:]

    def _rc(self, lon: float, lat: float) -> tuple[int, int]:
        c = int((lon - self.tf.c) / self.tf.a)
        r = int((lat - self.tf.f) / self.tf.e)
        return min(max(r, 0), self.rows - 1), c % self.cols

    def point(self, lon: float, lat: float, reach: int = 2) -> np.ndarray | None:
        """Cell value for every band; if that cell is empty (e.g. ocean) take the nearest valid cell."""
        r, c = self._rc(lon, lat)
        v = self.a[:, r, c]
        if not np.isnan(v[0]):
            return v
        best, bd = None, 1e9
        for dr in range(-reach, reach + 1):
            for dc in range(-reach, reach + 1):
                rr, cc = r + dr, (c + dc) % self.cols
                if 0 <= rr < self.rows and not np.isnan(self.a[0, rr, cc]) and dr * dr + dc * dc < bd:
                    best, bd = self.a[:, rr, cc], dr * dr + dc * dc
        return best

    def polygon(self, geom: BaseGeometry, stat: str) -> np.ndarray | None:
        minx, miny, maxx, maxy = geom.bounds
        r0, c0 = self._rc(minx, maxy)
        r1, c1 = self._rc(maxx, miny)
        if c1 < c0 or (c1 - c0) > self.cols // 2:  # crosses the antimeridian or is huge
            return self.point(*geom.centroid.coords[0])
        win = self.a[:, r0:r1 + 1, c0:c1 + 1]
        tf = rasterio.transform.Affine(self.tf.a, 0, self.tf.c + c0 * self.tf.a, 0, self.tf.e, self.tf.f + r0 * self.tf.e)
        mask = features.geometry_mask([geom], win.shape[1:], tf, all_touched=True, invert=True)
        vals = win[:, mask]
        if vals.shape[1] == 0 or np.all(np.isnan(vals[0])):
            return self.point(*geom.centroid.coords[0])
        fn = np.nanmax if stat == "max" else np.nanmean
        with np.errstate(all="ignore"):
            return fn(vals, axis=1)


@lru_cache(maxsize=32)
def grid(name: str) -> Grid | None:
    p = LAYERS / name
    return Grid(p) if p.exists() else None


# --------------------------------------------------------------------------------- flood (big raster)
_flood_lock = threading.Lock()


def flood_point_batch(key: str, lons: np.ndarray, lats: np.ndarray, cells: int) -> np.ndarray | None:
    """(n, 4) cm: river low/mid/high, coastal - worst cell in a (2*cells+1)^2 window around each point."""
    p = LAYERS / f"flood_{key}.tif"
    if not p.exists():
        return None
    out = np.zeros((len(lons), 4), np.float32)
    with rasterio.open(p) as ds:
        for i, (lo, la) in enumerate(zip(lons, lats, strict=True)):
            r, c = ds.index(lo, la)
            r0, c0 = max(r - cells, 0), max(c - cells, 0)
            r1, c1 = min(r + cells + 1, ds.height), min(c + cells + 1, ds.width)
            if r1 <= r0 or c1 <= c0:
                continue
            out[i] = ds.read(window=Window(c0, r0, c1 - c0, r1 - r0)).reshape(4, -1).max(1)
    return out


def flood_polygon(key: str, geom: BaseGeometry, cells: int) -> np.ndarray | None:
    p = LAYERS / f"flood_{key}.tif"
    if not p.exists():
        return None
    with rasterio.open(p) as ds:
        minx, miny, maxx, maxy = geom.bounds
        win = from_bounds(minx, miny, maxx, maxy, ds.transform)
        r0, c0 = int(np.floor(win.row_off)), int(np.floor(win.col_off))
        r1, c1 = int(np.ceil(win.row_off + win.height)), int(np.ceil(win.col_off + win.width))
        r0, c0, r1, c1 = max(r0, 0), max(c0, 0), min(r1, ds.height), min(c1, ds.width)
        if r1 <= r0 or c1 <= c0:
            return None
        w = Window(c0, r0, c1 - c0, r1 - r0)
        scale = max(1.0, max(w.width, w.height) / MAX_POLY_PIXELS)  # huge footprints are read decimated
        shape = (int(max(1, w.height / scale)), int(max(1, w.width / scale)))
        data = ds.read(window=w, out_shape=(4, *shape), resampling=Resampling.nearest)
        tf = ds.window_transform(w) * rasterio.Affine.scale(w.width / shape[1], w.height / shape[0])
        mask = features.geometry_mask([geom], shape, tf, all_touched=True, invert=True)
        if not mask.any():  # smaller than a cell: fall back to the point rule at the centroid
            c = geom.centroid
            return flood_point_batch(key, np.array([c.x]), np.array([c.y]), cells)[0]
        return data[:, mask].max(axis=1).astype(np.float32)


# --------------------------------------------------------------------------------- water stress basins
class Basins:
    def __init__(self):
        import geopandas as gpd
        self.gdf = gpd.read_file(LAYERS / "basins.gpkg", engine="pyogrio")
        self.sindex = self.gdf.sindex
        self.named = np.flatnonzero(self.gdf["name_0"].notna().to_numpy())
        import warnings
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")  # degrees^2 is fine: only used to prefer the smaller of two overlapping units
            self.area = self.gdf.geometry.area.to_numpy()

    def _row(self, i: int, geom_weight: float = 1.0) -> dict:
        r = self.gdf.iloc[i]
        return {k: (None if (isinstance(v, float) and v != v) else v) for k, v in r.drop("geometry").items()}

    def _with_country(self, row: dict, geom: BaseGeometry) -> dict:
        """Some units (coastal, multi-country) carry no country: borrow it from the nearest named unit."""
        if row.get("name_0"):
            return row
        pt = geom if isinstance(geom, Point) else geom.centroid
        import warnings
        with warnings.catch_warnings():
            warnings.simplefilter("ignore")  # degree distances are fine for a 0.5 degree nearest-neighbour check
            d = self.gdf.geometry.iloc[self.named].distance(pt)
        if len(d) and float(d.min()) < 0.5:
            near = self.gdf.iloc[int(self.named[int(np.argmin(d.to_numpy()))])]
            row = {**row, "gid_0": near["gid_0"], "name_0": near["name_0"], "name_1": row.get("name_1") or near["name_1"]}
        return row

    def lookup(self, geom: BaseGeometry) -> list[tuple[dict, float]]:
        """[(attributes, weight)] for the basin(s) a point sits in, or that a polygon overlaps (area-weighted)."""
        if isinstance(geom, Point):
            idx = self.sindex.query(geom, predicate="intersects")
            if len(idx):
                i = int(idx[np.argmin(self.area[idx])])
                return [(self._with_country(self._row(i), geom), 1.0)]
            near = self.sindex.nearest(geom, max_distance=0.3, return_all=False)
            if near.shape[1]:
                return [(self._with_country(self._row(int(near[1][0])), geom), 1.0)]
            return []
        idx = self.sindex.query(geom, predicate="intersects")
        if not len(idx):
            return self.lookup(geom.centroid)
        w = np.array([geom.intersection(self.gdf.geometry.iloc[i]).area for i in idx])
        if w.sum() <= 0:
            return self.lookup(geom.centroid)
        return [(self._with_country(self._row(int(i)), geom), float(x / w.sum())) for i, x in zip(idx, w, strict=True) if x > 0]


@lru_cache(maxsize=1)
def basins() -> Basins | None:
    return Basins() if (LAYERS / "basins.gpkg").exists() else None


# --------------------------------------------------------------------------------- observed storms
class Ibtracs:
    def __init__(self):
        d = np.load(LAYERS / "ibtracs_points.npz")
        self.sid, self.wind, self.years = d["sid"], d["wind"], d["years"]
        la, lo = np.radians(d["lat"]), np.radians(d["lon"])
        self.xyz = np.c_[np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)]
        from scipy.spatial import cKDTree
        self.tree = cKDTree(self.xyz)

    def near(self, lon: float, lat: float, km: float = 150.0) -> dict:
        la, lo = np.radians(lat), np.radians(lon)
        q = np.array([np.cos(la) * np.cos(lo), np.cos(la) * np.sin(lo), np.sin(la)])
        idx = self.tree.query_ball_point(q, r=km / 6371.0)
        if not idx:
            return {"storms": 0, "max_wind_ms": None, "years": [int(self.years[0]), int(self.years[1])], "radius_km": km}
        return {"storms": int(len(np.unique(self.sid[idx]))), "max_wind_ms": round(float(self.wind[idx].max()), 1),
                "years": [int(self.years[0]), int(self.years[1])], "radius_km": km}


@lru_cache(maxsize=1)
def ibtracs() -> Ibtracs | None:
    return Ibtracs() if (LAYERS / "ibtracs_points.npz").exists() else None


# --------------------------------------------------------------------------------- public API
def layer_status() -> dict[str, dict]:
    """Which hazard layers are built - drives the 'data coverage' panel and graceful degradation."""
    st = {}
    for hz, pat in {"flood": "flood_{}.tif", "heat": "heat_{}.tif", "cyclone": "cyclone_{}.tif"}.items():
        built = [k for k in KEYS if (LAYERS / pat.format(k)).exists()]
        st[hz] = {"built": built, "complete": len(built) == len(KEYS)}
    ok = (LAYERS / "basins.gpkg").exists()
    st["drought"] = {"built": KEYS if ok else [], "complete": ok}
    return st


def lookup(geom: BaseGeometry, keys: list[str] | None = None) -> dict:
    """Hazard metrics for one site.  Returns {"hazards": {hz: {key: {...}}}, "facts": {...}}."""
    return lookup_many([geom], keys)[0]


def lookup_many(geoms: list[BaseGeometry], keys: list[str] | None = None, progress=None) -> list[dict]:
    keys = keys or KEYS
    n = len(geoms)
    out: list[dict] = [{"hazards": {h: {} for h in ("flood", "heat", "cyclone", "drought")}, "facts": {}} for _ in range(n)]
    cells = S.flood_search_cells
    pts = [i for i, g in enumerate(geoms) if isinstance(g, Point)]
    lon = np.array([geoms[i].x for i in pts]); lat = np.array([geoms[i].y for i in pts])

    # flood ---------------------------------------------------------------------------
    for ki, key in enumerate(keys):
        if pts:
            arr = flood_point_batch(key, lon, lat, cells)
            if arr is not None:
                for j, i in enumerate(pts):
                    out[i]["hazards"]["flood"][key] = _flood_metric(arr[j])
        for i, g in enumerate(geoms):
            if not isinstance(g, Point):
                a = flood_polygon(key, g, cells)
                if a is not None:
                    out[i]["hazards"]["flood"][key] = _flood_metric(a)
        if progress:
            progress(0.15 + 0.35 * (ki + 1) / len(keys))

    # heat + cyclone (in-memory grids) ---------------------------------------------------------
    for key in keys:
        gh, gc = grid(f"heat_{key}.tif"), grid(f"cyclone_{key}.tif")
        for i, g in enumerate(geoms):
            pt = g.centroid
            if gh:
                v = gh.point(pt.x, pt.y) if isinstance(g, Point) else gh.polygon(g, "mean")
                if v is not None:
                    out[i]["hazards"]["heat"][key] = {"low": _f(v[0]), "mid": _f(v[1]), "high": _f(v[2]), "tmax_c": _f(v[3]), "days40": _f(v[4])}
            if gc:
                v = gc.point(pt.x, pt.y) if isinstance(g, Point) else gc.polygon(g, "max")
                if v is not None:
                    out[i]["hazards"]["cyclone"][key] = {"low": _f(v[0]), "mid": _f(v[1]), "high": _f(v[2])}
    if progress:
        progress(0.7)

    # water stress / drought, observed storms ------------------------------------------------------
    b, ib = basins(), ibtracs()
    for i, g in enumerate(geoms):
        c = g.centroid
        if ib:
            out[i]["facts"]["observed_storms"] = ib.near(c.x, c.y)
        if not b:
            continue
        hits = b.lookup(g)
        if not hits:
            continue
        top = max(hits, key=lambda h: h[1])[0]
        out[i]["facts"].update({"country": top.get("name_0"), "country_code": top.get("gid_0"), "region": top.get("name_1"),
                                "basin_id": int(top["pfaf_id"]) if top.get("pfaf_id") is not None else None})

        def wmean(col, hits=hits):
            vals = [(h[0].get(col), h[1]) for h in hits if h[0].get(col) is not None]
            tw = sum(w for _, w in vals)
            return sum(v * w for v, w in vals) / tw if tw else None

        drr = wmean("drr_score")
        for key in keys:
            col = "bws_raw" if key == "baseline" else f"{FUT_COL[key]}_ws_x_r"
            ws = wmean(col)
            out[i]["hazards"]["drought"][key] = {"low": _f(ws), "mid": _f(ws), "high": _f(ws), "drought_score": _f(drr),
                                                 "label": top.get("bws_label") if key == "baseline" else None}
    if progress:
        progress(0.9)
    return out


def _flood_metric(a: np.ndarray) -> dict:
    """cm -> metres; flood depth = worse of river and coastal, per low/mid/high model."""
    river_lo, river_mid, river_hi, coast = (float(x) / 100.0 for x in a)
    return {"low": _f(max(river_lo, coast)), "mid": _f(max(river_mid, coast)), "high": _f(max(river_hi, coast)),
            "river_m": _f(river_mid), "coastal_m": _f(coast)}


def bbox_geom(w: float, s: float, e: float, n: float) -> BaseGeometry:
    return box(w, s, e, n)
