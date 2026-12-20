"""Parse an uploaded CSV / Excel / GeoJSON of sites into Site rows, geocoding where needed."""
from __future__ import annotations

import io
import json
import re
from dataclasses import dataclass, field

import pandas as pd
from shapely.geometry import Point

from app.config import get_settings
from app.core import method as M
from app.models import Site
from app.services import geocode as G
from app.services.geometry import GeometryError, parse_geojson, to_geojson

S = get_settings()

ALIASES = {
    "name": ["name", "site", "site name", "asset", "asset name", "facility", "location name", "title"],
    "address": ["address", "full address", "street address", "location", "street"],
    "city": ["city", "town"],
    "region": ["state", "region", "province", "county"],
    "country": ["country", "nation", "country name"],
    "lat": ["lat", "latitude", "y", "lat_deg"],
    "lon": ["lon", "lng", "long", "longitude", "x", "lon_deg"],
    "asset_type": ["asset type", "asset_type", "type", "category", "facility type", "site type", "use"],
    "value": ["value", "asset value", "book value", "revenue", "revenue share", "amount", "replacement value"],
    "geometry": ["geometry", "geojson", "polygon", "boundary", "footprint"],
}


class IngestError(ValueError):
    pass


@dataclass
class Parsed:
    sites: list[Site] = field(default_factory=list)
    issues: list[dict] = field(default_factory=list)
    stats: dict = field(default_factory=dict)


def _norm_col(c: str) -> str:
    return re.sub(r"\s+", " ", str(c).strip().lower().replace("_", " "))


def _map_columns(cols: list[str]) -> dict[str, str]:
    norm = {_norm_col(c): c for c in cols}
    out = {}
    for canon, names in ALIASES.items():
        for n in names:
            if _norm_col(n) in norm:
                out[canon] = norm[_norm_col(n)]
                break
    return out


def _num(x) -> float | None:
    if x is None or (isinstance(x, float) and x != x) or str(x).strip() == "":
        return None
    try:
        return float(re.sub(r"[,\s$€£₹]", "", str(x)))
    except ValueError:
        return None


def _read_table(filename: str, data: bytes) -> pd.DataFrame:
    low = filename.lower()
    try:
        if low.endswith((".xlsx", ".xlsm")):
            return pd.read_excel(io.BytesIO(data), dtype=object)
        if low.endswith(".csv") or low.endswith(".txt"):
            for enc in ("utf-8-sig", "latin-1"):
                try:
                    return pd.read_csv(io.BytesIO(data), dtype=object, encoding=enc, sep=None, engine="python")
                except UnicodeDecodeError:
                    continue
    except Exception as e:  # noqa: BLE001
        raise IngestError(f"Could not read the file: {e}") from e
    raise IngestError("Unsupported file type. Upload a .csv, .xlsx or .geojson file.")


def _from_geojson(data: bytes) -> pd.DataFrame:
    try:
        obj = json.loads(data)
    except Exception as e:  # noqa: BLE001
        raise IngestError(f"Not valid JSON: {e}") from e
    feats = obj.get("features") if obj.get("type") == "FeatureCollection" else [obj] if obj.get("type") == "Feature" else None
    if not feats:
        raise IngestError("GeoJSON must be a FeatureCollection (or a Feature)")
    rows = []
    for f in feats:
        props = dict(f.get("properties") or {})
        props["geometry"] = json.dumps(f.get("geometry"))
        rows.append(props)
    return pd.DataFrame(rows, dtype=object)


def parse_upload(filename: str, data: bytes) -> Parsed:
    if len(data) > S.max_upload_mb * 1_000_000:
        raise IngestError(f"File is larger than {S.max_upload_mb} MB")
    df = _from_geojson(data) if filename.lower().endswith((".geojson", ".json")) else _read_table(filename, data)
    df = df.dropna(how="all")
    if df.empty:
        raise IngestError("The file has no rows")
    if len(df) > S.max_sites:
        raise IngestError(f"The file has {len(df):,} rows; the limit is {S.max_sites:,} sites per portfolio")
    cm = _map_columns(list(df.columns))
    if not any(k in cm for k in ("lat", "address", "city", "geometry", "name")) or (
        "lat" in cm) != ("lon" in cm):
        raise IngestError("Could not find location columns. Include latitude + longitude, or an address / city column.")

    out = Parsed()
    counts = {"input": 0, "gazetteer": 0, "nominatim": 0, "needs_review": 0, "polygons": 0, "asset_defaulted": 0}
    for i, row in enumerate(df.to_dict("records"), start=1):
        rn = i + 1  # spreadsheet row number (header = 1)

        def g(k, row=row):
            c = cm.get(k)
            v = row.get(c) if c else None
            return None if v is None or (isinstance(v, float) and v != v) or str(v).strip() == "" else v

        name = str(g("name") or f"Site {i}").strip()[:200]
        addr_parts = [g("address"), g("city"), g("region"), g("country")]
        address = ", ".join(str(p).strip() for p in addr_parts if p) or None
        asset = M.normalise_asset(g("asset_type"))
        if g("asset_type") and not asset:
            out.issues.append({"row": rn, "level": "warning", "message": f"Unknown asset type '{g('asset_type')}': using office"})
        if not asset:
            asset = M.DEFAULT_ASSET
            counts["asset_defaulted"] += 1
        value = _num(g("value"))
        if g("value") and value is None:
            out.issues.append({"row": rn, "level": "warning", "message": f"Value '{g('value')}' is not a number: ignored"})
        if value is not None and value < 0:
            out.issues.append({"row": rn, "level": "warning", "message": "Negative value: ignored"})
            value = None

        site = Site(row_num=rn, name=name, address=address, asset_type=asset, value=value, country=g("country") and str(g("country"))[:80])
        # --- location: polygon > lat/lon > address -----------------------------------------------------
        geom = g("geometry")
        lat, lon = _num(g("lat")), _num(g("lon"))
        if geom:
            try:
                shp = parse_geojson(json.loads(geom) if isinstance(geom, str) else geom)
                c = shp.centroid
                site.lat, site.lon, site.geo_source, site.geo_precision = c.y, c.x, "input", "exact"
                if not isinstance(shp, Point):
                    site.geometry = to_geojson(shp)
                    counts["polygons"] += 1
                counts["input"] += 1
            except (GeometryError, json.JSONDecodeError) as e:
                out.issues.append({"row": rn, "level": "error", "message": f"Geometry: {e}"})
                site.geo_status, site.geo_note = "failed", str(e)[:230]
        elif lat is not None and lon is not None:
            if -90 <= lat <= 90 and -180 <= lon <= 180:
                site.lat, site.lon, site.geo_source, site.geo_precision = lat, lon, "input", "exact"
                counts["input"] += 1
                if lat == 0 and lon == 0:
                    site.geo_status, site.geo_note = "needs_review", "Coordinates are 0, 0: probably missing"
            else:
                swapped = -90 <= lon <= 90 and -180 <= lat <= 180
                msg = "Latitude/longitude out of range" + (" (looks swapped)" if swapped else "")
                out.issues.append({"row": rn, "level": "error", "message": msg})
                site.geo_status, site.geo_note = "failed", msg
        elif address:
            hit = G.geocode(address)
            if hit:
                site.lat, site.lon, site.geo_source, site.geo_precision = hit.lat, hit.lon, hit.source, hit.precision
                site.geo_note = f"Matched to {hit.label}" + (" (city centre, check the pin)" if hit.precision == "city" else "")
                site.geo_status = "needs_review" if hit.confidence < 0.7 else "ok"
                counts[hit.source] += 1
            else:
                site.geo_status, site.geo_note = "failed", "Address not found: place it on the map"
                out.issues.append({"row": rn, "level": "error", "message": f"Could not geocode '{address}'"})
        else:
            site.geo_status, site.geo_note = "failed", "No location given"
            out.issues.append({"row": rn, "level": "error", "message": "No coordinates or address"})
        if site.geo_status != "ok":
            counts["needs_review"] += 1
        out.sites.append(site)
    out.stats = {"rows": len(df), "columns_mapped": cm, **counts}
    return out


TEMPLATE_ROWS = [
    ["Mumbai Plant", "Andheri East, Mumbai, India", 19.1136, 72.8697, "factory", 12000000],
    ["Rotterdam Logistics Hub", "Rotterdam, Netherlands", 51.9244, 4.4777, "warehouse", 8500000],
    ["Head Office", "Singapore", "", "", "office", 5200000],
    ["Chennai Data Centre", "Chennai, India", 13.0827, 80.2707, "data_centre", 20000000],
]
TEMPLATE_COLS = ["name", "address", "latitude", "longitude", "asset_type", "value"]
