"""Subdomain workspaces, like crediqs: demo.localhost, app.localhost, isolation between companies, roles.
Run: backend/.venv/bin/python web/e2e/tenancy.py    (API :8100, web :3100, `make seed` done)"""
import re, uuid
from playwright.sync_api import sync_playwright
from common import APP, PORT, WEB, login, origin, register, tenant_origin

checks, errors = [], []
def ok(name, cond, extra=""):
    checks.append((name, bool(cond))); print(("PASS " if cond else "FAIL ") + name, extra)

VERA = f"vera-{uuid.uuid4().hex[:6]}@alpha.test"
def new_page(b): return b.new_context(viewport={"width": 1440, "height": 900}).new_page()

with sync_playwright() as p:
    b = p.chromium.launch(channel="chrome", headless=True)
    a_pg, b_pg, d_pg = new_page(b), new_page(b), new_page(b)
    for pg in (a_pg, b_pg, d_pg):
        pg.on("pageerror", lambda e: errors.append(str(e)))

    # ---- the demo workspace, exactly as a user would use it ----
    d_pg.goto(WEB + "/", wait_until="networkidle"); d_pg.wait_for_url(re.compile(r"app\.localhost.*/login"), timeout=10000)
    ok("bare localhost bounces to app.localhost/login", d_pg.url.startswith(APP + "/login"), d_pg.url)
    login(d_pg, "demo@climascope.test", "demo-password-1")                      # on the APP domain, no workspace known
    d_pg.wait_for_selector("[data-testid=user-chip]", timeout=30000)
    ok("signing in at app.localhost lands on demo.localhost", origin(d_pg) == tenant_origin("demo"), d_pg.url)
    ok("workspace name shown", "Demo Company" in d_pg.get_by_test_id("tenant-name").first.inner_text())
    d_pg.get_by_test_id("user-chip").click()
    ok("profile menu shows name, role, workspace host", "Demo Admin" in d_pg.get_by_test_id("profile-name").inner_text() and d_pg.get_by_test_id("profile-role").inner_text().lower() == "admin"
       and "demo.localhost" in d_pg.get_by_test_id("workspace-host").inner_text())
    d_pg.keyboard.press("Escape")
    d_pg.get_by_test_id("sidebar-toggle").click(); d_pg.wait_for_timeout(500)
    ok("sidebar collapses to an icon rail", d_pg.locator("[data-sidebar=collapsed]").count() == 1 and d_pg.get_by_role("link", name="Portfolios").first.is_visible())
    d_pg.reload(wait_until="networkidle"); d_pg.wait_for_timeout(800)
    ok("collapsed state is remembered", d_pg.locator("[data-sidebar=collapsed]").count() == 1)
    d_pg.get_by_test_id("sidebar-toggle").click(); d_pg.wait_for_timeout(500)
    ok("sidebar expands again", d_pg.locator("[data-sidebar=expanded]").count() == 1)
    d_pg.goto(tenant_origin("demo") + "/portfolios", wait_until="networkidle"); d_pg.wait_for_timeout(1500)
    ok("demo portfolio visible on its subdomain", "Sample global portfolio" in d_pg.locator("main").inner_text())

    # ---- anonymous + unknown workspace ----
    a_pg.goto(tenant_origin("demo") + "/portfolios", wait_until="networkidle"); a_pg.wait_for_url(re.compile("/login"), timeout=10000)
    ok("anonymous user on a workspace is sent to ITS login", origin(a_pg) == tenant_origin("demo") and "next=" in a_pg.url, a_pg.url)
    a_pg.wait_for_selector("[data-testid=workspace-badge]", timeout=8000)
    ok("workspace login names the company", "Sign in to Demo Company" in a_pg.locator("h1").inner_text())
    a_pg.get_by_test_id("login-email").fill("demo@climascope.test"); a_pg.get_by_test_id("login-password").fill("wrongpass123")
    a_pg.get_by_test_id("login-submit").click(); a_pg.wait_for_selector("[data-testid=login-error]", timeout=8000)
    ok("bad login shows error", "incorrect" in a_pg.get_by_test_id("login-error").inner_text().lower())
    a_pg.goto(tenant_origin("no-such-company") + "/login", wait_until="networkidle"); a_pg.wait_for_selector("[data-testid=ws-missing-link]", timeout=8000)
    ok("unknown workspace address says so", "Workspace not found" in a_pg.locator("h1").inner_text())

    # ---- two companies ----
    email_a = register(a_pg, "Alpha Industries"); slug_a = origin(a_pg)
    ok("sign-up lands on the new subdomain", ".localhost" in slug_a and "app." not in slug_a, slug_a)
    a_pg.get_by_test_id("try-sample").first.click(); a_pg.wait_for_url(re.compile(r"/portfolios/\w+"), timeout=20000)
    url_a = a_pg.url; a_pg.wait_for_selector("[data-testid=kpi-overall]", timeout=90000)
    register(b_pg, "Beta Logistics"); origin_b = origin(b_pg)
    b_pg.goto(origin_b + "/portfolios", wait_until="networkidle"); b_pg.wait_for_timeout(1500)
    ok("B sees none of A's portfolios", "Sample global portfolio" not in b_pg.locator("main").inner_text())
    b_pg.goto(origin_b + "/" + "/".join(url_a.split("/")[3:]), wait_until="networkidle"); b_pg.wait_for_timeout(2500)
    ok("A's portfolio URL on B's subdomain is not found", "not found" in b_pg.locator("main").inner_text().lower())
    code = b_pg.evaluate("""async (u) => { const r = await fetch(u, {headers: {Authorization: 'Bearer ' + localStorage.getItem('climascope.token')}}); return r.status }""",
                         "http://localhost:8100/api/portfolios/" + url_a.rsplit("/", 1)[1] + "/report.pdf")
    ok("B cannot download A's report", code == 404, code)

    # ---- team and roles ----
    a_pg.goto(slug_a + "/team", wait_until="networkidle")
    a_pg.get_by_test_id("add-user").click()
    a_pg.get_by_test_id("user-name").fill("Vera Viewer"); a_pg.get_by_test_id("user-email").fill(VERA)
    a_pg.get_by_test_id("user-password").fill("viewer-pass-123"); a_pg.get_by_test_id("user-role").select_option("viewer")
    a_pg.get_by_test_id("user-save").click()
    try: a_pg.get_by_test_id("user-row").nth(1).wait_for(timeout=10000)
    except Exception: pass
    ok("teammate listed", a_pg.get_by_test_id("user-row").count() == 2)
    b_pg.goto(origin_b + "/team", wait_until="networkidle"); b_pg.wait_for_timeout(1200)
    ok("B's team list excludes A's people", VERA not in b_pg.locator("main").inner_text())

    v_pg = new_page(b)
    login(v_pg, VERA, "viewer-pass-123", base=slug_a); v_pg.wait_for_selector("[data-testid=user-chip]", timeout=20000)
    ok("viewer signs in on A's subdomain", origin(v_pg) == slug_a)
    ok("viewer has no 'New portfolio' button", v_pg.get_by_text("New portfolio").count() == 0 and v_pg.get_by_test_id("try-sample").count() == 0)
    v_pg.goto(url_a, wait_until="networkidle"); v_pg.wait_for_selector("[data-testid=kpi-overall]", timeout=30000)
    ok("viewer cannot edit", v_pg.get_by_test_id("add-site").count() == 0)
    # the viewer's account does not work on B's subdomain
    w_pg = new_page(b); login(w_pg, VERA, "viewer-pass-123", base=origin_b)
    w_pg.wait_for_selector("[data-testid=login-error]", timeout=10000)
    ok("A's user is refused on B's subdomain", "incorrect" in w_pg.get_by_test_id("login-error").inner_text().lower())

    # ---- sign out goes back to the app domain ----
    a_pg.get_by_test_id("user-chip").click(); a_pg.get_by_test_id("sign-out").click(); a_pg.wait_for_url(re.compile(r"app\.localhost.*/login"), timeout=10000)
    ok("sign-out returns to app.localhost/login", a_pg.url.startswith(APP))
    a_pg.goto(url_a, wait_until="networkidle"); a_pg.wait_for_url(re.compile("/login"), timeout=8000)
    ok("signed-out user cannot open a portfolio", "/login" in a_pg.url)
    login(a_pg, email_a, "e2e-password-1"); a_pg.wait_for_selector("[data-testid=user-chip]", timeout=30000)
    ok("sign in again returns to the workspace subdomain", origin(a_pg) == slug_a)
    b.close()
print("\nFAILED:", [c for c, v in checks if not v] or "none"); print("PAGE ERRORS:", errors or "none")
