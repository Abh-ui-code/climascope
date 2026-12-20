"""GeoJSON in, validated shapely geometry out."""
from __future__ import annotations

import math

from shapely.geometry import MultiPolygon, Point, Polygon, shape
from shapely.geometry.base import BaseGeometry
from shapely.validation import make_valid

MAX_AREA_KM2 = 50_000


class GeometryError(ValueError):
    pass


def area_km2(g: BaseGeometry) -> float:
    c = g.centroid
    return g.area * (111.32 ** 2) * math.cos(math.radians(c.y))


def parse_geojson(obj: dict) -> BaseGeometry:
    if not isinstance(obj, dict):
        raise GeometryError("Geometry must be a GeoJSON object")
    if obj.get("type") == "Feature":
        obj = obj.get("geometry") or {}
    if obj.get("type") == "FeatureCollection":
        feats = obj.get("features") or []
        if len(feats) != 1:
            raise GeometryError("Send exactly one feature")
        obj = feats[0].get("geometry") or {}
    if obj.get("type") not in ("Point", "Polygon", "MultiPolygon"):
        raise GeometryError("Only Point, Polygon and MultiPolygon are supported")
    try:
        g = shape(obj)
    except Exception as e:  # noqa: BLE001
        raise GeometryError(f"Invalid GeoJSON geometry: {e}") from e
    if g.is_empty:
        raise GeometryError("Geometry is empty")
    minx, miny, maxx, maxy = g.bounds
    if not (minx >= -180 and maxx <= 180 and miny >= -90 and maxy <= 90):
        raise GeometryError("Coordinates must be [longitude, latitude] within -180..180 / -90..90")
    if isinstance(g, Point):
        return g
    if not g.is_valid:
        g = make_valid(g)
        polys = [p for p in getattr(g, "geoms", [g]) if isinstance(p, (Polygon, MultiPolygon)) and not p.is_empty]
        if not polys:
            raise GeometryError("Polygon is invalid (self-intersecting or degenerate)")
        g = polys[0] if len(polys) == 1 else MultiPolygon([q for p in polys for q in getattr(p, "geoms", [p])])
    if area_km2(g) > MAX_AREA_KM2:
        raise GeometryError(f"Polygon is too large ({area_km2(g):,.0f} km²; limit {MAX_AREA_KM2:,} km²)")
    return g


def to_geojson(g: BaseGeometry) -> dict:
    from shapely.geometry import mapping
    return mapping(g)
