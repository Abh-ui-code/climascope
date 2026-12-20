"""Assessment runner: scores every site of a portfolio in the background and stores the results."""
from __future__ import annotations

import logging
import threading
from datetime import UTC, datetime

from shapely.geometry import Point
from sqlalchemy import delete, select
from sqlalchemy.orm import Session

from app.core import method as M
from app.db import SessionLocal
from app.models import Portfolio, Score, Site
from app.services import assess as A
from app.services.geometry import parse_geojson

log = logging.getLogger("climascope.runner")
CHUNK = 250
_running: set[str] = set()
_lock = threading.Lock()


def site_geometry(s: Site):
    if s.geometry:
        return parse_geojson(s.geometry)
    return Point(s.lon, s.lat)


def score_rows(site: Site, result: dict) -> list[Score]:
    rows = []
    for key, blk in result["keys"].items():
        for hz, b in blk["hazards"].items():
            rows.append(Score(site_id=site.id, portfolio_id=site.portfolio_id, key=key, hazard=hz, score=b["score"]["mid"],
                              score_low=b["score"]["low"], score_high=b["score"]["high"], level=b["level"], metric=b["metric"]["mid"]))
        o = blk["overall"]
        rows.append(Score(site_id=site.id, portfolio_id=site.portfolio_id, key=key, hazard="overall", score=o["score"]["mid"],
                          score_low=o["score"]["low"], score_high=o["score"]["high"], level=o["level"], metric=None))
    return rows


def apply_result(db: Session, site: Site, result: dict) -> None:
    db.execute(delete(Score).where(Score.site_id == site.id))
    site.result = result
    facts = result.get("facts", {})
    if facts.get("country"):
        site.country = facts["country"]
    if facts.get("region"):
        site.region = facts["region"]
    db.add_all(score_rows(site, result))


def assess_one(db: Session, site: Site) -> None:
    """Re-score a single site now (used after the user moves a pin or changes the asset type)."""
    result = A.assess_geometry(site_geometry(site), site.asset_type)
    apply_result(db, site, result)


def is_running(pid: str) -> bool:
    return pid in _running


def start(pid: str) -> bool:
    with _lock:
        if pid in _running:
            return False
        _running.add(pid)
    threading.Thread(target=_run, args=(pid,), daemon=True, name=f"assess-{pid}").start()
    return True


def _run(pid: str) -> None:
    db = SessionLocal()
    try:
        pf = db.get(Portfolio, pid)
        pf.status, pf.progress, pf.error = "assessing", 0.0, None
        db.commit()
        sites = db.scalars(select(Site).where(Site.portfolio_id == pid, Site.lat.is_not(None), Site.geo_status != "failed")
                           .order_by(Site.id)).all()
        if not sites:
            raise ValueError("No site has a valid location yet")
        db.execute(delete(Score).where(Score.portfolio_id == pid))
        db.commit()
        done = 0
        for i in range(0, len(sites), CHUNK):
            part = sites[i:i + CHUNK]
            geoms = [site_geometry(s) for s in part]
            results = A.assess_many(geoms, [s.asset_type for s in part])
            for s, r in zip(part, results, strict=True):
                apply_result(db, s, r)
            done += len(part)
            pf.progress = round(done / len(sites), 3)
            db.commit()
        pf.status, pf.progress = "complete", 1.0
        pf.assessed_at, pf.method_version = datetime.now(UTC), M.METHOD_VERSION
        db.commit()
    except Exception as e:  # noqa: BLE001
        log.exception("assessment failed")
        db.rollback()
        pf = db.get(Portfolio, pid)
        pf.status, pf.error = "failed", str(e)[:500]
        db.commit()
    finally:
        db.close()
        with _lock:
            _running.discard(pid)
