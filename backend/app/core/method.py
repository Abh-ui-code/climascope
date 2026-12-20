"""The scoring method, in one versioned place.

Everything a reader needs to reproduce a score a year later lives here: thresholds, vulnerability
factors, the formula constants and the IFRS S2 mapping.  The API serves this module verbatim at
/api/methodology, so the web app's method note can never drift from the code.
"""
from __future__ import annotations

from bisect import bisect_right

from app.config import get_settings

METHOD_VERSION = get_settings().method_version

# --- scenarios / time points ------------------------------------------------------------
BASELINE = "baseline"
KEYS = ["baseline", "ssp245_2030", "ssp245_2050", "ssp585_2030", "ssp585_2050"]
SCENARIOS = {
    "ssp245": {"label": "SSP2-4.5", "name": "Middle of the road", "short": "Moderate emissions"},
    "ssp585": {"label": "SSP5-8.5", "name": "High emissions", "short": "High emissions"},
}
YEARS = [2030, 2050]


def key_label(key: str) -> str:
    if key == BASELINE:
        return "Baseline (~2020)"
    s, y = key.split("_")
    return f"{SCENARIOS[s]['label']} · {y}"


# --- hazards ------------------------------------------------------------------------------
HAZARDS = ["flood", "heat", "cyclone", "drought"]

HAZARD_META = {
    "flood": {
        "label": "Flood", "kind": "acute", "icon": "waves",
        "metric": "1-in-100-year flood depth (river + coastal)", "unit": "m",
        "thresholds": [0.05, 0.3, 0.75, 1.5],
        "bands": ["< 0.05 m", "0.05 – 0.3 m", "0.3 – 0.75 m", "0.75 – 1.5 m", "≥ 1.5 m"],
        "sources": ["WRI Aqueduct Floods v2"],
        "note": "Worst cell within ~2 km of the site (inside the polygon for areas). Unprotected: flood defences are not modelled.",
    },
    "heat": {
        "label": "Extreme heat", "kind": "acute + chronic", "icon": "thermometer",
        "metric": "Days per year above 35 °C", "unit": "days",
        "thresholds": [1, 10, 30, 90],
        "bands": ["< 1 day", "1 – 10 days", "10 – 30 days", "30 – 90 days", "≥ 90 days"],
        "sources": ["NASA NEX-GDDP-CMIP6"],
        "note": "Daily maximum temperature, 0.25° (~25 km) grid; median of three climate models, low/high = model range.",
    },
    "cyclone": {
        "label": "Tropical cyclone", "kind": "acute", "icon": "wind",
        "metric": "1-in-100-year sustained wind speed", "unit": "m/s",
        "thresholds": [17.5, 33, 45, 58],
        "bands": ["< 17.5 m/s", "17.5 – 33 m/s (tropical storm)", "33 – 45 m/s (Cat 1–2)", "45 – 58 m/s (Cat 3)", "≥ 58 m/s (Cat 4–5)"],
        "sources": ["STORM synthetic cyclones", "IBTrACS"],
        "note": "10,000 simulated years per basin, 0.5° grid. Outside tropical-cyclone basins the hazard is zero, not missing.",
    },
    "drought": {
        "label": "Drought & water stress", "kind": "chronic", "icon": "droplets",
        "metric": "Water stress (withdrawals ÷ supply); drought risk score", "unit": "%",
        "thresholds": [0.10, 0.20, 0.40, 0.80],
        "bands": ["< 10 %", "10 – 20 %", "20 – 40 %", "40 – 80 %", "≥ 80 %"],
        "drought_thresholds": [1.0, 2.0, 3.0, 4.0],
        "sources": ["WRI Aqueduct 4.0"],
        "note": "Hazard band = the higher of the water-stress band and the Aqueduct drought-risk band (0–5 score cut at 1/2/3/4). Sub-basin resolution.",
    },
}


def band_of(hazard: str, value: float | None) -> int | None:
    """Hazard intensity -> band 1..5 against the fixed global thresholds above."""
    if value is None or value != value:
        return None
    return 1 + bisect_right(HAZARD_META[hazard]["thresholds"], value)


def drought_band(score: float | None) -> int | None:
    if score is None or score != score or score < 0:
        return None
    return 1 + bisect_right(HAZARD_META["drought"]["drought_thresholds"], score)


# --- vulnerability: multiplier on how far a band is above 1 (expert-set assumption) -------------
ASSET_TYPES = {
    "office": "Office", "factory": "Factory / plant", "warehouse": "Warehouse / logistics",
    "data_centre": "Data centre", "farm": "Farm / agriculture", "retail": "Retail / store",
}
VULNERABILITY = {  # 0.5 (resilient) .. 1.5 (highly sensitive)
    "office":      {"flood": 1.0, "heat": 0.8, "cyclone": 0.9, "drought": 0.6},
    "factory":     {"flood": 1.2, "heat": 1.1, "cyclone": 1.1, "drought": 1.2},
    "warehouse":   {"flood": 1.2, "heat": 0.9, "cyclone": 1.3, "drought": 0.5},
    "data_centre": {"flood": 1.3, "heat": 1.5, "cyclone": 1.0, "drought": 1.2},
    "farm":        {"flood": 1.1, "heat": 1.3, "cyclone": 1.1, "drought": 1.5},
    "retail":      {"flood": 1.0, "heat": 0.9, "cyclone": 1.2, "drought": 0.6},
}
DEFAULT_ASSET = "office"

ASSET_ALIASES = {
    "plant": "factory", "manufacturing": "factory", "mill": "factory", "factory": "factory", "industrial": "factory",
    "warehouse": "warehouse", "logistics": "warehouse", "depot": "warehouse", "distribution": "warehouse",
    "datacenter": "data_centre", "data center": "data_centre", "data centre": "data_centre", "dc": "data_centre",
    "farm": "farm", "agriculture": "farm", "plantation": "farm", "agri": "farm", "ranch": "farm",
    "retail": "retail", "store": "retail", "shop": "retail", "mall": "retail", "outlet": "retail",
    "office": "office", "hq": "office", "headquarters": "office", "branch": "office",
}


def normalise_asset(text: str | None) -> str | None:
    if not text:
        return None
    t = str(text).strip().lower().replace("_", " ").replace("-", " ")
    if t in ASSET_ALIASES:
        return ASSET_ALIASES[t]
    for k, v in ASSET_ALIASES.items():
        if k in t:
            return v
    return None


# --- scoring -------------------------------------------------------------------------------------
OVERALL_MAX_WEIGHT = 0.6  # overall = 0.6 * worst hazard + 0.4 * mean of hazards  (assumption, to be confirmed)
HIGH_RISK_MIN = 4  # "vulnerable" asset = rounded score of 4 or 5

LEVELS = {1: "Low", 2: "Moderate", 3: "Elevated", 4: "High", 5: "Very high"}


def site_score(band: int | None, vulnerability: float) -> float | None:
    """score = 1 + (band - 1) x vulnerability, kept on the 1..5 scale."""
    if band is None:
        return None
    return round(min(5.0, max(1.0, 1.0 + (band - 1) * vulnerability)), 2)


def overall_score(scores: dict[str, float | None]) -> float | None:
    vals = [v for v in scores.values() if v is not None]
    if not vals:
        return None
    return round(OVERALL_MAX_WEIGHT * max(vals) + (1 - OVERALL_MAX_WEIGHT) * sum(vals) / len(vals), 2)


def to_level(score: float | None) -> int | None:
    """Displayed integer score: round half up."""
    return None if score is None else int(min(5, max(1, int(score + 0.5))))


# --- IFRS S2 ----------------------------------------------------------------------------------------------
IFRS_S2 = [
    {"requirement": "Climate-related physical risks: acute and chronic (IFRS S2 ¶10(b), ¶B11–B12)",
     "provides": "Per-hazard scores split into acute (flood, tropical cyclone, heat waves) and chronic (heat trend, water stress)."},
    {"requirement": "Time horizons: short, medium and long term (¶10(a), ¶B1)",
     "provides": "Baseline (~2020), 2030 and 2050, each shown as change from baseline."},
    {"requirement": "Scenario analysis and climate resilience (¶22)",
     "provides": "SSP2-4.5 versus SSP5-8.5 comparison with a low / middle / high model range."},
    {"requirement": "Assets vulnerable to physical risk: amount and percentage (cross-industry metric ¶29(b))",
     "provides": "Count and share of sites, and of asset value, scored 4 or 5 - per hazard and for any hazard."},
    {"requirement": "Concentration of risk (¶B8–B9)",
     "provides": "Portfolio roll-up by country, asset type and hazard, weighted by asset value."},
]

DATA_SOURCES = [
    {"name": "NEX-GDDP-CMIP6 (NASA)", "used_for": "Extreme heat (days above 35 °C)", "resolution": "~25 km, daily", "licence": "CC0 (since Sept 2022)",
     "status": "checked", "attribution": "NASA Earth Exchange Global Daily Downscaled Projections (NEX-GDDP-CMIP6)."},
    {"name": "WRI Aqueduct 4.0", "used_for": "Water stress and drought risk (baseline and projected)", "resolution": "Sub-basin (HydroBASINS level 6)", "licence": "CC BY 4.0",
     "status": "checked", "attribution": "Source: WRI Aqueduct, accessed on {date}."},
    {"name": "WRI Aqueduct Floods v2", "used_for": "River and coastal flood depth, 1-in-100-year", "resolution": "~1 km", "licence": "CC BY 4.0",
     "status": "checked", "attribution": "Source: WRI Aqueduct, accessed on {date}."},
    {"name": "STORM synthetic tropical cyclones (4TU.ResearchData)", "used_for": "Cyclone wind return periods, present and future", "resolution": "Tracks → 0.5° grid", "licence": "CC0 (4TU record; brief listed CC BY 4.0)",
     "status": "to_confirm", "attribution": "Bloemendaal et al. (2020), Scientific Data 7:40; STORM, 4TU.ResearchData."},
    {"name": "IBTrACS v04r01 (NOAA NCEI)", "used_for": "Observed storm history near each site; validation of STORM", "resolution": "6-hourly track points", "licence": "US public domain",
     "status": "to_confirm", "attribution": "Knapp et al., IBTrACS v04r01, NOAA National Centers for Environmental Information."},
    {"name": "GeoNames cities (pop. > 15,000)", "used_for": "Offline address → city-level coordinates", "resolution": "City centroid", "licence": "CC BY 4.0",
     "status": "to_confirm", "attribution": "Contains data from GeoNames (geonames.org)."},
    {"name": "OpenStreetMap", "used_for": "Basemap tiles", "resolution": "-", "licence": "ODbL; public tile servers are not for production traffic",
     "status": "to_confirm", "attribution": "© OpenStreetMap contributors."},
    {"name": "Copernicus ERA5", "used_for": "Planned: observed heat baseline", "resolution": "9–31 km", "licence": "Copernicus licence (commercial use, attribution)",
     "status": "planned", "attribution": "Contains modified Copernicus Climate Change Service information."},
    {"name": "JRC global river flood hazard maps", "used_for": "Planned: second flood source to cross-check Aqueduct", "resolution": "~90 m", "licence": "CC BY 4.0",
     "status": "planned", "attribution": "European Commission Joint Research Centre."},
    {"name": "NGFS scenarios", "used_for": "Planned: scenario alignment with lenders; transition risk", "resolution": "Country / region", "licence": "Terms not stated; some inputs not open",
     "status": "planned", "attribution": "-"},
    {"name": "ThinkHazard (GFDRR)", "used_for": "Planned: plain-language sense check", "resolution": "Admin area", "licence": "Not confirmed",
     "status": "planned", "attribution": "-"},
]

KNOWN_LIMITATIONS = [
    "Flood layers are unprotected 1-in-100-year maps at ~1 km: they do not model flood defences, drainage or building design.",
    "RCP4.5 / RCP8.5 flood files are used as the closest match to SSP2-4.5 / SSP5-8.5.",
    "Aqueduct's middle projected scenario is SSP3-RCP7.0; it stands in for SSP2-4.5 for water stress.",
    "STORM future tracks exist for a single high-emission period; SSP2-4.5 cyclone hazard is a 50/50 blend of present and future.",
    "Heat uses one representative year per climate model (three models); a 20-year window is planned for v1.1.",
    "Addresses are geocoded to city centroids offline; send latitude/longitude for site-level accuracy.",
    "Vulnerability multipliers and the overall-score weighting are expert assumptions, versioned with the method.",
]
