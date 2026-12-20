"""Portfolio roll-ups: weighted scores, 'vulnerable' shares, by country / asset type / hazard."""
from __future__ import annotations

import pandas as pd
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.core import method as M
from app.models import Score, Site


def exposure_weights(sites: list[Site]) -> dict[int, float]:
    """Exposure E: share of portfolio value (0..1). Sites without a value get the mean of those with one;
    if no site has a value every site weighs the same."""
    vals = [s.value for s in sites if s.value and s.value > 0]
    if not vals:
        w = {s.id: 1.0 for s in sites}
    else:
        mean = sum(vals) / len(vals)
        w = {s.id: (s.value if s.value and s.value > 0 else mean) for s in sites}
    tot = sum(w.values()) or 1.0
    return {k: v / tot for k, v in w.items()}


def frame(db: Session, portfolio_id: str) -> tuple[pd.DataFrame, pd.DataFrame]:
    sites = db.scalars(select(Site).where(Site.portfolio_id == portfolio_id)).all()
    w = exposure_weights(list(sites))
    sdf = pd.DataFrame([{
        "site_id": s.id, "name": s.name, "country": s.country or "Unknown", "asset_type": s.asset_type, "value": s.value,
        "weight": w[s.id], "assessed": s.result is not None, "geo_status": s.geo_status,
    } for s in sites])
    rows = db.execute(select(Score.site_id, Score.key, Score.hazard, Score.score, Score.score_low, Score.score_high, Score.level, Score.metric)
                      .where(Score.portfolio_id == portfolio_id)).all()
    cdf = pd.DataFrame(rows, columns=["site_id", "key", "hazard", "score", "score_low", "score_high", "level", "metric"])
    return sdf, cdf


def _wavg(df: pd.DataFrame, col: str = "score") -> float | None:
    d = df.dropna(subset=[col])
    if d.empty or d.weight.sum() == 0:
        return None
    return float((d[col] * d.weight).sum() / d.weight.sum())


def summary(db: Session, portfolio_id: str, key: str) -> dict:
    sdf, cdf = frame(db, portfolio_id)
    n_sites, n_assessed = len(sdf), int(sdf.assessed.sum()) if len(sdf) else 0
    out: dict = {"key": key, "key_label": M.key_label(key), "sites": n_sites, "assessed": n_assessed}
    if cdf.empty:
        return {**out, "empty": True}
    m = cdf.merge(sdf, on="site_id")
    cur = m[m.key == key]
    tot_value = float(sdf.value.fillna(0).sum())
    out["total_value"] = tot_value if tot_value > 0 else None
    total_w = float(sdf[sdf.assessed].weight.sum()) or 1.0

    def vuln_stats(df: pd.DataFrame) -> dict:
        v = df[df.level >= M.HIGH_RISK_MIN]
        return {"count": int(v.site_id.nunique()), "share_sites": float(v.site_id.nunique() / max(df.site_id.nunique(), 1)),
                "share_value": float(v.weight.sum() / max(df.weight.sum(), 1e-9))}

    hz_rows = []
    for hz in M.HAZARDS:
        d = cur[cur.hazard == hz]
        if d.empty:
            continue
        base = m[(m.key == M.BASELINE) & (m.hazard == hz)]
        avg, bavg = _wavg(d), _wavg(base)
        hz_rows.append({"hazard": hz, "label": M.HAZARD_META[hz]["label"], "kind": M.HAZARD_META[hz]["kind"],
                        "avg_score": avg, "delta": (avg - bavg) if (avg is not None and bavg is not None) else None,
                        "distribution": {str(i): int((d.level == i).sum()) for i in range(1, 6)},
                        "vulnerable": vuln_stats(d)})
    out["hazards"] = hz_rows

    ov = cur[cur.hazard == "overall"]
    base_ov = m[(m.key == M.BASELINE) & (m.hazard == "overall")]
    out["overall"] = {"avg_score": _wavg(ov), "delta": (_wavg(ov) - _wavg(base_ov)) if len(base_ov) and len(ov) else None,
                      "distribution": {str(i): int((ov.level == i).sum()) for i in range(1, 6)}}
    # "any hazard" vulnerable: a site counts once if any hazard is 4 or 5
    anyv = cur[cur.hazard.isin(M.HAZARDS)].groupby("site_id").agg(level=("level", "max"), weight=("weight", "first")).reset_index()
    out["any_vulnerable"] = {"count": int((anyv.level >= M.HIGH_RISK_MIN).sum()),
                             "share_sites": float((anyv.level >= M.HIGH_RISK_MIN).mean()) if len(anyv) else 0.0,
                             "share_value": float(anyv[anyv.level >= M.HIGH_RISK_MIN].weight.sum() / max(anyv.weight.sum(), 1e-9))}
    # trend across all scenario/time points (for the comparison chart)
    trend = {}
    for k in M.KEYS:
        for hz in ["overall", *M.HAZARDS]:
            d = m[(m.key == k) & (m.hazard == hz)]
            if not d.empty:
                trend.setdefault(hz, {})[k] = {"score": _wavg(d), "low": _wavg(d, "score_low"), "high": _wavg(d, "score_high"),
                                              "vulnerable_share_sites": vuln_stats(d)["share_sites"]}
    out["trend"] = trend

    def group(col: str) -> list[dict]:
        rows = []
        for name, g in cur.groupby(col):
            sites_g = g.site_id.nunique()
            o = g[g.hazard == "overall"]
            row = {"name": str(name), "sites": int(sites_g), "value_share": float(g.drop_duplicates("site_id").weight.sum() / total_w),
                   "overall": _wavg(o), "hazards": {}}
            for hz in M.HAZARDS:
                hd = g[g.hazard == hz]
                if not hd.empty:
                    row["hazards"][hz] = _wavg(hd)
            rows.append(row)
        return sorted(rows, key=lambda r: -(r["overall"] or 0))

    out["by_country"] = group("country")[:25]
    out["by_asset_type"] = group("asset_type")
    out["needs_review"] = int((sdf.geo_status != "ok").sum())
    return out
