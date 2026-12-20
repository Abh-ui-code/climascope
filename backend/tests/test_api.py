import time

from conftest import needs_layers


def test_health_and_meta(client):
    assert client.get("/api/health").json()["status"] == "ok"
    meta = client.get("/api/meta").json()
    assert {"flood", "heat", "cyclone", "drought"} <= set(meta["hazards"])
    assert len(meta["keys"]) == 5
    m = client.get("/api/methodology").json()
    assert m["method_version"] and m["ifrs_s2"] and m["data_sources"] and m["limitations"]


def test_assess_validation(client):
    assert client.post("/api/assess", json={"geometry": {"type": "Point", "coordinates": [200, 0]}}).status_code == 422
    assert client.post("/api/assess", json={"geometry": {"type": "LineString", "coordinates": [[0, 0], [1, 1]]}}).status_code == 422
    huge = {"type": "Polygon", "coordinates": [[[-60, -30], [60, -30], [60, 60], [-60, 60], [-60, -30]]]}
    r = client.post("/api/assess", json={"geometry": huge})
    assert r.status_code == 422 and "too large" in r.text.lower()


def test_unknown_portfolio_404(client):
    assert client.get("/api/portfolios/nope").status_code == 404
    assert client.get("/api/portfolios/nope/summary?key=baseline").status_code == 404


def test_upload_rejects_garbage(client):
    r = client.post("/api/portfolios", files={"file": ("a.csv", b"foo,bar\n1,2\n", "text/csv")})
    assert r.status_code == 422 and r.json()["detail"]


@needs_layers
def test_assess_point(client):
    r = client.post("/api/assess", json={"geometry": {"type": "Point", "coordinates": [-80.19, 25.76]}, "asset_type": "office"})
    assert r.status_code == 200
    d = r.json()
    assert d["facts"]["country"] == "United States"
    base = d["keys"]["baseline"]["hazards"]["cyclone"]
    assert base["metric"]["mid"] > 30          # Miami sits in the Atlantic hurricane belt
    assert 1 <= d["keys"]["ssp585_2050"]["overall"]["score"]["mid"] <= 5


@needs_layers
def test_portfolio_lifecycle(client):
    csv = b"name,lat,lon,asset_type,value\nMumbai,19.07,72.87,factory,100\nRotterdam,51.92,4.47,warehouse,50\nNowhere,,,office,10\n"
    r = client.post("/api/portfolios", files={"file": ("p.csv", csv, "text/csv")}, data={"name": "T", "entity": "E"})
    assert r.status_code in (200, 201), r.text
    pid = r.json()["id"]
    assert r.json()["status"] == "draft" and r.json()["needs_review"] == 1

    # fix the missing site, then run
    sites = client.get(f"/api/portfolios/{pid}/sites", params={"geo": "review"}).json()["items"]
    sid = sites[0]["id"]
    assert client.patch(f"/api/portfolios/{pid}/sites/{sid}", json={"lat": 48.85, "lon": 2.35}).status_code == 200
    assert client.post(f"/api/portfolios/{pid}/assess").status_code in (200, 202)
    for _ in range(60):
        pf = client.get(f"/api/portfolios/{pid}").json()
        if pf["status"] in ("complete", "failed"):
            break
        time.sleep(1)
    assert pf["status"] == "complete", pf.get("error")

    s = client.get(f"/api/portfolios/{pid}/summary", params={"key": "ssp585_2050"}).json()
    assert s["assessed"] == 3 and 1 <= s["overall"]["avg_score"] <= 5
    assert {h["hazard"] for h in s["hazards"]} >= {"flood", "cyclone", "drought"}
    assert set(s["trend"]["overall"]) == {"baseline", "ssp245_2030", "ssp245_2050", "ssp585_2030", "ssp585_2050"}

    g = client.get(f"/api/portfolios/{pid}/geojson", params={"key": "baseline", "hazard": "overall"}).json()
    assert len(g["features"]) == 3

    # filtering, sorting, paging
    t = client.get(f"/api/portfolios/{pid}/sites", params={"key": "baseline", "q": "rotter"}).json()
    assert t["total"] == 1
    t = client.get(f"/api/portfolios/{pid}/sites", params={"key": "baseline", "sort": "score", "order": "desc", "page_size": 2}).json()
    assert len(t["items"]) == 2 and t["items"][0]["scores"]["overall"] >= t["items"][1]["scores"]["overall"]

    # reports
    pdf = client.get(f"/api/portfolios/{pid}/report.pdf")
    assert pdf.status_code == 200 and pdf.content[:4] == b"%PDF"
    xlsx = client.get(f"/api/portfolios/{pid}/report.xlsx")
    assert xlsx.status_code == 200 and xlsx.content[:2] == b"PK"

    # edit -> re-scored immediately; delete
    assert client.patch(f"/api/portfolios/{pid}/sites/{sid}", json={"asset_type": "data_centre"}).status_code == 200
    detail = client.get(f"/api/portfolios/{pid}/sites/{sid}").json()
    assert detail["result"]["asset_type"] == "data_centre"
    assert client.delete(f"/api/portfolios/{pid}/sites/{sid}").status_code == 204
    assert client.delete(f"/api/portfolios/{pid}").status_code == 204
    assert client.get(f"/api/portfolios/{pid}").status_code == 404
