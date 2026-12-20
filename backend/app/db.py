from __future__ import annotations

from collections.abc import Iterator

from sqlalchemy import create_engine, event
from sqlalchemy.orm import DeclarativeBase, Session, sessionmaker

from app.config import get_settings

S = get_settings()
_is_sqlite = S.database_url.startswith("sqlite")
engine = create_engine(S.database_url, connect_args={"check_same_thread": False} if _is_sqlite else {}, pool_pre_ping=True)

if _is_sqlite:
    @event.listens_for(engine, "connect")
    def _pragmas(dbapi_conn, _):  # noqa: ANN001
        cur = dbapi_conn.cursor()
        cur.execute("PRAGMA journal_mode=WAL")
        cur.execute("PRAGMA foreign_keys=ON")
        cur.close()

SessionLocal = sessionmaker(engine, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


def get_db() -> Iterator[Session]:
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db() -> None:
    from app import models  # noqa: F401  (register tables)
    S.layers_dir.parent.mkdir(parents=True, exist_ok=True)
    Base.metadata.create_all(engine)
    # lightweight migration: databases created before tenants existed lack portfolios.tenant_id
    from sqlalchemy import inspect, text
    if "tenant_id" not in {c["name"] for c in inspect(engine).get_columns("portfolios")}:
        with engine.begin() as cx:
            cx.execute(text("ALTER TABLE portfolios ADD COLUMN tenant_id VARCHAR(12)"))

    # tenants created before workspace addresses existed get a slug derived from their name
    if "slug" not in {c["name"] for c in inspect(engine).get_columns("tenants")}:
        with engine.begin() as cx:
            cx.execute(text("ALTER TABLE tenants ADD COLUMN slug VARCHAR(40)"))
            cx.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_tenants_slug ON tenants (slug)"))
    from app.models import Tenant
    from app.services.tenancy import unique_slug
    with SessionLocal() as db:
        for t in db.query(Tenant).filter(Tenant.slug.is_(None)).all():
            t.slug = unique_slug(db, t.name)
            db.flush()
        db.commit()
