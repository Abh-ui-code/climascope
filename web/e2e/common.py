import re, uuid
from urllib.parse import urlparse

PORT = 3100
WEB = f"http://localhost:{PORT}"          # bare root (bounces to the app domain)
APP = f"http://app.localhost:{PORT}"      # login and sign-up
def tenant_origin(slug): return f"http://{slug}.localhost:{PORT}"
def origin(pg):
    u = urlparse(pg.url); return f"{u.scheme}://{u.netloc}"

def register(pg, company="E2E Co", password="e2e-password-1"):
    """Create a brand-new workspace through the UI; lands on its own subdomain, signed in. Returns the admin's email."""
    email = f"e2e-{uuid.uuid4().hex[:8]}@example.test"
    unique = f"{company} {uuid.uuid4().hex[:6]}"
    pg.goto(APP + "/register", wait_until="networkidle")
    pg.get_by_test_id("reg-company").fill(unique); pg.get_by_test_id("reg-name").fill("E2E Admin")
    pg.get_by_test_id("reg-email").fill(email); pg.get_by_test_id("reg-password").fill(password)
    pg.wait_for_function("document.querySelector('[data-testid=slug-status]')?.innerText.includes('available')", timeout=8000)
    pg.get_by_test_id("reg-submit").click()
    pg.wait_for_selector("[data-testid=user-chip]", timeout=30000)
    return email

def login(pg, email, password, base=None):
    pg.goto((base or APP) + "/login", wait_until="networkidle")
    pg.get_by_test_id("login-email").fill(email); pg.get_by_test_id("login-password").fill(password)
    pg.get_by_test_id("login-submit").click()
