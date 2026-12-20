"""GeoNames cities (pop > 15,000, CC BY 4.0) -> offline gazetteer for address geocoding."""
from __future__ import annotations

import io
import unicodedata
import zipfile

import pandas as pd

from app.pipeline.common import RAW, layer_path, update_manifest


def norm(s: str) -> str:
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode().lower()
    return " ".join("".join(c if c.isalnum() else " " for c in s).split())


def main() -> None:
    print("Building gazetteer")
    z = zipfile.ZipFile(RAW / "geonames" / "cities15000.zip")
    cols = ["id", "name", "ascii", "alt", "lat", "lon", "fclass", "fcode", "cc", "cc2", "a1", "a2", "a3", "a4",
            "pop", "elev", "dem", "tz", "mod"]
    df = pd.read_csv(io.BytesIO(z.read("cities15000.txt")), sep="\t", header=None, names=cols, dtype=str,
                     keep_default_na=False, quoting=3)
    rows = []
    for r in df.itertuples():
        names = {r.name, r.ascii, *[a for a in r.alt.split(",") if a and len(a) < 40][:25]}
        for n in {norm(x) for x in names if norm(x)}:
            rows.append((n, r.name, r.cc, float(r.lat), float(r.lon), int(r.pop or 0)))
    g = pd.DataFrame(rows, columns=["key", "name", "cc", "lat", "lon", "pop"]).sort_values("pop", ascending=False)
    out = layer_path("gazetteer.csv.gz")
    g.to_csv(out, index=False)
    print(f"  gazetteer.csv.gz  {out.stat().st_size/1e6:.1f} MB  {len(df)} cities, {len(g)} name keys")
    update_manifest("gazetteer", {"file": out.name, "metric": "city-level address geocoding", "cities": int(len(df)),
                                  "sources": ["GeoNames cities15000 (CC BY 4.0)"]})


if __name__ == "__main__":
    main()
