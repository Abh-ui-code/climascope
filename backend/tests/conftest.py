"""Shared fixtures. Uses a throw-away SQLite database; hazard layers come from data/layers (skipped if not built)."""
import os
import tempfile
from pathlib import Path

_tmp = Path(tempfile.mkdtemp(prefix="climascope-test-"))
os.environ["CLIMASCOPE_DATABASE_URL"] = f"sqlite:///{_tmp / 'test.db'}"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402
from app.services.hazards import layer_status  # noqa: E402


def layers_ready() -> bool:
    try:
        st = layer_status()
        return all(v.get("built") for v in st.values())
    except Exception:
        return False


needs_layers = pytest.mark.skipif(not layers_ready(), reason="hazard layers not built (run `make pipeline`)")


def _signed_in(c: TestClient, company: str, email: str) -> TestClient:
    r = c.post("/api/auth/register", json={"company": company, "name": "Test User", "email": email, "password": "correct-horse-1"})
    assert r.status_code == 201, r.text
    c.headers["Authorization"] = f"Bearer {r.json()['token']}"
    return c


@pytest.fixture(scope="session")
def anon():
    with TestClient(app) as c:
        yield c


@pytest.fixture(scope="session")
def client(anon):
    """Signed in as the admin of tenant A."""
    c = TestClient(app)
    return _signed_in(c, "Acme Corp", "admin@acme.test")


@pytest.fixture(scope="session")
def client_b(anon):
    """Signed in as the admin of tenant B (a different company)."""
    c = TestClient(app)
    return _signed_in(c, "Globex Ltd", "admin@globex.test")
