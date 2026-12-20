from __future__ import annotations

import io

import pandas as pd
from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from fastapi.responses import Response
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import get_tenant_db as get_db
from app.config import get_settings
from app.core import method as M
from app.models import Portfolio, Score, Site
from app.schemas import PortfolioPatch, SiteCreate, SitePatch
from app.services import geocode as G
from app.services import ingest, rollup, runner, sample
from app.services.geometry import GeometryError, parse_geojson, to_geojson

router = APIRouter()
S = get_settings()


# ----------------------------------------------------------------------------- helpers
def _pf(db: Session, pid: str) -> Portfolio:
    pf = db.get(Portfolio, pid)
    if not pf or pf.tenant_id != db.info.get("tenant_id"):  # another tenant's portfolio is indistinguishable from a missing one
        raise HTTPException(404, "Portfolio not found")
    return pf


def _pf_out(db: Session, pf: Portfolio, detail: bool = False) -> dict:
    total = db.scalar(select(func.count()).select_from(Site).where(Site.portfolio_id == pf.id)) or 0
    review = db.scalar(select(func.count()).select_from(Site).where(Site.portfolio_id == pf.id, Site.geo_status != "ok")) or 0
    assessed = db.scalar(select(func.count()).select_from(Site).where(Site.portfolio_id == pf.id, Site.result.is_not(None))) or 0
    value = db.scalar(select(func.sum(Site.value)).where(Site.portfolio_id == pf.id))
    out = {"id": pf.id, "name": pf.name, "entity": pf.entity, "status": pf.status, "progress": pf.progress, "error": pf.error,
           "created_at": pf.created_at.isoformat(), "assessed_at": pf.assessed_at.isoformat() if pf.assessed_at else None,
           "method_version": pf.method_version, "sites": total, "assessed": assessed, "needs_review": review,
           "total_value": value, "is_sample": pf.is_sample, "source_file": pf.source_file}
    if detail:
        out["import_report"] = pf.import_report
        out["countries"] = [r[0] for r in db.execute(select(Site.country).where(Site.portfolio_id == pf.id, Site.country.is_not(None)).distinct()).all()]
        out["bounds"] = _bounds(db, pf.id)
    return out


def _bounds(db: Session, pid: str) -> list[float] | None:
    r = db.execute(select(func.min(Site.lon), func.min(Site.lat), func.max(Site.lon), func.max(Site.lat))
                   .where(Site.portfolio_id == pid, Site.lat.is_not(None))).one()
    return [float(x) for x in r] if r[0] is not None else None


def _site_out(s: Site, scores: list[Score] | None = None, key: str | None = None) -> dict:
    out = {"id": s.id, "row": s.row_num, "name": s.name, "address": s.address, "lat": s.lat, "lon": s.lon, "asset_type": s.asset_type,
           "value": s.value, "country": s.country, "region": s.region, "is_polygon": s.geometry is not None,
           "geo": {"status": s.geo_status, "source": s.geo_source, "precision": s.geo_precision, "note": s.geo_note},
           "assessed": s.result is not None}
    if scores is not None and key:
        cur = {x.hazard: x for x in scores if x.key == key}
        base = {x.hazard: x for x in scores if x.key == M.BASELINE}
        out["levels"] = {h: x.level for h, x in cur.items()}
        out["scores"] = {h: x.score for h, x in cur.items()}
        out["baseline_levels"] = {h: x.level for h, x in base.items()}
        o, b = cur.get("overall"), base.get("overall")
        out["delta"] = round(o.score - b.score, 2) if o and b and o.score is not None and b.score is not None else None
    return out


def _location_fix(site: Site) -> None:
    site.geo_status = "ok" if site.lat is not None and site.lon is not None else "failed"


def _refresh_status(db: Session, pf: Portfolio) -> None:
    """After a site is added/edited/removed the portfolio stays 'complete' only if all located sites are scored."""
    pending = db.scalar(select(func.count()).select_from(Site).where(
        Site.portfolio_id == pf.id, Site.lat.is_not(None), Site.geo_status != "failed", Site.result.is_(None))) or 0
    if pf.status == "complete" and pending:
        pf.status = "draft"


# ----------------------------------------------------------------------------- portfolios
@router.get("/portfolios")
def list_portfolios(db: Session = Depends(get_db)) -> list[dict]:
    pfs = db.scalars(select(Portfolio).where(Portfolio.tenant_id == db.info["tenant_id"]).order_by(Portfolio.created_at.desc())).all()
    out = []
    for pf in pfs:
        o = _pf_out(db, pf)
        if pf.status == "complete":
            s = rollup.summary(db, pf.id, "ssp585_2050")
            o["headline"] = {"overall": (s.get("overall") or {}).get("avg_score"), "any_vulnerable_share": (s.get("any_vulnerable") or {}).get("share_sites")}
        out.append(o)
    return out


@router.post("/portfolios", status_code=201)
async def create_portfolio(file: UploadFile = File(...), name: str = Form(""), entity: str = Form(""), db: Session = Depends(get_db)) -> dict:
    data = await file.read()
    try:
        parsed = ingest.parse_upload(file.filename or "upload.csv", data)
    except ingest.IngestError as e:
        raise HTTPException(422, str(e)) from e
    pf = Portfolio(tenant_id=db.info["tenant_id"], name=(name.strip() or (file.filename or "Portfolio").rsplit(".", 1)[0])[:160], entity=entity.strip() or None,
                   source_file=file.filename, import_report={"issues": parsed.issues[:200], "issue_count": len(parsed.issues), "stats": parsed.stats})
    db.add(pf)
    db.flush()
    for s in parsed.sites:
        s.portfolio_id = pf.id
    db.add_all(parsed.sites)
    db.commit()
    return _pf_out(db, pf, detail=True)


@router.post("/portfolios/sample", status_code=201)
def create_sample(db: Session = Depends(get_db)) -> dict:
    pf = Portfolio(tenant_id=db.info["tenant_id"], name="Sample global portfolio", entity="Demo Holdings plc", is_sample=True, source_file="sample",
                   import_report={"issues": [], "issue_count": 0, "stats": {"rows": len(sample.SAMPLE)}})
    db.add(pf)
    db.flush()
    sites = sample.sample_sites()
    for s in sites:
        s.portfolio_id = pf.id
    db.add_all(sites)
    db.commit()
    runner.start(pf.id)
    return _pf_out(db, pf, detail=True)


@router.get("/portfolios/{pid}")
def get_portfolio(pid: str, db: Session = Depends(get_db)) -> dict:
    return _pf_out(db, _pf(db, pid), detail=True)


@router.patch("/portfolios/{pid}")
def patch_portfolio(pid: str, body: PortfolioPatch, db: Session = Depends(get_db)) -> dict:
    pf = _pf(db, pid)
    if body.name is not None:
        pf.name = body.name.strip()
    if body.entity is not None:
        pf.entity = body.entity.strip() or None
    db.commit()
    return _pf_out(db, pf, detail=True)


@router.delete("/portfolios/{pid}", status_code=204)
def delete_portfolio(pid: str, db: Session = Depends(get_db)) -> Response:
    pf = _pf(db, pid)
    if runner.is_running(pid):
        raise HTTPException(409, "An assessment is running for this portfolio")
    db.delete(pf)
    db.commit()
    return Response(status_code=204)


@router.post("/portfolios/{pid}/assess", status_code=202)
def run_assessment(pid: str, db: Session = Depends(get_db)) -> dict:
    pf = _pf(db, pid)
    located = db.scalar(select(func.count()).select_from(Site).where(Site.portfolio_id == pid, Site.lat.is_not(None), Site.geo_status != "failed")) or 0
    if not located:
        raise HTTPException(422, "No site has a location yet. Fix the sites that need review first.")
    if not runner.start(pid):
        raise HTTPException(409, "Already running")
    db.refresh(pf)
    return _pf_out(db, pf)


# ----------------------------------------------------------------------------- sites
@router.get("/portfolios/{pid}/sites")
def list_sites(pid: str, key: str = "ssp585_2050", hazard: str = "overall", q: str = "", country: str = "", asset_type: str = "",
               geo: str = "", min_level: int = 0, sort: str = "score", order: str = "desc", page: int = 1,
               page_size: int = Query(25, ge=1, le=200), db: Session = Depends(get_db)) -> dict:
    _pf(db, pid)
    if key not in M.KEYS:
        raise HTTPException(422, "Unknown key")
    sc = (select(Score.site_id, Score.score, Score.level).where(Score.portfolio_id == pid, Score.key == key, Score.hazard == hazard)).subquery()
    stmt = select(Site, sc.c.score, sc.c.level).outerjoin(sc, sc.c.site_id == Site.id).where(Site.portfolio_id == pid)
    if q:
        like = f"%{q.lower()}%"
        stmt = stmt.where(func.lower(Site.name).like(like) | func.lower(func.coalesce(Site.address, "")).like(like) | func.lower(func.coalesce(Site.country, "")).like(like))
    if country:
        stmt = stmt.where(Site.country == country)
    if asset_type:
        stmt = stmt.where(Site.asset_type == asset_type)
    if geo == "review":
        stmt = stmt.where(Site.geo_status != "ok")
    if min_level:
        stmt = stmt.where(sc.c.level >= min_level)
    total = db.scalar(select(func.count()).select_from(stmt.subquery())) or 0
    col = {"score": sc.c.score, "name": func.lower(Site.name), "value": Site.value, "country": Site.country, "asset_type": Site.asset_type}.get(sort, sc.c.score)
    stmt = stmt.order_by(col.desc().nulls_last() if order == "desc" else col.asc().nulls_last(), Site.id)
    rows = db.execute(stmt.offset((page - 1) * page_size).limit(page_size)).all()
    ids = [r[0].id for r in rows]
    scores = db.scalars(select(Score).where(Score.site_id.in_(ids), Score.key.in_([key, M.BASELINE]))).all() if ids else []
    by_site: dict[int, list[Score]] = {}
    for s in scores:
        by_site.setdefault(s.site_id, []).append(s)
    return {"total": total, "page": page, "page_size": page_size, "key": key,
            "items": [_site_out(r[0], by_site.get(r[0].id, []), key) for r in rows]}


@router.get("/portfolios/{pid}/filters")
def filters(pid: str, db: Session = Depends(get_db)) -> dict:
    _pf(db, pid)
    countries = [r[0] for r in db.execute(select(Site.country).where(Site.portfolio_id == pid, Site.country.is_not(None)).distinct().order_by(Site.country)).all()]
    assets = [r[0] for r in db.execute(select(Site.asset_type).where(Site.portfolio_id == pid).distinct()).all()]
    return {"countries": countries, "asset_types": assets}


@router.get("/portfolios/{pid}/sites/{sid}")
def site_detail(pid: str, sid: int, db: Session = Depends(get_db)) -> dict:
    _pf(db, pid)  # tenant check
    s = db.get(Site, sid)
    if not s or s.portfolio_id != pid:
        raise HTTPException(404, "Site not found")
    out = _site_out(s)
    out["geometry"] = s.geometry or ({"type": "Point", "coordinates": [s.lon, s.lat]} if s.lat is not None else None)
    out["result"] = s.result
    return out


@router.post("/portfolios/{pid}/sites", status_code=201)
def add_site(pid: str, body: SiteCreate, db: Session = Depends(get_db)) -> dict:
    pf = _pf(db, pid)
    if (db.scalar(select(func.count()).select_from(Site).where(Site.portfolio_id == pid)) or 0) >= S.max_sites:
        raise HTTPException(422, f"Portfolio limit is {S.max_sites:,} sites")
    asset = M.normalise_asset(body.asset_type) or M.DEFAULT_ASSET
    site = Site(portfolio_id=pid, name=body.name.strip(), address=body.address, asset_type=asset, value=body.value, geo_source="manual", geo_precision="manual")
    _apply_location(site, body.lat, body.lon, body.geometry, body.address)
    db.add(site)
    db.flush()
    if site.lat is not None and site.geo_status != "failed":
        runner.assess_one(db, site)
    _refresh_status(db, pf)
    db.commit()
    return _site_out(site)


def _apply_location(site: Site, lat, lon, geometry, address) -> None:
    if geometry:
        try:
            g = parse_geojson(geometry)
        except GeometryError as e:
            raise HTTPException(422, str(e)) from e
        c = g.centroid
        site.lat, site.lon = c.y, c.x
        site.geometry = None if g.geom_type == "Point" else to_geojson(g)
    elif lat is not None and lon is not None:
        site.lat, site.lon, site.geometry = lat, lon, None
    elif address:
        hit = G.geocode(address)
        if hit:
            site.lat, site.lon, site.geo_source, site.geo_precision = hit.lat, hit.lon, hit.source, hit.precision
            site.geo_note = f"Matched to {hit.label}"
        else:
            raise HTTPException(422, "Address not found. Give coordinates or place the pin on the map.")
    else:
        raise HTTPException(422, "Give coordinates, a geometry or an address")
    site.geo_status, site.geo_note = "ok", (site.geo_note if site.geo_source != "manual" else None)


@router.patch("/portfolios/{pid}/sites/{sid}")
def patch_site(pid: str, sid: int, body: SitePatch, db: Session = Depends(get_db)) -> dict:
    pf = _pf(db, pid)
    s = db.get(Site, sid)
    if not s or s.portfolio_id != pid:
        raise HTTPException(404, "Site not found")
    moved = False
    if body.name is not None:
        s.name = body.name.strip() or s.name
    if body.address is not None:
        s.address = body.address
    if body.value is not None:
        s.value = body.value
    if body.asset_type is not None:
        asset = M.normalise_asset(body.asset_type)
        if not asset:
            raise HTTPException(422, f"Unknown asset type '{body.asset_type}'")
        s.asset_type, moved = asset, True
    if body.geometry is not None or (body.lat is not None and body.lon is not None):
        s.geo_source, s.geo_precision = "manual", "manual"
        _apply_location(s, body.lat, body.lon, body.geometry, None)
        moved = True
    if body.clear_geometry:
        s.geometry, moved = None, True
    if moved and s.lat is not None:
        runner.assess_one(db, s)
    _refresh_status(db, pf)
    db.commit()
    return _site_out(s)


@router.delete("/portfolios/{pid}/sites/{sid}", status_code=204)
def delete_site(pid: str, sid: int, db: Session = Depends(get_db)) -> Response:
    pf = _pf(db, pid)
    s = db.get(Site, sid)
    if not s or s.portfolio_id != pid:
        raise HTTPException(404, "Site not found")
    db.delete(s)
    db.flush()
    _refresh_status(db, pf)
    db.commit()
    return Response(status_code=204)


# ----------------------------------------------------------------------------- analytics
@router.get("/portfolios/{pid}/summary")
def get_summary(pid: str, key: str = "ssp585_2050", db: Session = Depends(get_db)) -> dict:
    pf = _pf(db, pid)
    if key not in M.KEYS:
        raise HTTPException(422, "Unknown key")
    out = rollup.summary(db, pid, key)
    out["portfolio"] = _pf_out(db, pf)
    return out


@router.get("/portfolios/{pid}/geojson")
def get_geojson(pid: str, key: str = "ssp585_2050", hazard: str = "overall", db: Session = Depends(get_db)) -> dict:
    _pf(db, pid)
    sites = db.scalars(select(Site).where(Site.portfolio_id == pid, Site.lat.is_not(None))).all()
    sc = {(r.site_id, r.hazard): r for r in db.scalars(select(Score).where(Score.portfolio_id == pid, Score.key == key))}
    feats = []
    for s in sites:
        r = sc.get((s.id, hazard))
        props = {"id": s.id, "name": s.name, "asset_type": s.asset_type, "country": s.country, "value": s.value,
                 "level": r.level if r else None, "score": r.score if r else None, "needs_review": s.geo_status != "ok",
                 "overall": (sc.get((s.id, "overall")).level if sc.get((s.id, "overall")) else None)}
        feats.append({"type": "Feature", "properties": props, "geometry": {"type": "Point", "coordinates": [s.lon, s.lat]}})
        if s.geometry:
            feats.append({"type": "Feature", "properties": {**props, "kind": "area"}, "geometry": s.geometry})
    return {"type": "FeatureCollection", "features": feats}


# ----------------------------------------------------------------------------- templates
@router.get("/template.{ext}")
def template(ext: str) -> Response:
    df = pd.DataFrame(ingest.TEMPLATE_ROWS, columns=ingest.TEMPLATE_COLS)
    if ext == "csv":
        return Response(df.to_csv(index=False), media_type="text/csv", headers={"Content-Disposition": 'attachment; filename="climascope-sites-template.csv"'})
    if ext == "xlsx":
        buf = io.BytesIO()
        with pd.ExcelWriter(buf, engine="openpyxl") as xw:
            df.to_excel(xw, index=False, sheet_name="Sites")
            pd.DataFrame({"column": ingest.TEMPLATE_COLS,
                          "notes": ["Site name (required)", "Street / city / country: used only when lat/lon is empty",
                                    "Decimal degrees, -90..90", "Decimal degrees, -180..180",
                                    "office, factory, warehouse, data_centre, farm or retail", "Asset value or revenue share (optional; used to weight the roll-up)"]}).to_excel(xw, index=False, sheet_name="Help")
        return Response(buf.getvalue(), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                        headers={"Content-Disposition": 'attachment; filename="climascope-sites-template.xlsx"'})
    raise HTTPException(404)
