#!/usr/bin/env python3
"""Download the open datasets ClimaScope needs (resumable, parallel).

Everything lands in data/raw (a symlink to wherever you keep raw data).
Heat data (NEX-GDDP-CMIP6, ~245 MB per model-year) is NOT fetched here: the heat
pipeline streams each file, reduces it to a small layer and deletes it.

Usage:  python scripts/download_data.py [flood|storm|geonames|all]
"""
from __future__ import annotations

import sys
import urllib.request
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

ROOT = Path(__file__).resolve().parents[1]
RAW = ROOT / "data" / "raw"

FLOOD_BASE = "https://aqueduct.wridata.org/AqueductFloods20"
FLOOD_MODELS = ["00000NorESM1-M", "0000GFDL-ESM2M", "0000HadGEM2-ES"]  # 3 of the 5 GCMs -> low/mid/high spread
RIVER = [
    f"inunriver_{rcp}_{m}_{yr}_rp00100.tif"
    for rcp in ("rcp4p5", "rcp8p5") for yr in (2030, 2050) for m in FLOOD_MODELS
]
COAST = ["inuncoast_historical_nosub_hist_rp0100_0.tif"] + [
    f"inuncoast_{rcp}_nosub_{yr}_rp0100_0.tif" for rcp in ("rcp4p5", "rcp8p5") for yr in (2030, 2050)
]
FLOOD_BASELINE = "inunriver_historical_000000000WATCH_1980_rp00100.tif"

_4TU = "https://data.4tu.nl/file/98900e17-8e01-4d70-b3b6-ca1a1da2f194"
STORM_FUTURE = {  # 4TU.ResearchData doi:10.4121/14237678 (CC0): 3 of 4 GCM-driven sets -> low/mid/high
    "CMCC": f"{_4TU}/bdc3820c-7b7e-41de-8def-792f50b06c49",
    "CNRM": f"{_4TU}/3b08e6a8-2824-435f-a141-9509a9922cfe",
    "HADGEM": f"{_4TU}/f35142d6-d858-4874-9a51-2dc08462d45f",
}
GEONAMES = "https://download.geonames.org/export/dump/cities15000.zip"  # CC BY 4.0


def fetch(url: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    have = dest.stat().st_size if dest.exists() else 0
    req = urllib.request.Request(url, headers={"User-Agent": "climascope-data-pipeline/1.0"})
    if have:
        req.add_header("Range", f"bytes={have}-")
    try:
        with urllib.request.urlopen(req, timeout=60) as r:
            if have and r.status == 200:  # server ignored Range -> restart
                have = 0
            total = int(r.headers.get("Content-Length", 0)) + have
            if have and have >= total > 0:
                print(f"  ✓ {dest.name} (already complete)")
                return
            with open(dest, "ab" if have else "wb") as f:
                while chunk := r.read(1 << 20):
                    f.write(chunk)
    except urllib.error.HTTPError as e:
        if e.code == 416:
            print(f"  ✓ {dest.name} (already complete)")
            return
        raise
    print(f"  ✓ {dest.name} {dest.stat().st_size/1e6:.0f} MB")


def flood() -> None:
    print("Aqueduct Floods v2 (WRI, CC BY 4.0)")
    jobs = [(f"{FLOOD_BASE}/{n}", RAW / "aqueduct-floods" / n) for n in [FLOOD_BASELINE, *RIVER, *COAST]]
    with ThreadPoolExecutor(3) as ex:
        list(ex.map(lambda j: fetch(*j), jobs))


def geonames() -> None:
    print("GeoNames cities15000 (CC BY 4.0)")
    fetch(GEONAMES, RAW / "geonames" / "cities15000.zip")


def storm() -> None:
    print("STORM future-climate tracks (4TU, CC0)")
    with ThreadPoolExecutor(3) as ex:
        list(ex.map(lambda kv: fetch(kv[1], RAW / "storm-future" / f"{kv[0]}.zip"), STORM_FUTURE.items()))


if __name__ == "__main__":
    what = sys.argv[1] if len(sys.argv) > 1 else "all"
    for name, fn in {"flood": flood, "geonames": geonames, "storm": storm}.items():
        if what in ("all", name):
            fn()
