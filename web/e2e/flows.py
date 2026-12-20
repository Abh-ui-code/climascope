"""Interactive flows: upload -> review -> assess; quick assess (pin / polygon / GeoJSON); dark mode.
Run: backend/.venv/bin/python web/e2e/flows.py   (API :8100, web :3100)"""
import re, tempfile, json
from pathlib import Path
from playwright.sync_api import sync_playwright
from common import register, origin

WEB = "http://localhost:3100"
SHOTS = Path(__file__).parent / "shots"
errors, checks = [], []
def ok(name, cond, extra=""):
    checks.append((name, bool(cond))); print(("PASS " if cond else "FAIL ") + name, extra)

CSV = """Site Name,Address,Latitude,Longitude,Asset Type,Value
Chennai Plant,,13.0827,80.2707,factory,50000000
Rotterdam Depot,"Rotterdam, Netherlands",,,warehouse,20000000
Mystery Site,Zzzxqv Nowhereville,,,office,5000000
Bad Coords,,123,500,office,1000000
Miami Office,,25.7617,-80.1918,office,30000000
"""

def main():
    global WEB
    tmp = Path(tempfile.mkdtemp()) / "sites.csv"; tmp.write_text(CSV)
    with sync_playwright() as p:
        b = p.chromium.launch(channel="chrome", headless=True)
        pg = b.new_context(viewport={"width": 1440, "height": 900}).new_page()
        pg.on("console", lambda m: m.type == "error" and errors.append(f"console: {m.text[:160]}"))
        pg.on("pageerror", lambda e: errors.append(f"pageerror: {e}"))

        register(pg); WEB = origin(pg)
        # ---- upload ----
        pg.goto(WEB + "/portfolios/new", wait_until="networkidle")
        pg.get_by_test_id("file-input").set_input_files(str(tmp))
        ok("file name shown", "sites.csv" in pg.get_by_test_id("file-name").inner_text())
        pg.get_by_test_id("upload-submit").click()
        pg.wait_for_url(re.compile(r"/portfolios/\w+$"), timeout=30000)
        pg.wait_for_selector("[data-testid=review-row]", timeout=20000); pg.wait_for_timeout(2500)
        pg.screenshot(path=SHOTS / "10-review.png")
        rows = pg.get_by_test_id("review-row")
        ok("review lists rows needing attention", rows.count() >= 2, f"({rows.count()})")
        txt = pg.locator("main").inner_text()
        ok("mystery site flagged", "Mystery Site" in txt)

        # fix Mystery Site by typing coordinates
        row = pg.get_by_test_id("review-row").filter(has_text="Mystery Site").first
        row.get_by_label("Latitude").fill("48.8566"); row.get_by_label("Longitude").fill("2.3522"); row.get_by_label("Longitude").press("Enter")
        pg.wait_for_timeout(1500)
        ok("fixed row leaves review list", pg.get_by_test_id("review-row").filter(has_text="Mystery Site").count() == 0)

        # run
        pg.get_by_test_id("run-assessment").click()
        pg.wait_for_selector("[data-testid=kpi-overall]", timeout=90000); pg.wait_for_timeout(2500)
        pg.screenshot(path=SHOTS / "11-upload-results.png", full_page=True)
        ok("results shown", pg.get_by_test_id("kpi-overall").is_visible())

        # scenario switch updates URL
        pg.locator("[data-key=ssp245_2030]").click(); pg.wait_for_timeout(800)
        ok("scenario in URL", "key=ssp245_2030" in pg.url, pg.url)
        pg.get_by_test_id("tab-sites").click(); pg.get_by_test_id("site-search").fill("miami"); pg.wait_for_timeout(1200)
        ok("search filters sites", pg.get_by_test_id("site-row").count() == 1)

        # ---- quick assess ----
        pg.goto(WEB + "/assess", wait_until="networkidle"); pg.wait_for_selector("[data-testid=map][data-ready=true]", timeout=20000)
        m = pg.get_by_test_id("map").bounding_box()
        pg.mouse.click(m["x"] + m["width"] * 0.6, m["y"] + m["height"] * 0.5)
        pg.wait_for_selector("[data-testid=assess-overall]", timeout=30000); pg.wait_for_timeout(2000)
        pg.screenshot(path=SHOTS / "12-assess-point.png")
        ok("point assessed", pg.get_by_test_id("assess-overall").is_visible())

        # oversize polygon (whole-map) must be refused with a readable message
        pg.get_by_test_id("tool-polygon").click()
        for fx, fy in [(0.30, 0.30), (0.70, 0.30), (0.70, 0.70), (0.30, 0.70)]:
            pg.mouse.click(m["x"] + m["width"] * fx, m["y"] + m["height"] * fy); pg.wait_for_timeout(150)
        pg.get_by_test_id("draw-finish").click(); pg.wait_for_timeout(2500)
        ok("oversize polygon refused with message", pg.get_by_text(re.compile("km", re.I)).count() > 0 and pg.locator("[role=alert]").count() > 0)
        pg.screenshot(path=SHOTS / "13b-assess-too-big.png")
        # small polygon after zooming in
        pg.goto(WEB + "/assess?lat=51.92&lon=4.47", wait_until="networkidle"); pg.wait_for_selector("[data-testid=map][data-ready=true]", timeout=20000); pg.wait_for_timeout(2500)
        m = pg.get_by_test_id("map").bounding_box()
        pg.get_by_test_id("tool-polygon").click()
        for fx, fy in [(0.40, 0.40), (0.50, 0.40), (0.50, 0.50), (0.40, 0.50)]:
            pg.mouse.click(m["x"] + m["width"] * fx, m["y"] + m["height"] * fy); pg.wait_for_timeout(150)
        pg.get_by_test_id("draw-finish").click()
        pg.wait_for_selector("[data-testid=assess-overall]", timeout=30000); pg.wait_for_timeout(1500); pg.screenshot(path=SHOTS / "13-assess-polygon.png")
        loc = pg.get_by_test_id("assess-location").inner_text()
        ok("polygon assessed (area shown)", "km²" in loc, loc)

        pg.get_by_test_id("tool-paste").click()
        pg.get_by_test_id("paste-box").fill("not json"); pg.get_by_test_id("paste-apply").click()
        ok("bad GeoJSON rejected", pg.get_by_test_id("paste-error").is_visible())
        pg.get_by_test_id("paste-box").fill(json.dumps({"type": "Polygon", "coordinates": [[[4.40, 51.90], [4.52, 51.90], [4.52, 51.96], [4.40, 51.96], [4.40, 51.90]]]}))
        pg.get_by_test_id("paste-apply").click(); pg.wait_for_timeout(3500)
        loc = pg.get_by_test_id("assess-location").inner_text()
        ok("pasted polygon assessed", "km²" in loc, loc)
        pg.get_by_test_id("assess-overlay").select_option("flood"); pg.wait_for_timeout(3000)
        pg.screenshot(path=SHOTS / "14-assess-overlay.png")

        # ---- dark mode ----
        pg.goto(WEB, wait_until="networkidle")
        pg.locator("button[aria-label*='theme' i]").first.click(); pg.wait_for_timeout(600)
        dark = pg.evaluate("document.documentElement.classList.contains('dark')")
        if not dark:
            pg.locator("[role=menuitem]").filter(has_text="Dark").first.click(); pg.wait_for_timeout(600)
        ok("dark mode on", pg.evaluate("document.documentElement.classList.contains('dark')"))
        pg.goto(WEB + "/methodology", wait_until="networkidle"); pg.screenshot(path=SHOTS / "15-dark-method.png")
        b.close()
    bad = [c for c, v in checks if not v]
    print("\nFAILED:", bad or "none"); print("CONSOLE ERRORS:", errors or "none")
main()
