from __future__ import annotations

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import Response
from sqlalchemy.orm import Session

from app.api.deps import get_tenant_db as get_db
from app.models import Portfolio
from app.services import reports

router = APIRouter()


def _complete(db: Session, pid: str) -> Portfolio:
    pf = db.get(Portfolio, pid)
    if not pf or pf.tenant_id != db.info.get("tenant_id"):
        raise HTTPException(404, "Portfolio not found")
    if pf.status != "complete":
        raise HTTPException(409, "Run the assessment first")
    return pf


@router.get("/portfolios/{pid}/report.pdf")
def report_pdf(pid: str, db: Session = Depends(get_db)) -> Response:
    pf = _complete(db, pid)
    return Response(reports.build_pdf(db, pf), media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{reports.slug(pf.name)}-ifrs-s2-physical-risk.pdf"'})


@router.get("/portfolios/{pid}/report.xlsx")
def report_xlsx(pid: str, db: Session = Depends(get_db)) -> Response:
    pf = _complete(db, pid)
    return Response(reports.build_xlsx(db, pf), media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                    headers={"Content-Disposition": f'attachment; filename="{reports.slug(pf.name)}-physical-risk.xlsx"'})
