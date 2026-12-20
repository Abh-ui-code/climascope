"""Flood layers: combine WRI Aqueduct Floods v2 files into one small layer per scenario/time.

Output  data/layers/flood_<key>.tif   (key = baseline | ssp245_2030 | ... )
Bands   1 river_low  2 river_mid  3 river_high  (min / median / max across 3 GCMs, 1-in-100-year depth)
        4 coastal    (1-in-100-year coastal depth, 50th-percentile sea level, no subsidence)
Unit    centimetres, uint16, 0 = not flooded / no data.  ~1 km (30 arc-seconds), global.

RCP4.5 / RCP8.5 files are used as the closest available match to SSP2-4.5 / SSP5-8.5.
"""
from __future__ import annotations

import numpy as np
import rasterio
from rasterio.windows import Window

from app.pipeline.common import RAW, SCENARIOS, YEARS, layer_path, update_manifest

FLOODS = RAW / "aqueduct-floods"
MODELS = ["00000NorESM1-M", "0000GFDL-ESM2M", "0000HadGEM2-ES"]
RCP = {"ssp245": "rcp4p5", "ssp585": "rcp8p5"}
CHUNK = 720  # rows per block


def _inputs(key: str) -> tuple[list[str], str]:
    if key == "baseline":
        return ["inunriver_historical_000000000WATCH_1980_rp00100.tif"], "inuncoast_historical_nosub_hist_rp0100_0.tif"
    scen, yr = key.split("_")
    rcp = RCP[scen]
    return (
        [f"inunriver_{rcp}_{m}_{yr}_rp00100.tif" for m in MODELS],
        f"inuncoast_{rcp}_nosub_{yr}_rp0100_0.tif",
    )


def _cm(a: np.ndarray) -> np.ndarray:
    a = np.where(a < 0, 0, a)  # -9999 nodata -> no flood
    return np.clip(np.rint(a * 100), 0, 65534).astype(np.uint16)


def build(key: str) -> None:
    rivers, coast = _inputs(key)
    out = layer_path(f"flood_{key}.tif")
    srcs = [rasterio.open(FLOODS / n) for n in rivers]
    csrc = rasterio.open(FLOODS / coast)
    h, w = srcs[0].height, srcs[0].width
    profile = dict(driver="GTiff", height=h, width=w, count=4, dtype="uint16", crs="EPSG:4326",
                   transform=srcs[0].transform, compress="deflate", tiled=True, blockxsize=256,
                   blockysize=256, zlevel=9, nodata=None)
    with rasterio.open(out, "w", **profile) as dst:
        for r0 in range(0, h, CHUNK):
            win = Window(0, r0, w, min(CHUNK, h - r0))
            stack = np.stack([_cm(s.read(1, window=win)) for s in srcs])
            if stack.shape[0] == 1:
                lo = mid = hi = stack[0]
            else:
                lo, mid, hi = stack.min(0), np.median(stack, 0).astype(np.uint16), stack.max(0)
            dst.write(np.stack([lo, mid, hi, _cm(csrc.read(1, window=win))]), window=win)
    for s in (*srcs, csrc):
        s.close()
    mb = out.stat().st_size / 1e6
    print(f"  flood_{key}.tif  {mb:.0f} MB  ({len(rivers)} river models + coastal)")
    update_manifest(f"flood_{key}", {
        "file": out.name, "hazard": "flood", "unit": "cm", "bands": ["river_low", "river_mid", "river_high", "coastal"],
        "resolution_deg": 1 / 120, "metric": "1-in-100-year inundation depth", "river_models": len(rivers),
        "sources": ["WRI Aqueduct Floods v2 (CC BY 4.0)"],
    })


def main() -> None:
    print("Building flood layers")
    for key in ["baseline"] + [f"{s}_{y}" for s in SCENARIOS for y in YEARS]:
        build(key)


if __name__ == "__main__":
    main()
