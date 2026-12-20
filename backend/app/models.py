from __future__ import annotations

import uuid
from datetime import UTC, datetime

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Index, Integer, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.db import Base


def _id() -> str:
    return uuid.uuid4().hex[:12]


def _now() -> datetime:
    return datetime.now(UTC)


class Tenant(Base):
    """A company workspace. Every portfolio belongs to exactly one tenant and is invisible to the others."""
    __tablename__ = "tenants"
    id: Mapped[str] = mapped_column(String(12), primary_key=True, default=_id)
    name: Mapped[str] = mapped_column(String(160))
    slug: Mapped[str | None] = mapped_column(String(40), unique=True, index=True, nullable=True)  # the workspace's subdomain
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class User(Base):
    __tablename__ = "users"
    id: Mapped[str] = mapped_column(String(12), primary_key=True, default=_id)
    tenant_id: Mapped[str] = mapped_column(ForeignKey("tenants.id", ondelete="CASCADE"), index=True)
    email: Mapped[str] = mapped_column(String(254), unique=True, index=True)
    name: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(10), default="analyst")  # admin | analyst | viewer
    is_active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)


class Portfolio(Base):
    __tablename__ = "portfolios"
    id: Mapped[str] = mapped_column(String(12), primary_key=True, default=_id)
    tenant_id: Mapped[str | None] = mapped_column(String(12), index=True, nullable=True)
    name: Mapped[str] = mapped_column(String(160))
    entity: Mapped[str | None] = mapped_column(String(160), nullable=True)  # reporting entity for the IFRS S2 report
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=_now)
    assessed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)
    # draft -> assessing -> complete | failed
    status: Mapped[str] = mapped_column(String(16), default="draft")
    progress: Mapped[float] = mapped_column(Float, default=0.0)
    error: Mapped[str | None] = mapped_column(Text, nullable=True)
    method_version: Mapped[str | None] = mapped_column(String(16), nullable=True)
    source_file: Mapped[str | None] = mapped_column(String(255), nullable=True)
    import_report: Mapped[dict | None] = mapped_column(JSON, nullable=True)  # row issues from the upload
    is_sample: Mapped[bool] = mapped_column(Boolean, default=False)
    sites: Mapped[list[Site]] = relationship(back_populates="portfolio", cascade="all, delete-orphan", passive_deletes=True)


class Site(Base):
    __tablename__ = "sites"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    portfolio_id: Mapped[str] = mapped_column(ForeignKey("portfolios.id", ondelete="CASCADE"), index=True)
    row_num: Mapped[int | None] = mapped_column(Integer, nullable=True)
    name: Mapped[str] = mapped_column(String(200))
    address: Mapped[str | None] = mapped_column(String(400), nullable=True)
    lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    lon: Mapped[float | None] = mapped_column(Float, nullable=True)
    geometry: Mapped[dict | None] = mapped_column(JSON, nullable=True)  # GeoJSON polygon for area sites
    asset_type: Mapped[str] = mapped_column(String(24), default="office")
    value: Mapped[float | None] = mapped_column(Float, nullable=True)
    # geocoding
    geo_source: Mapped[str] = mapped_column(String(16), default="input")  # input | gazetteer | nominatim | manual
    geo_precision: Mapped[str] = mapped_column(String(12), default="exact")  # exact | street | city | manual
    geo_status: Mapped[str] = mapped_column(String(14), default="ok")  # ok | needs_review | failed
    geo_note: Mapped[str | None] = mapped_column(String(240), nullable=True)
    country: Mapped[str | None] = mapped_column(String(80), nullable=True, index=True)
    region: Mapped[str | None] = mapped_column(String(120), nullable=True)
    result: Mapped[dict | None] = mapped_column(JSON, nullable=True)  # full assessment (see services/assess.py)
    portfolio: Mapped[Portfolio] = relationship(back_populates="sites")
    scores: Mapped[list[Score]] = relationship(back_populates="site", cascade="all, delete-orphan", passive_deletes=True)


class Score(Base):
    """One row per site x scenario/time x hazard (+ 'overall') - for fast filtering, sorting and roll-ups."""
    __tablename__ = "scores"
    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    site_id: Mapped[int] = mapped_column(ForeignKey("sites.id", ondelete="CASCADE"))
    portfolio_id: Mapped[str] = mapped_column(String(12))
    key: Mapped[str] = mapped_column(String(16))
    hazard: Mapped[str] = mapped_column(String(10))
    score: Mapped[float | None] = mapped_column(Float, nullable=True)
    score_low: Mapped[float | None] = mapped_column(Float, nullable=True)
    score_high: Mapped[float | None] = mapped_column(Float, nullable=True)
    level: Mapped[int | None] = mapped_column(Integer, nullable=True)
    metric: Mapped[float | None] = mapped_column(Float, nullable=True)
    site: Mapped[Site] = relationship(back_populates="scores")
    __table_args__ = (Index("ix_scores_pf_key_hz", "portfolio_id", "key", "hazard"), Index("ix_scores_site", "site_id"))
