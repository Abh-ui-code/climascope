"""Admin command line:  python -m app.cli create-workspace|seed|list

  create-workspace --company "Acme" --name "Ada" --email ada@acme.com --password ...   (first admin of a new workspace)
  seed                                                                               (demo workspace with a sample portfolio)
  list                                                                               (workspaces and users)
"""
from __future__ import annotations

import argparse
import sys

from sqlalchemy import select

from app.db import SessionLocal, init_db
from app.models import Portfolio, Tenant, User
from app.security import hash_password

DEMO = {"company": "Demo Company", "name": "Demo Admin", "email": "demo@climascope.test", "password": "demo-password-1", "slug": "demo"}


def create_workspace(company: str, name: str, email: str, password: str, slug: str | None = None) -> User:
    email = email.strip().lower()
    with SessionLocal() as db:
        if db.scalar(select(User).where(User.email == email)):
            raise SystemExit(f"A user with {email} already exists")
        from app.services import tenancy
        if slug and (err := tenancy.valid_slug(slug)):
            raise SystemExit(err)
        if slug and tenancy.taken(db, slug):
            raise SystemExit(f"The address '{slug}' is taken")
        t = Tenant(name=company, slug=slug or tenancy.unique_slug(db, company))
        db.add(t)
        db.flush()
        u = User(tenant_id=t.id, email=email, name=name, password_hash=hash_password(password), role="admin")
        db.add(u)
        db.commit()
        return u


def seed() -> None:
    from app.services import runner, sample
    with SessionLocal() as db:
        u = db.scalar(select(User).where(User.email == DEMO["email"]))
    if not u:
        u = create_workspace(**DEMO)
        print(f"Created workspace '{DEMO['company']}'")
    with SessionLocal() as db:
        if db.scalar(select(Portfolio).where(Portfolio.tenant_id == u.tenant_id, Portfolio.is_sample.is_(True))):
            print("Sample portfolio already present")
        else:
            pf = Portfolio(tenant_id=u.tenant_id, name="Sample global portfolio", entity="Demo Holdings plc", is_sample=True, source_file="sample",
                           import_report={"issues": [], "issue_count": 0, "stats": {"rows": len(sample.SAMPLE)}})
            db.add(pf)
            db.flush()
            sites = sample.sample_sites()
            for s in sites:
                s.portfolio_id = pf.id
            db.add_all(sites)
            db.commit()
            pid = pf.id
            print("Scoring the sample portfolio...")
            runner._run(pid)  # synchronous: this process exits right after
            print("Sample portfolio ready")
    print(f"\nSign in:  {DEMO['email']}  /  {DEMO['password']}")


def list_all() -> None:
    with SessionLocal() as db:
        for t in db.scalars(select(Tenant).order_by(Tenant.created_at)):
            n = db.query(Portfolio).filter(Portfolio.tenant_id == t.id).count()
            print(f"{t.id}  {t.name}  [{t.slug}]  ({n} portfolios)")
            for u in db.scalars(select(User).where(User.tenant_id == t.id)):
                print(f"    {u.email:34s} {u.role:8s} {'active' if u.is_active else 'deactivated'}")
        orphan = db.query(Portfolio).filter(Portfolio.tenant_id.is_(None)).count()
        if orphan:
            print(f"\n{orphan} portfolios predate workspaces and belong to nobody (hidden). Delete them or assign them with `assign-orphans`.")


def assign_orphans(email: str) -> None:
    with SessionLocal() as db:
        u = db.scalar(select(User).where(User.email == email.strip().lower()))
        if not u:
            raise SystemExit("No such user")
        rows = db.scalars(select(Portfolio).where(Portfolio.tenant_id.is_(None))).all()
        for p in rows:
            p.tenant_id = u.tenant_id
        db.commit()
        print(f"Assigned {len(rows)} portfolios to {u.email}'s workspace")


def main() -> None:
    ap = argparse.ArgumentParser(prog="python -m app.cli")
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("create-workspace")
    for a in ("company", "name", "email", "password"):
        c.add_argument(f"--{a}", required=True)
    c.add_argument("--slug", help="workspace address, e.g. acme -> acme.localhost (default: from the company name)")
    sub.add_parser("seed")
    sub.add_parser("list")
    o = sub.add_parser("assign-orphans")
    o.add_argument("--email", required=True)
    a = ap.parse_args()
    init_db()
    if a.cmd == "create-workspace":
        u = create_workspace(a.company, a.name, a.email, a.password, a.slug)
        print(f"Created workspace '{a.company}' with admin {u.email}")
    elif a.cmd == "seed":
        seed()
    elif a.cmd == "list":
        list_all()
    elif a.cmd == "assign-orphans":
        assign_orphans(a.email)


if __name__ == "__main__":
    sys.exit(main())
