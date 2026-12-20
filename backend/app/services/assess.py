"""Hazard metrics -> bands -> scores.  The formulae live in app.core.method; this wires them up."""
from __future__ import annotations

from shapely.geometry.base import BaseGeometry

from app.core import method as M
from app.services import hazards as H


def _hazard_block(hz: str, key: str, m: dict | None, vuln: float, baseline: dict | None) -> dict | None:
    if not m:
        return None
    metric = {k: m.get(k) for k in ("low", "mid", "high")}
    band, score = {}, {}
    for q in ("low", "mid", "high"):
        b = M.band_of(hz, metric[q])
        if hz == "drought":
            db = M.drought_band(m.get("drought_score"))
            b = max(x for x in (b, db) if x is not None) if (b is not None or db is not None) else None
        band[q] = b
        score[q] = M.site_score(b, vuln)
    # low / high = the spread across climate models (flood, heat, cyclone); water stress is a single median
    out = {
        "metric": metric, "band": band, "score": score, "level": M.to_level(score["mid"]),
        "vulnerability": vuln,
        "extra": {k: v for k, v in m.items() if k not in ("low", "mid", "high")},
    }
    if baseline and baseline["score"]["mid"] is not None and score["mid"] is not None:
        out["delta"] = round(score["mid"] - baseline["score"]["mid"], 2)
    else:
        out["delta"] = 0.0 if key == M.BASELINE else None
    return out


def build_result(raw: dict, asset_type: str) -> dict:
    asset = asset_type if asset_type in M.VULNERABILITY else M.DEFAULT_ASSET
    vul = M.VULNERABILITY[asset]
    keys: dict[str, dict] = {}
    coverage = {hz: False for hz in M.HAZARDS}
    base_blocks: dict[str, dict] = {}
    for key in M.KEYS:
        blocks = {}
        for hz in M.HAZARDS:
            blk = _hazard_block(hz, key, raw["hazards"][hz].get(key), vul[hz], base_blocks.get(hz))
            if blk:
                blocks[hz] = blk
                coverage[hz] = True
                if key == M.BASELINE:
                    base_blocks[hz] = blk
        if not blocks:
            continue
        ov = {q: M.overall_score({hz: b["score"][q] for hz, b in blocks.items()}) for q in ("low", "mid", "high")}
        base_ov = keys.get(M.BASELINE, {}).get("overall")
        keys[key] = {
            "hazards": blocks,
            "overall": {"score": ov, "level": M.to_level(ov["mid"]),
                        "delta": (round(ov["mid"] - base_ov["score"]["mid"], 2) if base_ov and ov["mid"] is not None else 0.0)},
        }
    return {"method_version": M.METHOD_VERSION, "asset_type": asset, "facts": raw["facts"], "coverage": coverage, "keys": keys}


def assess_geometry(geom: BaseGeometry, asset_type: str = M.DEFAULT_ASSET) -> dict:
    return build_result(H.lookup(geom), asset_type)


def assess_many(geoms: list[BaseGeometry], asset_types: list[str], progress=None) -> list[dict]:
    raws = H.lookup_many(geoms, progress=progress)
    return [build_result(r, a) for r, a in zip(raws, asset_types, strict=True)]
