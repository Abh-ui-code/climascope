import io
import json

import pytest

from app.services import geocode
from app.services.ingest import IngestError, parse_upload

CSV = b"""Site Name,Address,Latitude,Longitude,Asset Type,Value
A,,13.08,80.27,Factory,1000
B,"Rotterdam, Netherlands",,,Warehouse,2000
C,,,,office,
D,,95,10,office,1
"""


def test_csv_with_aliases_and_geocoding():
    p = parse_upload("sites.csv", CSV)
    names = {s.name: s for s in p.sites}
    assert set(names) == {"A", "B", "C", "D"}
    assert names["A"].asset_type == "factory" and (names["A"].geo_status or "ok") == "ok"
    assert names["B"].lat is not None and "Matched to" in (names["B"].geo_note or "")   # city-level match is annotated
    assert names["C"].geo_status == "failed"
    assert names["D"].geo_status == "failed"                                    # latitude out of range
    assert p.issues


def test_geojson_upload():
    gj = {"type": "FeatureCollection", "features": [
        {"type": "Feature", "properties": {"name": "P"}, "geometry": {"type": "Point", "coordinates": [4.47, 51.92]}},
        {"type": "Feature", "properties": {"name": "Q"}, "geometry": {"type": "Polygon", "coordinates": [[[4.4, 51.9], [4.5, 51.9], [4.5, 52.0], [4.4, 52.0], [4.4, 51.9]]]}},
    ]}
    p = parse_upload("x.geojson", json.dumps(gj).encode())
    assert len(p.sites) == 2 and any(s.geometry for s in p.sites)


def test_xlsx_upload():
    import pandas as pd
    buf = io.BytesIO()
    pd.DataFrame({"name": ["X"], "lat": [48.85], "lon": [2.35]}).to_excel(buf, index=False)
    p = parse_upload("x.xlsx", buf.getvalue())
    assert p.sites[0].name == "X" and (p.sites[0].geo_status or "ok") == "ok"


@pytest.mark.parametrize("name,data", [("a.csv", b""), ("a.csv", b"foo,bar\n1,2\n"), ("a.txt", b"hello")])
def test_bad_files_rejected(name, data):
    with pytest.raises(IngestError):
        parse_upload(name, data)


def test_offline_geocoder():
    hit = geocode.geocode_offline("Chennai, India")
    assert hit and abs(hit.lat - 13.08) < 0.3 and abs(hit.lon - 80.27) < 0.3
    assert geocode.geocode_offline("Zzzxqv Nowhereville") is None
    assert any("Rotterdam" in h.label for h in geocode.search("Rotter"))
