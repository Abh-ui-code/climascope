from __future__ import annotations

from fastapi import APIRouter, HTTPException, Query
from fastapi.responses import Response

from app.core.method import KEYS
from app.services import overlay

router = APIRouter()


@router.get("/layers/{hazard}/overlay.png")
def overlay_png(hazard: str, key: str = "baseline", bbox: str = Query(..., description="west,south,east,north"), width: int = 768) -> Response:
    if key not in KEYS:
        raise HTTPException(404, "Unknown scenario/time key")
    try:
        w, s, e, n = (float(x) for x in bbox.split(","))
        png = overlay.render(hazard, key, (w, s, e, n), width)
    except (ValueError, FileNotFoundError) as exc:
        raise HTTPException(404, f"Overlay not available: {exc}") from exc
    return Response(png, media_type="image/png", headers={"Cache-Control": "public, max-age=3600"})
