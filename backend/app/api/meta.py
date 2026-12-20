from __future__ import annotations

from fastapi import APIRouter

from app.config import get_settings
from app.core import method as M
from app.services import hazards as H
from app.services.overlay import LEGEND

router = APIRouter()
S = get_settings()


@router.get("/health")
def health() -> dict:
    st = H.layer_status()
    return {"status": "ok", "app": S.app_name, "method_version": M.METHOD_VERSION, "layers_complete": all(v["complete"] for v in st.values())}


@router.get("/meta")
def meta() -> dict:
    return {
        "app": S.app_name, "method_version": M.METHOD_VERSION, "max_sites": S.max_sites,
        "keys": [{"key": k, "label": M.key_label(k), "scenario": None if k == M.BASELINE else k.split("_")[0],
                  "year": 2020 if k == M.BASELINE else int(k.split("_")[1])} for k in M.KEYS],
        "scenarios": M.SCENARIOS,
        "hazards": {h: {k: v for k, v in m.items() if k in ("label", "kind", "icon", "metric", "unit", "bands", "note")} for h, m in M.HAZARD_META.items()},
        "asset_types": M.ASSET_TYPES, "levels": M.LEVELS, "layers": H.layer_status(), "overlay_legends": LEGEND,
    }


@router.get("/methodology")
def methodology() -> dict:
    return {
        "method_version": M.METHOD_VERSION,
        "formula": {
            "band": "Hazard intensity at the site is cut into bands 1-5 using the fixed global thresholds below.",
            "vulnerability": "Vulnerability multiplier V (0.5-1.5) from the asset type x hazard table.",
            "score": "score = 1 + (band - 1) x V, kept between 1 and 5. The displayed level is the score rounded half-up.",
            "exposure": "Exposure E = the site's share of portfolio value (equal weights if no values are given); portfolio scores are E-weighted means.",
            "overall": f"overall = {M.OVERALL_MAX_WEIGHT} x worst hazard score + {round(1 - M.OVERALL_MAX_WEIGHT, 1)} x mean of the hazard scores.",
            "range": "low / middle / high = spread across the climate models in the layer (flood 3 GCMs, heat 3 GCMs, cyclone 3 GCM-driven sets). Water stress is a median of 5 GCMs (no spread).",
            "change": "Change from baseline = score(scenario, year) - score(baseline).",
            "vulnerable": f"A site counts as vulnerable to a hazard when its level is {M.HIGH_RISK_MIN} or 5.",
        },
        "hazards": M.HAZARD_META, "asset_types": M.ASSET_TYPES, "vulnerability": M.VULNERABILITY,
        "ifrs_s2": M.IFRS_S2, "data_sources": M.DATA_SOURCES, "limitations": M.KNOWN_LIMITATIONS,
        "levels": M.LEVELS, "overall_weight": M.OVERALL_MAX_WEIGHT,
    }
