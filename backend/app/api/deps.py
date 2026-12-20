"""Authentication and tenant scoping.

`get_tenant_db` is the single choke point for customer data: it yields a session that remembers the caller's
tenant (`db.info`), and every portfolio lookup checks it. A portfolio from another tenant is reported as 404.
"""
from __future__ import annotations

from collections.abc import Iterator

from fastapi import Depends, HTTPException, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from sqlalchemy.orm import Session

from app.db import SessionLocal, get_db
from app.models import Tenant, User
from app.security import read_token

bearer = HTTPBearer(auto_error=False)
READ_ONLY_METHODS = {"GET", "HEAD", "OPTIONS"}


def current_user(request: Request, cred: HTTPAuthorizationCredentials | None = Depends(bearer), db: Session = Depends(get_db)) -> User:
    claims = read_token(cred.credentials) if cred else None
    user = db.get(User, claims["sub"]) if claims else None
    if not user or not user.is_active or user.tenant_id != (claims or {}).get("tid"):
        raise HTTPException(401, "Please sign in", headers={"WWW-Authenticate": "Bearer"})
    # The website sends the subdomain it is served from (acme.localhost -> "acme"). A token from another workspace is
    # useless there, even if someone pastes it into the wrong subdomain.
    host_ws = request.headers.get("x-workspace", "").strip().lower()
    if host_ws:
        t = db.get(Tenant, user.tenant_id)
        if not t or t.slug != host_ws:
            raise HTTPException(401, "This account does not belong to this workspace", headers={"WWW-Authenticate": "Bearer"})
    return user


def require_admin(user: User = Depends(current_user)) -> User:
    if user.role != "admin":
        raise HTTPException(403, "Only workspace admins can do this")
    return user


def get_tenant_db(request: Request, user: User = Depends(current_user)) -> Iterator[Session]:
    if user.role == "viewer" and request.method not in READ_ONLY_METHODS:
        raise HTTPException(403, "Your role is read-only")
    db = SessionLocal()
    db.info["tenant_id"], db.info["user_id"] = user.tenant_id, user.id
    try:
        yield db
    finally:
        db.close()
