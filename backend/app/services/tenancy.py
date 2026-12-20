"""Workspace addresses: acme.localhost, acme.climascope.com ..."""
from __future__ import annotations

import re

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Tenant

RESERVED = {"www", "api", "app", "admin", "static", "assets", "mail", "support", "status", "docs", "localhost", "login", "register"}
SLUG_RE = re.compile(r"^[a-z0-9](?:[a-z0-9-]{1,38}[a-z0-9])$")


def slugify(text: str) -> str:
    s = re.sub(r"[^a-z0-9]+", "-", text.lower()).strip("-")
    s = re.sub(r"-(inc|ltd|llc|plc|corp|co|gmbh|pvt|limited|company)$", "", s)[:30].strip("-")
    return s if len(s) >= 3 else (s + "-co").strip("-") if s else "workspace"


def valid_slug(slug: str) -> str | None:
    """Error message, or None when the slug is acceptable."""
    if not SLUG_RE.match(slug):
        return "Use 3-40 lowercase letters, numbers or hyphens (not at the start or end)"
    if slug in RESERVED:
        return f"'{slug}' is reserved: choose another address"
    return None


def taken(db: Session, slug: str) -> bool:
    return db.scalar(select(Tenant.id).where(Tenant.slug == slug)) is not None


def unique_slug(db: Session, base: str) -> str:
    base = base if valid_slug(base) is None else slugify(base)
    cand, n = base, 2
    while taken(db, cand) or valid_slug(cand):
        cand, n = f"{base}-{n}", n + 1
    return cand
