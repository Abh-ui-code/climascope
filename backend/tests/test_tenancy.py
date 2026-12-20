"""Authentication, roles and tenant isolation: tenant A must never see, change, export or delete tenant B's data."""
import pytest
from conftest import needs_layers
from fastapi.testclient import TestClient

from app.main import app

CSV = b"name,lat,lon,asset_type,value\nOne,48.85,2.35,office,10\n"


def _login(email, password="correct-horse-1"):
    c = TestClient(app)
    r = c.post("/api/auth/login", json={"email": email, "password": password})
    return c, r


def test_requires_sign_in(anon):
    for path in ("/api/portfolios", "/api/auth/me", "/api/users"):
        assert anon.get(path).status_code == 401
    assert anon.post("/api/assess", json={"geometry": {"type": "Point", "coordinates": [1, 1]}}).status_code == 401
    assert anon.get("/api/portfolios", headers={"Authorization": "Bearer garbage"}).status_code == 401
    # reference data stays public
    assert anon.get("/api/health").status_code == 200 and anon.get("/api/methodology").status_code == 200


def test_register_validation(anon):
    ok = {"company": "X Co", "name": "N", "email": "n@x.test", "password": "longenough1"}
    assert anon.post("/api/auth/register", json={**ok, "password": "short"}).status_code == 422
    assert anon.post("/api/auth/register", json={**ok, "email": "not-an-email"}).status_code == 422
    assert anon.post("/api/auth/register", json=ok).status_code == 201
    assert anon.post("/api/auth/register", json=ok).status_code == 409          # duplicate email


def test_login(client):
    c, r = _login("ADMIN@acme.test")                                          # email is case-insensitive
    assert r.status_code == 200 and r.json()["tenant"]["name"] == "Acme Corp" and r.json()["user"]["role"] == "admin"
    assert _login("admin@acme.test", "wrong-password")[1].status_code == 401
    assert _login("nobody@acme.test")[1].status_code == 401
    assert "password" not in r.text.lower().replace("password_hash", "")        # never returned


def test_tenants_are_isolated(client, client_b):
    pid = client.post("/api/portfolios", files={"file": ("a.csv", CSV, "text/csv")}, data={"name": "A-only"}).json()["id"]
    assert client_b.get("/api/portfolios").json() == []
    for method, path in [("get", ""), ("get", "/sites"), ("get", "/summary?key=baseline"), ("get", "/geojson"), ("get", "/filters"),
                         ("get", "/report.pdf"), ("get", "/report.xlsx"), ("post", "/assess"), ("patch", ""), ("delete", "")]:
        r = getattr(client_b, method)(f"/api/portfolios/{pid}{path}", **({"json": {"name": "hacked"}} if method == "patch" else {}))
        assert r.status_code == 404, f"{method.upper()} {path} leaked: {r.status_code}"
    site_id = client.get(f"/api/portfolios/{pid}/sites").json()["items"][0]["id"]
    assert client_b.get(f"/api/portfolios/{pid}/sites/{site_id}").status_code == 404
    assert client_b.delete(f"/api/portfolios/{pid}/sites/{site_id}").status_code == 404
    # still intact for the owner
    assert client.get(f"/api/portfolios/{pid}").json()["name"] == "A-only"
    assert [p["id"] for p in client.get("/api/portfolios").json()] == [pid] or pid in [p["id"] for p in client.get("/api/portfolios").json()]


def test_team_management_and_roles(client, client_b):
    # admin adds a viewer to tenant A
    r = client.post("/api/users", json={"name": "View", "email": "viewer@acme.test", "password": "viewer-pass-1", "role": "viewer"})
    assert r.status_code == 201
    uid = r.json()["id"]
    assert client.post("/api/users", json={"name": "Dup", "email": "viewer@acme.test", "password": "viewer-pass-1"}).status_code == 409
    assert client.post("/api/users", json={"name": "Bad", "email": "bad@acme.test", "password": "viewer-pass-1", "role": "owner"}).status_code == 422
    assert {u["email"] for u in client.get("/api/users").json()} >= {"admin@acme.test", "viewer@acme.test"}
    assert "viewer@acme.test" not in {u["email"] for u in client_b.get("/api/users").json()}       # team lists are per tenant

    v, lr = _login("viewer@acme.test", "viewer-pass-1")
    v.headers["Authorization"] = f"Bearer {lr.json()['token']}"
    assert v.get("/api/portfolios").status_code == 200                                              # can read the tenant's data
    assert v.post("/api/portfolios", files={"file": ("a.csv", CSV, "text/csv")}).status_code == 403  # but not write
    assert v.post("/api/users", json={"name": "x", "email": "x@acme.test", "password": "12345678"}).status_code == 403
    assert v.patch("/api/tenant", json={"name": "Hacked"}).status_code == 403

    # other tenant's admin cannot touch this user
    assert client_b.patch(f"/api/users/{uid}", json={"role": "admin"}).status_code == 404
    assert client_b.delete(f"/api/users/{uid}").status_code == 404

    # deactivated users are locked out immediately, even with an old token
    assert client.patch(f"/api/users/{uid}", json={"is_active": False}).status_code == 200
    assert v.get("/api/portfolios").status_code == 401
    assert _login("viewer@acme.test", "viewer-pass-1")[1].status_code == 401
    assert client.delete(f"/api/users/{uid}").status_code == 204


def test_last_admin_protected(client):
    me = client.get("/api/auth/me").json()["user"]
    assert client.patch(f"/api/users/{me['id']}", json={"role": "viewer"}).status_code == 409
    assert client.patch(f"/api/users/{me['id']}", json={"is_active": False}).status_code == 409
    assert client.delete(f"/api/users/{me['id']}").status_code == 409


def test_rename_tenant(client):
    assert client.patch("/api/tenant", json={"name": "Acme Holdings"}).json()["name"] == "Acme Holdings"
    assert client.get("/api/auth/me").json()["tenant"]["name"] == "Acme Holdings"
    client.patch("/api/tenant", json={"name": "Acme Corp"})


@needs_layers
@pytest.mark.parametrize("path", ["/api/portfolios/sample"])
def test_sample_lands_in_own_tenant(client, client_b, path):
    pid = client.post(path).json()["id"]
    assert pid not in [p["id"] for p in client_b.get("/api/portfolios").json()]


# ----------------------------------------------------------------------------- workspace addresses (subdomains)
def test_slug_derived_and_unique(anon):
    a = anon.post("/api/auth/register", json={"company": "Slug Test Ltd", "name": "A", "email": "a@slug1.test", "password": "longenough1"}).json()
    b = anon.post("/api/auth/register", json={"company": "Slug Test Ltd", "name": "B", "email": "b@slug2.test", "password": "longenough1"}).json()
    assert a["tenant"]["slug"] == "slug-test" and b["tenant"]["slug"] == "slug-test-2"


def test_custom_slug_rules(anon):
    base = {"company": "Custom Co", "name": "A", "password": "longenough1"}
    assert anon.post("/api/auth/register", json={**base, "email": "c1@custom.test", "slug": "Bad Slug!"}).status_code == 422
    assert anon.post("/api/auth/register", json={**base, "email": "c2@custom.test", "slug": "www"}).status_code == 422       # reserved
    r = anon.post("/api/auth/register", json={**base, "email": "c3@custom.test", "slug": "custom-co"})
    assert r.status_code == 201 and r.json()["tenant"]["slug"] == "custom-co"
    assert anon.post("/api/auth/register", json={**base, "email": "c4@custom.test", "slug": "custom-co"}).status_code == 409   # taken
    assert anon.get("/api/tenants/available", params={"slug": "custom-co"}).json()["available"] is False
    assert anon.get("/api/tenants/available", params={"slug": "free-name"}).json()["available"] is True


def test_workspace_lookup_is_public_and_minimal(anon):
    r = anon.get("/api/tenants/lookup", params={"slug": "custom-co"})
    assert r.status_code == 200 and set(r.json()) == {"name", "slug"}
    assert anon.get("/api/tenants/lookup", params={"slug": "does-not-exist"}).status_code == 404


def test_login_is_restricted_to_the_subdomain_workspace(anon):
    c = TestClient(app)
    ok = {"email": "admin@acme.test", "password": "correct-horse-1"}
    acme_slug = c.post("/api/auth/login", json=ok).json()["tenant"]["slug"]
    assert c.post("/api/auth/login", json={**ok, "workspace": acme_slug}).status_code == 200
    # right credentials, wrong workspace address: same generic failure
    r = c.post("/api/auth/login", json={**ok, "workspace": "globex-ltd"})
    assert r.status_code == 401 and r.json()["detail"] == "Email or password is incorrect"


def test_token_is_useless_on_another_workspaces_subdomain(client, client_b):
    me = client.get("/api/auth/me").json()
    slug_a = me["tenant"]["slug"]
    assert client.get("/api/portfolios", headers={"X-Workspace": slug_a}).status_code == 200          # own subdomain
    r = client.get("/api/portfolios", headers={"X-Workspace": client_b.get("/api/auth/me").json()["tenant"]["slug"]})
    assert r.status_code == 401                                                                          # pasted into B's subdomain
    assert client.get("/api/portfolios").status_code == 200                                              # no header (API tools): token alone
