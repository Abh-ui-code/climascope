"""Cyclone wind hazard from STORM synthetic tracks (Bloemendaal et al.; CC0).

For every 0.5-degree cell we need "the wind that is exceeded once in T years".  STORM gives 10,000
simulated years per basin, so:
  1. each track point spreads a wind field around it (Rmax-scaled radial profile, 300 km cut-off);
  2. per simulated year the maximum wind in each cell is kept (all 6 basins merged per year index);
  3. a histogram of those annual maxima gives the T-year return level directly (rank 10,000/T).

Outputs  data/layers/cyclone_<dataset>.tif   dataset = present | cmcc | cnrm | hadgem
         bands = return periods 10, 25, 50, 100, 250 yr   (m/s, 10-min sustained, float32)
         data/layers/cyclone_<key>.tif       per scenario/time: bands = low, mid, high (100-yr wind)
Future files (2015-2050 climate-change deltas) exist for SSP5-8.5 only; SSP2-4.5 is a documented
50/50 blend of present and future (a proxy - see docs/METHODOLOGY.md).
"""
from __future__ import annotations

import io
import zipfile

import numpy as np
import pandas as pd
import rasterio
from numba import njit
from rasterio.transform import from_origin

from app.config import get_settings
from app.pipeline.common import RAW, SCENARIOS, YEARS, layer_path, update_manifest

RES = 0.5
LAT0, LAT1 = -50.0, 50.0
NLAT, NLON = int((LAT1 - LAT0) / RES), int(360 / RES)
NBIN = 100  # wind histogram, 1 m/s bins
RPS = (10, 25, 50, 100, 250)
BASINS = ["EP", "NA", "NI", "SI", "SP", "WP"]
FUTURE = {"cmcc": "CMCC", "cnrm": "CNRM", "hadgem": "HADGEM"}
MIN_WIND = 15.0  # below this a point cannot change any 1-5 band


@njit(cache=True)
def _accumulate(year, lat, lon, wind, rmax, counts, radius_km):
    ann = np.zeros((NLAT, NLON), np.float32)
    cur = year[0]
    n = len(year)
    deg_km = 111.2
    for p in range(n + 1):
        if p == n or year[p] != cur:  # flush a simulated year into the histogram
            for i in range(NLAT):
                for j in range(NLON):
                    w = ann[i, j]
                    if w >= 1.0:
                        b = int(w)
                        counts[min(b, NBIN - 1), i, j] += 1
                        ann[i, j] = 0.0
            if p == n:
                break
            cur = year[p]
        w0 = wind[p]
        la = lat[p]
        if la < LAT0 or la >= LAT1:
            continue
        lo = lon[p]
        if lo > 180.0:
            lo -= 360.0
        rm = max(rmax[p], 10.0)
        ci = int((la - LAT0) / RES)
        cosl = max(np.cos(np.radians(la)), 0.2)
        di = int(radius_km / (deg_km * RES)) + 1
        dj = int(radius_km / (deg_km * RES * cosl)) + 1
        for i in range(max(ci - di, 0), min(ci + di + 1, NLAT)):
            cla = LAT0 + (i + 0.5) * RES
            dy = (cla - la) * deg_km
            for jj in range(int((lo + 180.0) / RES) - dj, int((lo + 180.0) / RES) + dj + 1):
                j = jj % NLON
                clo = -180.0 + (jj + 0.5) * RES
                dx = (clo - lo) * deg_km * cosl
                r = np.sqrt(dx * dx + dy * dy)
                if r > radius_km:
                    continue
                v = w0 * (r / rm) if r < rm else w0 * (rm / r) ** 0.6
                if v > ann[i, j]:
                    ann[i, j] = v


def _read(src, name: str) -> pd.DataFrame:
    d = pd.read_csv(src, header=None, usecols=[0, 5, 6, 8, 9], dtype=np.float32)
    d.columns = ["year", "lat", "lon", "wind", "rmax"]
    return d[d.wind >= MIN_WIND]


def _return_levels(counts: np.ndarray, n_years: int) -> np.ndarray:
    ex = counts[::-1].cumsum(0)[::-1] / n_years  # P(annual max >= bin)
    out = np.zeros((len(RPS), NLAT, NLON), np.float32)
    for k, rp in enumerate(RPS):
        ok = ex >= 1.0 / rp
        w = (ok * np.arange(NBIN)[:, None, None]).max(0).astype(np.float32)  # highest bin still exceeded
        out[k] = np.where(ok.any(0), w + 0.5, 0.0)
    return out


def _write(path, arr: np.ndarray, flip: bool = True) -> None:
    """arr is south-to-north (as accumulated); flip=False when it is already north-up (read back from a layer)."""
    flipped = arr[:, ::-1, :] if flip else arr
    prof = dict(driver="GTiff", height=NLAT, width=NLON, count=arr.shape[0], dtype="float32", crs="EPSG:4326",
                transform=from_origin(-180.0, LAT1, RES, RES), compress="deflate")
    with rasterio.open(path, "w", **prof) as dst:
        dst.write(flipped)


def run_dataset(name: str, open_member) -> None:
    S = get_settings()
    counts = np.zeros((NBIN, NLAT, NLON), np.int16)
    for k in range(10):  # file index = 1000-year batch; basins are independent simulations of the same years
        frames = []
        for b in BASINS:
            d = _read(open_member(b, k), f"{b}_{k}")
            frames.append(d)
        d = pd.concat(frames)
        d = d.sort_values("year", kind="stable")
        _accumulate(d.year.to_numpy(np.int32), d.lat.to_numpy(np.float32), d.lon.to_numpy(np.float32),
                    d.wind.to_numpy(np.float32), d.rmax.to_numpy(np.float32), counts, S.cyclone_radius_km)
        print(f"    {name} batch {k+1}/10  ({len(d):,} points)", flush=True)
    rl = _return_levels(counts, 10_000)
    _write(layer_path(f"cyclone_{name}.tif"), rl)
    print(f"  cyclone_{name}.tif  100-yr wind max {rl[3].max():.0f} m/s")


def build_present() -> None:
    base = RAW / "storm"
    # find the folder that holds the STORM_DATA_IBTRACS_* files
    folder = next(base.rglob("STORM_DATA_IBTRACS_EP_1000_YEARS_0.txt")).parent
    run_dataset("present", lambda b, k: folder / f"STORM_DATA_IBTRACS_{b}_1000_YEARS_{k}.txt")


def build_future(tag: str, zipname: str) -> None:
    z = zipfile.ZipFile(RAW / "storm-future" / f"{zipname}.zip")
    members = {}
    for n in z.namelist():
        parts = n.rsplit("/", 1)[-1].split("_")
        if n.endswith(".txt") and "YEARS" in parts:
            i = parts.index("YEARS")
            members[(parts[i - 2], int(parts[i + 1]))] = n
    run_dataset(tag, lambda b, k: io.BytesIO(z.read(members[(b, k)])))


def combine() -> None:
    """Scenario/time layers: bands low/mid/high of the 100-year wind."""
    def rl100(name):
        with rasterio.open(layer_path(f"cyclone_{name}.tif")) as s:
            return s.read(4)  # RP=100
    present = rl100("present")
    fut = np.stack([rl100(t) for t in FUTURE])
    for key in ["baseline"] + [f"{s}_{y}" for s in SCENARIOS for y in YEARS]:
        if key == "baseline":
            stack = np.stack([present] * 3)
        elif key.startswith("ssp585"):
            stack = fut
        else:  # ssp245: blend of present and the high-emission future
            stack = (present[None] + fut) / 2
        lo, mid, hi = stack.min(0), np.median(stack, 0), stack.max(0)
        _write(layer_path(f"cyclone_{key}.tif"), np.stack([lo, mid, hi]).astype(np.float32), flip=False)
        update_manifest(f"cyclone_{key}", {
            "file": f"cyclone_{key}.tif", "hazard": "cyclone", "unit": "m/s", "bands": ["low", "mid", "high"],
            "resolution_deg": RES, "metric": "1-in-100-year 10-minute sustained wind",
            "sources": ["STORM synthetic tropical cyclones (Bloemendaal et al., 4TU.ResearchData, CC0)"],
            "scenario_proxy": key.startswith("ssp245") or key.startswith("ssp585"),
        })


def main() -> None:
    import sys
    if "--combine-only" in sys.argv:  # re-derive the scenario layers from the per-dataset layers
        combine()
        return
    print("Building cyclone layers (STORM, 10,000 simulated years per basin)")
    build_present()
    for tag, zipname in FUTURE.items():
        build_future(tag, zipname)
    combine()


if __name__ == "__main__":
    main()
