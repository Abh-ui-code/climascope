"""Browser smoke test: python web/e2e/smoke.py  (needs API on :8100 and web on :3100)."""
import sys, re
from pathlib import Path
from playwright.sync_api import sync_playwright
from common import register, origin

WEB = "http://localhost:3100"
SHOTS = Path(__file__).parent / "shots"
errors: list[str] = []

def main():
    global WEB
    with sync_playwright() as p:
        b = p.chromium.launch(channel="chrome", headless=True)
        ctx = b.new_context(viewport={"width": 1440, "height": 900})
        pg = ctx.new_page()
        pg.on("console", lambda m: m.type == "error" and errors.append(f"console: {m.text[:200]}"))
        pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))

        pg.goto(WEB + "/login", wait_until="networkidle"); pg.screenshot(path=SHOTS / "00-login.png")
        pg.goto(WEB + "/register", wait_until="networkidle"); pg.screenshot(path=SHOTS / "00-register.png")
        register(pg); WEB = origin(pg)
        pg.wait_for_timeout(1500); pg.screenshot(path=SHOTS / "01-dashboard.png")
        pg.get_by_test_id("try-sample").first.click()
        pg.wait_for_url(re.compile(r"/portfolios/\w+"), timeout=20000)
        print("sample ->", pg.url)
        pg.wait_for_selector("[data-testid=kpi-overall], [data-testid=review-ready], [data-testid=assessing]", state="attached", timeout=30000)
        pg.wait_for_selector("[data-testid=kpi-overall]", timeout=90000)
        pg.wait_for_timeout(3000)
        pg.screenshot(path=SHOTS / "02-overview.png", full_page=True)
        for t in ["map", "sites", "rollups", "ifrs"]:
            pg.get_by_test_id(f"tab-{t}").click(); pg.wait_for_timeout(2500)
            pg.screenshot(path=SHOTS / f"03-{t}.png", full_page=(t != "map"))
        pg.get_by_test_id("tab-sites").click()
        pg.get_by_test_id("site-row").first.locator("a").click()
        pg.wait_for_selector("[data-testid=site-overall]", timeout=20000); pg.wait_for_timeout(2500)
        pg.screenshot(path=SHOTS / "04-site.png", full_page=True)
        pg.goto(WEB + "/assess", wait_until="networkidle"); pg.wait_for_timeout(1500)
        pg.screenshot(path=SHOTS / "05-assess-empty.png")
        pg.goto(WEB + "/methodology", wait_until="networkidle"); pg.screenshot(path=SHOTS / "06-method.png", full_page=True)
        b.close()

main()
print("ERRORS:", errors or "none")
