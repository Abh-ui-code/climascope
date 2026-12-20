"""IBTrACS (NOAA, US public domain) -> compact array of observed storm-track points since 1980.

Used for the "historical storms within 150 km" fact on each site and for validating STORM.
Output data/layers/ibtracs_points.npz  (sid, year, lat, lon, wind_ms)
"""
from __future__ import annotations

import glob

import numpy as np
import pandas as pd

from app.pipeline.common import RAW, layer_path, update_manifest

KT = 0.514444


def main() -> None:
    print("Building IBTrACS points")
    f = glob.glob(str(RAW / "ibtracs" / "ibtracs.since1980*.csv"))[0]
    cols = ["SID", "SEASON", "ISO_TIME", "LAT", "LON", "WMO_WIND", "USA_WIND", "NATURE"]
    d = pd.read_csv(f, skiprows=[1], usecols=cols, dtype=str, keep_default_na=False)
    d["wind"] = pd.to_numeric(d.USA_WIND, errors="coerce").fillna(pd.to_numeric(d.WMO_WIND, errors="coerce"))
    d["lat"] = pd.to_numeric(d.LAT, errors="coerce")
    d["lon"] = pd.to_numeric(d.LON, errors="coerce")
    d = d.dropna(subset=["wind", "lat", "lon"])
    d = d[d.ISO_TIME.str[11:13].astype(int) % 6 == 0]  # 6-hourly main synoptic times only
    d = d[(d.SEASON.astype(int) <= 2025)]  # complete seasons
    sid_codes, sids = pd.factorize(d.SID)
    out = layer_path("ibtracs_points.npz")
    np.savez_compressed(out, sid=sid_codes.astype(np.int32), year=d.SEASON.astype(np.int16).to_numpy(),
                        lat=d.lat.to_numpy(np.float32), lon=d.lon.to_numpy(np.float32),
                        wind=(d.wind.to_numpy(np.float32) * KT).astype(np.float32),
                        years=np.array([d.SEASON.astype(int).min(), d.SEASON.astype(int).max()]))
    print(f"  ibtracs_points.npz  {out.stat().st_size/1e6:.1f} MB  {len(d)} points, {len(sids)} storms")
    update_manifest("ibtracs", {"file": out.name, "hazard": "cyclone", "metric": "observed track points 1980-2025",
                                "storms": int(len(sids)), "sources": ["IBTrACS v04r01 (NOAA NCEI, public domain)"]})


if __name__ == "__main__":
    main()
