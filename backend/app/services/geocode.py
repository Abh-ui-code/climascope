"""Offline city-level geocoder (GeoNames) with an optional self-hosted Nominatim fallback.

The public Nominatim server bans bulk geocoding, so it is OFF unless CLIMASCOPE_NOMINATIM_URL points
at your own instance.  Anything not found is returned as `needs_review` for the user to place on the map.
"""
from __future__ import annotations

import json
import urllib.parse
import urllib.request
from dataclasses import dataclass
from functools import lru_cache

import pandas as pd

from app.config import get_settings
from app.pipeline.build_gazetteer import norm

S = get_settings()


@dataclass
class GeoHit:
    lat: float
    lon: float
    label: str
    country: str
    source: str  # gazetteer | nominatim
    precision: str  # city | street
    confidence: float


@lru_cache(maxsize=1)
def _gaz() -> dict[str, list[tuple]]:
    p = S.layers_dir / "gazetteer.csv.gz"
    if not p.exists():
        return {}
    df = pd.read_csv(p, keep_default_na=False)
    idx: dict[str, list[tuple]] = {}
    for r in df.itertuples(index=False):
        idx.setdefault(r.key, []).append((r.name, r.cc, r.lat, r.lon, r.pop))
    return idx


COUNTRY_CODES = {  # common country names -> ISO2 (used only to disambiguate city names)
    "india": "IN", "united states": "US", "usa": "US", "us": "US", "united kingdom": "GB", "uk": "GB", "england": "GB",
    "china": "CN", "japan": "JP", "germany": "DE", "france": "FR", "italy": "IT", "spain": "ES", "brazil": "BR",
    "mexico": "MX", "canada": "CA", "australia": "AU", "indonesia": "ID", "philippines": "PH", "vietnam": "VN",
    "thailand": "TH", "bangladesh": "BD", "pakistan": "PK", "nigeria": "NG", "egypt": "EG", "south africa": "ZA",
    "netherlands": "NL", "singapore": "SG", "uae": "AE", "united arab emirates": "AE", "saudi arabia": "SA",
    "turkey": "TR", "russia": "RU", "south korea": "KR", "korea": "KR", "argentina": "AR", "chile": "CL",
    "colombia": "CO", "peru": "PE", "kenya": "KE", "ethiopia": "ET", "ghana": "GH", "morocco": "MA", "poland": "PL",
    "sweden": "SE", "norway": "NO", "denmark": "DK", "belgium": "BE", "switzerland": "CH", "portugal": "PT",
    "ireland": "IE", "malaysia": "MY", "sri lanka": "LK", "nepal": "NP", "taiwan": "TW", "new zealand": "NZ",
}


def geocode_offline(query: str) -> GeoHit | None:
    gaz = _gaz()
    if not gaz or not query or not query.strip():
        return None
    tokens = [norm(t) for t in query.replace(";", ",").split(",") if norm(t)]
    if not tokens:
        return None
    cc_hint = next((COUNTRY_CODES[t] for t in reversed(tokens) if t in COUNTRY_CODES), None)
    if cc_hint is None and tokens and len(tokens[-1]) == 2:
        cc_hint = tokens[-1].upper()
    cands = []
    for pos, t in enumerate(tokens):
        for name, cc, lat, lon, pop in gaz.get(t, []):
            score = pop ** 0.35 * (3.0 if cc_hint and cc == cc_hint else 1.0) * (1.4 if pos == max(0, len(tokens) - 2) else 1.0)
            cands.append((score, name, cc, lat, lon))
    if not cands:
        # whole query as one key, e.g. "new delhi"
        for name, cc, lat, lon, pop in gaz.get(" ".join(tokens), []):
            cands.append((pop ** 0.35, name, cc, lat, lon))
    if not cands:
        return None
    score, name, cc, lat, lon = max(cands)
    conf = 0.8 if (cc_hint and cc == cc_hint) else 0.6
    return GeoHit(lat, lon, f"{name}, {cc}", cc, "gazetteer", "city", conf)


def geocode_nominatim(query: str) -> GeoHit | None:
    if not S.nominatim_url:
        return None
    url = f"{S.nominatim_url.rstrip('/')}/search?" + urllib.parse.urlencode({"q": query, "format": "json", "limit": 1})
    try:
        req = urllib.request.Request(url, headers={"User-Agent": S.geocoder_user_agent})
        data = json.loads(urllib.request.urlopen(req, timeout=8).read())  # noqa: S310
    except Exception:  # noqa: BLE001
        return None
    if not data:
        return None
    d = data[0]
    return GeoHit(float(d["lat"]), float(d["lon"]), d.get("display_name", query), "", "nominatim", "street", 0.9)


def geocode(query: str) -> GeoHit | None:
    return geocode_nominatim(query) or geocode_offline(query)


def search(query: str, limit: int = 6) -> list[GeoHit]:
    """Autocomplete-style candidates for the 'find a place' box."""
    gaz = _gaz()
    t = norm(query)
    if not gaz or len(t) < 2:
        return []
    rows = []
    for key, items in gaz.items():
        if key.startswith(t):
            rows.extend(items)
    rows = sorted(set(rows), key=lambda r: -r[4])[:limit]
    return [GeoHit(lat, lon, f"{name}, {cc}", cc, "gazetteer", "city", 0.7) for name, cc, lat, lon, _ in rows]
