"""Extreme heat from NASA NEX-GDDP-CMIP6 (CC0), streamed from the AWS Open Data bucket.

For each GCM x scenario x time point we download ONE year of daily maximum temperature (~245 MB),
count days above 35 C and the annual hottest day, then delete the file.  Three GCMs give a
low / mid / high spread.  Output (global 0.25 degree, 60S-90N):

  data/layers/heat_<key>.tif   bands: 1 days>35C low  2 mid  3 high   4 hottest day (C, mid)
                                       5 days>40C mid

Scenario files: historical (2014) for the baseline, ssp245 / ssp585 for 2030 and 2050.
Limitation (documented): one representative year per model, so 'mid' is a 3-model median of
single years.  Raise YEARS_PER_KEY to average more years if you have the bandwidth.
"""
from __future__ import annotations

import re
import sys
import urllib.request
from pathlib import Path

import netCDF4
import numpy as np
import rasterio
from rasterio.transform import from_origin

from app.pipeline.common import RAW, SCENARIOS, YEARS, layer_path, update_manifest

BUCKET = "https://nex-gddp-cmip6.s3.us-west-2.amazonaws.com"
MODELS = ["GFDL-ESM4", "MPI-ESM1-2-HR", "MRI-ESM2-0"]
BASELINE_YEAR = 2014
TMP = RAW / "nex-gddp"
KEEP_CACHE = False


def _list(prefix: str) -> list[str]:
    url = f"{BUCKET}/?list-type=2&prefix={prefix}&max-keys=200"
    t = urllib.request.urlopen(url, timeout=60).read().decode()
    return re.findall(r"<Key>([^<]*)</Key>", t)


def _find(model: str, scen: str, year: int) -> str:
    keys = _list(f"NEX-GDDP-CMIP6/{model}/{scen}/r1i1p1f1/tasmax/")
    hit = [k for k in keys if re.search(rf"_{year}(_v[\d.]+)?\.nc$", k)]
    hit.sort(key=lambda k: ("_v" in k, k))  # prefer the unversioned file
    if not hit:
        raise FileNotFoundError(f"{model} {scen} {year}")
    return hit[0]


def _download(key: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    for attempt in range(8):
        have = dest.stat().st_size if dest.exists() else 0
        req = urllib.request.Request(f"{BUCKET}/{key}", headers={"Range": f"bytes={have}-"} if have else {})
        try:
            with urllib.request.urlopen(req, timeout=60) as r, open(dest, "ab" if have else "wb") as f:
                while chunk := r.read(1 << 20):
                    f.write(chunk)
            return
        except Exception as e:  # noqa: BLE001 - retry on any network error
            if getattr(e, "code", 0) == 416:
                return
            print(f"    retry {attempt+1}: {e}", flush=True)
    raise RuntimeError(f"download failed: {key}")


def _stats(path: Path) -> tuple[np.ndarray, np.ndarray, np.ndarray]:
    with netCDF4.Dataset(path) as ds:
        v = ds.variables["tasmax"]
        lat = ds.variables["lat"][:]
        lon = ds.variables["lon"][:]
        n = v.shape[0]
        d35 = np.zeros(v.shape[1:], np.int16)
        d40 = np.zeros(v.shape[1:], np.int16)
        tmax = np.full(v.shape[1:], -999.0, np.float32)
        for i in range(0, n, 73):
            a = np.ma.filled(v[i:i + 73], np.nan).astype(np.float32) - 273.15
            d35 += np.nansum(a > 35.0, axis=0).astype(np.int16)
            d40 += np.nansum(a > 40.0, axis=0).astype(np.int16)
            tmax = np.fmax(tmax, np.nanmax(a, axis=0))
    tmax[tmax < -900] = np.nan
    # -> north-up, longitude -180..180
    order = np.argsort(lat)[::-1]
    shift = int(np.sum(np.asarray(lon) >= 180))
    f = lambda x: np.roll(x[order], shift, axis=1)  # noqa: E731
    return f(d35.astype(np.float32)), f(d40.astype(np.float32)), f(tmax)


def build_key(key: str) -> None:
    out = layer_path(f"heat_{key}.tif")
    if out.exists():
        print(f"  heat_{key}.tif exists, skipping")
        return
    if key == "baseline":
        scen, year = "historical", BASELINE_YEAR
    else:
        s, y = key.split("_")
        scen, year = s, int(y)
    d35s, d40s, tmaxs = [], [], []
    for m in MODELS:
        k = _find(m, scen, year)
        dest = TMP / k.rsplit("/", 1)[-1]
        print(f"    {m} {scen} {year}: downloading {Path(k).name}", flush=True)
        _download(k, dest)
        a, b, c = _stats(dest)
        if not KEEP_CACHE:
            dest.unlink(missing_ok=True)
        d35s.append(a), d40s.append(b), tmaxs.append(c)
    d35, d40, tm = np.stack(d35s), np.stack(d40s), np.stack(tmaxs)
    bands = np.stack([d35.min(0), np.median(d35, 0), d35.max(0), np.nanmedian(tm, 0), np.median(d40, 0)]).astype("float32")
    h, w = bands.shape[1:]
    prof = dict(driver="GTiff", height=h, width=w, count=5, dtype="float32", crs="EPSG:4326",
                transform=from_origin(-180.0, 90.0, 360.0 / w, 150.0 / h), compress="deflate", nodata=np.nan)
    with rasterio.open(out, "w", **prof) as dst:
        dst.write(bands)
    print(f"  heat_{key}.tif  max days>35C (mid) {np.nanmax(bands[1]):.0f}", flush=True)
    update_manifest(f"heat_{key}", {
        "file": out.name, "hazard": "heat", "unit": "days/year", "bands": ["days35_low", "days35_mid", "days35_high", "tmax_c", "days40_mid"],
        "resolution_deg": 0.25, "metric": "days per year with daily maximum temperature above 35 C", "models": MODELS,
        "year": year, "scenario": scen, "sources": ["NASA NEX-GDDP-CMIP6 (CC0)"],
    })


def main() -> None:
    print("Building heat layers (NEX-GDDP-CMIP6, streamed)")
    keys = sys.argv[1:] or ["baseline"] + [f"{s}_{y}" for s in SCENARIOS for y in YEARS]
    for k in keys:
        build_key(k)


if __name__ == "__main__":
    main()
