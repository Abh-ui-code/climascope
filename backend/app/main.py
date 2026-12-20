from __future__ import annotations

import logging
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.middleware.gzip import GZipMiddleware

from app.api import assess, auth, layers, meta, portfolios, reports
from app.config import get_settings
from app.db import SessionLocal, init_db

S = get_settings()
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")


@asynccontextmanager
async def lifespan(_: FastAPI):
    init_db()
    # a restart interrupts any assessment that was running: mark it so the UI offers a re-run
    from sqlalchemy import update

    from app.models import Portfolio
    with SessionLocal() as db:
        db.execute(update(Portfolio).where(Portfolio.status == "assessing").values(status="failed", error="Interrupted by a server restart: run the assessment again"))
        db.commit()
    yield


app = FastAPI(title=f"{S.app_name} API", version=S.method_version, lifespan=lifespan,
              description="Physical climate risk scoring: flood, extreme heat, tropical cyclone and drought, aligned to IFRS S2.")
app.add_middleware(CORSMiddleware, allow_origins=S.cors_origins, allow_origin_regex=S.cors_origin_regex or None, allow_credentials=False, allow_methods=["*"], allow_headers=["*"],
                   expose_headers=["Content-Disposition"])
app.add_middleware(GZipMiddleware, minimum_size=1024)
for r in (meta.router, auth.router, assess.router, layers.router, portfolios.router, reports.router):
    app.include_router(r, prefix="/api")
