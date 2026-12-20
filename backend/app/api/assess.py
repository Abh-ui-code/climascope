from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from shapely.geometry import Point

from app.api.deps import current_user
from app.core import method as M
from app.schemas import AssessRequest, GeocodeRequest
from app.services import assess as A
from app.services import geocode as G
from app.services.geometry import GeometryError, area_km2, parse_geojson, to_geojson

router = APIRouter(dependencies=[Depends(current_user)])


@router.post("/assess")
def assess(req: AssessRequest) -> dict:
    """Score one place immediately - a point (lat/lon) or a polygon (GeoJSON). Nothing is stored."""
    try:
        if req.geometry:
            geom = parse_geojson(req.geometry)
        elif req.lat is not None and req.lon is not None:
            geom = Point(req.lon, req.lat)
        else:
            raise HTTPException(422, "Send either a GeoJSON geometry or lat + lon")
    except GeometryError as e:
        raise HTTPException(422, str(e)) from e
    asset = M.normalise_asset(req.asset_type) or M.DEFAULT_ASSET
    result = A.assess_geometry(geom, asset)
    c = geom.centroid
    result["geometry"] = to_geojson(geom)
    result["location"] = {"lat": round(c.y, 5), "lon": round(c.x, 5), "kind": geom.geom_type,
                          "area_km2": None if isinstance(geom, Point) else round(area_km2(geom), 2)}
    return result


@router.post("/geocode")
def geocode(req: GeocodeRequest) -> dict:
    hit = G.geocode(req.query)
    if not hit:
        return {"found": False, "candidates": G.search(req.query)}
    return {"found": True, "lat": hit.lat, "lon": hit.lon, "label": hit.label, "precision": hit.precision,
            "source": hit.source, "confidence": hit.confidence}


@router.get("/places")
def places(q: str) -> list[dict]:
    return [{"label": h.label, "lat": h.lat, "lon": h.lon} for h in G.search(q)]
