"""Colourised hazard overlays (PNG) for the map, resampled to Web-Mercator rows so they line up."""
from __future__ import annotations

import io
import math

import numpy as np
import rasterio
from PIL import Image
from rasterio.enums import Resampling
from rasterio.windows import Window

from app.config import get_settings
from app.services import hazards as H

S = get_settings()

# hazard -> (stops value->RGBA).  Values below the first stop are transparent.
RAMPS = {
    "flood": [(0.05, (147, 197, 253, 190)), (0.3, (59, 130, 246, 210)), (0.75, (37, 99, 235, 225)), (1.5, (30, 58, 138, 240)), (3.0, (23, 37, 84, 250))],
    "heat": [(1, (254, 240, 138, 130)), (10, (251, 191, 36, 170)), (30, (249, 115, 22, 195)), (90, (220, 38, 38, 215)), (180, (127, 29, 29, 235))],
    "cyclone": [(17.5, (196, 181, 253, 150)), (33, (139, 92, 246, 190)), (45, (109, 40, 217, 215)), (58, (76, 29, 149, 235)), (70, (46, 16, 101, 250))],
}
LEGEND = {
    "flood": {"unit": "m", "title": "Flood depth, 1-in-100-yr", "stops": [s[0] for s in RAMPS["flood"]]},
    "heat": {"unit": "days/yr", "title": "Days above 35 °C", "stops": [s[0] for s in RAMPS["heat"]]},
    "cyclone": {"unit": "m/s", "title": "1-in-100-yr wind", "stops": [s[0] for s in RAMPS["cyclone"]]},
}


def _merc_y(lat: float) -> float:
    return math.log(math.tan(math.pi / 4 + math.radians(lat) / 2))


def _lat_from_merc(y: float) -> float:
    return math.degrees(2 * math.atan(math.exp(y)) - math.pi / 2)


def render(hazard: str, key: str, bbox: tuple[float, float, float, float], width: int = 768) -> bytes:
    w, s, e, n = bbox
    s, n = max(s, -84.0), min(n, 84.0)
    if not (w < e and s < n) or hazard not in RAMPS:
        raise ValueError("bad bbox or hazard")
    width = int(min(max(width, 64), 1536))
    ymin, ymax = _merc_y(s), _merc_y(n)
    height = int(min(1536, max(64, width * (ymax - ymin) / math.radians(e - w))))
    lats = np.array([_lat_from_merc(ymax - (i + 0.5) / height * (ymax - ymin)) for i in range(height)])
    lons = w + (np.arange(width) + 0.5) / width * (e - w)
    vals = np.zeros((height, width), np.float32)

    if hazard == "flood":
        p = S.layers_dir / f"flood_{key}.tif"
        if not p.exists():
            raise FileNotFoundError(key)
        with rasterio.open(p) as ds:
            res = ds.res[0]
            c0, c1 = max(int((w + 180) / res) - 1, 0), min(int((e + 180) / res) + 2, ds.width)
            r0, r1 = max(int((90 - n) / res) - 1, 0), min(int((90 - s) / res) + 2, ds.height)
            win = Window(c0, r0, c1 - c0, r1 - r0)
            f = 3  # read at ~3x the output size, then take the worst cell per block (thin rivers survive)
            oh, ow = min(win.height, height * f), min(win.width, width * f)
            band = ds.read([2, 4], window=win, out_shape=(2, int(oh), int(ow)), resampling=Resampling.nearest).max(0)
            rows = np.clip(((90 - lats) / res - r0) * band.shape[0] / win.height, 0, band.shape[0] - 1).astype(int)
            cols = np.clip(((lons + 180) / res - c0) * band.shape[1] / win.width, 0, band.shape[1] - 1).astype(int)
            # max over the block each output pixel covers
            ry = np.maximum(1, (band.shape[0] / height)); rx = np.maximum(1, (band.shape[1] / width))
            for dy in range(int(math.ceil(ry))):
                for dx in range(int(math.ceil(rx))):
                    vals = np.maximum(vals, band[np.clip(rows + dy - int(ry) // 2, 0, band.shape[0] - 1)][:, np.clip(cols + dx - int(rx) // 2, 0, band.shape[1] - 1)])
            vals = vals / 100.0
    else:
        g = H.grid(f"{'heat' if hazard == 'heat' else 'cyclone'}_{key}.tif")
        if g is None:
            raise FileNotFoundError(key)
        band = g.a[1]
        rows = np.clip(((g.tf.f - lats) / abs(g.tf.e)).astype(int), 0, g.rows - 1)
        cols = (((lons - g.tf.c) / g.tf.a).astype(int)) % g.cols
        vals = np.nan_to_num(band[rows][:, cols], nan=0.0)

    rgba = np.zeros((height, width, 4), np.uint8)
    stops = RAMPS[hazard]
    for thr, col in stops:  # later stops overwrite earlier ones -> stepped ramp
        rgba[vals >= thr] = col
    buf = io.BytesIO()
    Image.fromarray(rgba, "RGBA").save(buf, "PNG", optimize=True)
    return buf.getvalue()
