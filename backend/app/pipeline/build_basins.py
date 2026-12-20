"""Water stress & drought: WRI Aqueduct 4.0 sub-basins -> one lightweight GeoPackage.

Baseline columns come from the baseline_annual layer (68,506 basin/province/aquifer units);
future water stress comes from future_annual (median of 5 CMIP6 GCMs, keyed by pfaf_id):
  bau = SSP3-RCP7.0 ("middle"; used as the closest available proxy for SSP2-4.5)
  pes = SSP5-RCP8.5 (matches SSP5-8.5)
Geometry is simplified (~1 km) - basins are large, so this loses nothing for scoring.
"""
from __future__ import annotations

import glob

import pyogrio

from app.pipeline.common import RAW, layer_path, update_manifest

BASE_COLS = ["aq30_id", "pfaf_id", "gid_0", "name_0", "name_1", "area_km2",
             "bws_raw", "bws_score", "bws_cat", "bws_label", "drr_raw", "drr_score", "drr_cat", "drr_label"]
FUT_COLS = [f"{s}{y}_ws_x_{t}" for s in ("bau", "pes") for y in (30, 50) for t in ("r", "s")]


def main() -> None:
    print("Building water-stress basin layer")
    gdb = glob.glob(str(RAW / "aqueduct-water-risk" / "*" / "GDB" / "*.gdb"))[0]
    base = pyogrio.read_dataframe(gdb, layer="baseline_annual")
    fut = pyogrio.read_dataframe(gdb, layer="future_annual", read_geometry=False)
    fut = fut[["pfaf_id", *FUT_COLS]].drop_duplicates("pfaf_id")
    df = base[[c for c in BASE_COLS if c in base.columns] + ["geometry"]].merge(fut, on="pfaf_id", how="left")
    num = df.select_dtypes("number").columns
    df[num] = df[num].where(df[num] > -9000)  # -9999 = no data
    df["geometry"] = df.geometry.simplify(0.01, preserve_topology=True)
    df = df[~df.geometry.is_empty]
    out = layer_path("basins.gpkg")
    out.unlink(missing_ok=True)
    pyogrio.write_dataframe(df, out, layer="basins", driver="GPKG")
    print(f"  basins.gpkg  {out.stat().st_size/1e6:.0f} MB  {len(df)} units")
    update_manifest("basins", {
        "file": out.name, "hazard": "drought", "metric": "Aqueduct 4.0 baseline water stress + drought risk; projected water stress",
        "units": int(len(df)), "sources": ["WRI Aqueduct 4.0 (CC BY 4.0)"],
    })


if __name__ == "__main__":
    main()
