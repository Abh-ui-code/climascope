from __future__ import annotations

import re

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field, field_validator
from sqlalchemy import func, select
from sqlalchemy.orm import Session

from app.api.deps import current_user, require_admin
from app.config import get_settings
from app.db import get_db
from app.models import Tenant, User
from app.security import hash_password, make_token, verify_password
from app.services import tenancy

router = APIRouter()
S = get_settings()
ROLES = ("admin", "analyst", "viewer")
_EMAIL = re.compile(r"^[^@\s]+@[^@\s]+\.[^@\s]+$")


def _email(v: str) -> str:
    v = v.strip().lower()
    if not _EMAIL.match(v):
        raise ValueError("Enter a valid email address")
    return v


class Register(BaseModel):
    company: str = Field(min_length=2, max_length=160)
    name: str = Field(min_length=1, max_length=120)
    email: str
    password: str = Field(min_length=8, max_length=200)
    slug: str | None = Field(default=None, max_length=40)  # workspace address; derived from the company name when omitted
    _e = field_validator("email")(_email)


class Login(BaseModel):
    email: str
    password: str
    workspace: str | None = None  # slug taken from the subdomain the user is on


class NewUser(BaseModel):
    name: str = Field(min_length=1, max_length=120)
    email: str
    password: str = Field(min_length=8, max_length=200)
    role: str = "analyst"
    _e = field_validator("email")(_email)


class UserPatch(BaseModel):
    role: str | None = None
    is_active: bool | None = None
    name: str | None = Field(default=None, min_length=1, max_length=120)
    password: str | None = Field(default=None, min_length=8, max_length=200)


class TenantPatch(BaseModel):
    name: str = Field(min_length=2, max_length=160)


def _user_out(u: User) -> dict:
    return {"id": u.id, "name": u.name, "email": u.email, "role": u.role, "is_active": u.is_active, "created_at": u.created_at.isoformat()}


def _tenant_out(t: Tenant) -> dict:
    return {"id": t.id, "name": t.name, "slug": t.slug}


def _session(db: Session, u: User) -> dict:
    t = db.get(Tenant, u.tenant_id)
    return {"token": make_token(u.id, u.tenant_id), "user": _user_out(u), "tenant": _tenant_out(t)}


@router.post("/auth/register", status_code=201)
def register(body: Register, db: Session = Depends(get_db)) -> dict:
    """Create a new company workspace and its first admin."""
    if not S.allow_signup:
        raise HTTPException(403, "Sign-up is disabled: ask your administrator for an invitation")
    if db.scalar(select(User).where(User.email == body.email)):
        raise HTTPException(409, "An account with this email already exists")
    if body.slug:
        slug = body.slug.strip().lower()
        if (err := tenancy.valid_slug(slug)):
            raise HTTPException(422, err)
        if tenancy.taken(db, slug):
            raise HTTPException(409, f"The address '{slug}' is already taken")
    else:
        slug = tenancy.unique_slug(db, body.company)
    t = Tenant(name=body.company.strip(), slug=slug)
    db.add(t)
    db.flush()
    u = User(tenant_id=t.id, email=body.email, name=body.name.strip(), password_hash=hash_password(body.password), role="admin")
    db.add(u)
    db.commit()
    return _session(db, u)


@router.post("/auth/login")
def login(body: Login, db: Session = Depends(get_db)) -> dict:
    u = db.scalar(select(User).where(User.email == body.email.strip().lower()))
    # same message for unknown email and wrong password: do not reveal which accounts exist
    ok = u and u.is_active and verify_password(body.password, u.password_hash)
    if ok and body.workspace:  # signing in on acme.localhost only works for Acme's people
        t = db.get(Tenant, u.tenant_id)
        ok = t is not None and t.slug == body.workspace.strip().lower()
    if not ok:
        raise HTTPException(401, "Email or password is incorrect")
    return _session(db, u)


@router.get("/auth/me")
def me(u: User = Depends(current_user), db: Session = Depends(get_db)) -> dict:
    t = db.get(Tenant, u.tenant_id)
    return {"user": _user_out(u), "tenant": _tenant_out(t)}


@router.get("/tenants/lookup")
def lookup_tenant(slug: str, db: Session = Depends(get_db)) -> dict:
    """Public: lets a workspace's login page show its name. Reveals nothing else."""
    t = db.scalar(select(Tenant).where(Tenant.slug == slug.strip().lower()))
    if not t:
        raise HTTPException(404, "Workspace not found")
    return {"name": t.name, "slug": t.slug}


@router.get("/tenants/available")
def slug_available(slug: str, db: Session = Depends(get_db)) -> dict:
    slug = slug.strip().lower()
    err = tenancy.valid_slug(slug)
    return {"slug": slug, "available": err is None and not tenancy.taken(db, slug), "reason": err or ("Already taken" if tenancy.taken(db, slug) else None)}


@router.patch("/tenant")
def rename_tenant(body: TenantPatch, u: User = Depends(require_admin), db: Session = Depends(get_db)) -> dict:
    t = db.get(Tenant, u.tenant_id)
    t.name = body.name.strip()
    db.commit()
    return _tenant_out(t)


# ----------------------------------------------------------------------------- team
@router.get("/users")
def list_users(u: User = Depends(current_user), db: Session = Depends(get_db)) -> list[dict]:
    rows = db.scalars(select(User).where(User.tenant_id == u.tenant_id).order_by(User.created_at)).all()
    return [_user_out(x) for x in rows]


@router.post("/users", status_code=201)
def add_user(body: NewUser, u: User = Depends(require_admin), db: Session = Depends(get_db)) -> dict:
    if body.role not in ROLES:
        raise HTTPException(422, f"Role must be one of {', '.join(ROLES)}")
    if db.scalar(select(User).where(User.email == body.email)):
        raise HTTPException(409, "An account with this email already exists")
    n = User(tenant_id=u.tenant_id, email=body.email, name=body.name.strip(), password_hash=hash_password(body.password), role=body.role)
    db.add(n)
    db.commit()
    return _user_out(n)


def _admins(db: Session, tenant_id: str) -> int:
    return db.scalar(select(func.count()).select_from(User).where(User.tenant_id == tenant_id, User.role == "admin", User.is_active.is_(True))) or 0


def _member(db: Session, admin: User, uid: str) -> User:
    t = db.get(User, uid)
    if not t or t.tenant_id != admin.tenant_id:
        raise HTTPException(404, "User not found")
    return t


@router.patch("/users/{uid}")
def patch_user(uid: str, body: UserPatch, admin: User = Depends(require_admin), db: Session = Depends(get_db)) -> dict:
    t = _member(db, admin, uid)
    if body.role is not None:
        if body.role not in ROLES:
            raise HTTPException(422, f"Role must be one of {', '.join(ROLES)}")
        if t.role == "admin" and body.role != "admin" and _admins(db, t.tenant_id) <= 1:
            raise HTTPException(409, "A workspace needs at least one admin")
        t.role = body.role
    if body.is_active is not None:
        if not body.is_active and t.role == "admin" and _admins(db, t.tenant_id) <= 1:
            raise HTTPException(409, "A workspace needs at least one active admin")
        t.is_active = body.is_active
    if body.name:
        t.name = body.name.strip()
    if body.password:
        t.password_hash = hash_password(body.password)
    db.commit()
    return _user_out(t)


@router.delete("/users/{uid}", status_code=204)
def delete_user(uid: str, admin: User = Depends(require_admin), db: Session = Depends(get_db)):
    from fastapi import Response
    t = _member(db, admin, uid)
    if t.id == admin.id:
        raise HTTPException(409, "You cannot remove yourself")
    db.delete(t)
    db.commit()
    return Response(status_code=204)

