# Architecture

**Principle: heavy work happens once, offline; the app only looks things up.**

```
 raw open data ──► pipeline (app/pipeline/*) ──► data/layers/  ──► API lookups ──► website
 (Aqueduct, NEX-GDDP,     batch, rerunnable      COG GeoTIFF,       FastAPI         Next.js
  STORM, IBTrACS, GeoNames)                      GPKG, NPZ, CSV     + SQLite/PG     + MapLibre
```

## Backend (`backend/app`)
| Package | Role |
|---|---|
| `core/method.py` | **Single source of truth** for thresholds, vulnerability, formulae, IFRS S2 map, data sources, limitations. The UI and the reports read it through `/api/methodology`, so docs cannot drift from code. |
| `pipeline/` | Offline builders: `build_flood`, `build_heat`, `build_cyclone`, `build_basins`, `build_ibtracs`, `build_gazetteer`. Each writes into `data/layers` and records itself in `manifest.json`. |
| `services/hazards.py` | Lookup engine. Points and polygons → hazard metrics per scenario key. Windowed raster reads (rasterio), in-memory grids for heat/cyclone, spatial index for basins, KD-tree for observed storms. |
| `services/assess.py` | Metric → band → score (× vulnerability) → overall, with low/mid/high model spread and change from baseline. |
| `services/ingest.py`, `geocode.py` | File parsing with alias columns and row issues; offline GeoNames geocoder (Nominatim optional). |
| `services/runner.py` | Background assessment with progress; sites are scored independently so one bad row cannot fail a portfolio. |
| `services/rollup.py` | Value-weighted roll-ups, vulnerable-asset counts, trend, by country / asset type. |
| `services/reports.py`, `overlay.py` | PDF (reportlab) and Excel (openpyxl); Mercator-aligned PNG overlays for the map. |
| `api/` | Thin routers: meta, auth (sign-up, login, team), assess, layers, portfolios, reports. `deps.py` holds authentication and the tenant-scoped session. |
| `security.py` | scrypt password hashing and signed (HS256) login tokens. |
| `cli.py` | `create-workspace`, `seed`, `list`, `assign-orphans`. |
| `db.py`, `models.py` | SQLAlchemy 2: `tenants`, `users`, `portfolios` (with `tenant_id`), `sites`, `scores`. SQLite by default, Postgres by `CLIMASCOPE_DATABASE_URL`. Geometry is stored as GeoJSON so PostGIS is optional. |

## Hazard layers
| Layer | Source and build | Metric |
|---|---|---|
| `flood_<key>.tif` | Aqueduct Floods; river (3 GCMs → low/mid/high) + coastal; uint16 cm | 1-in-100-yr depth, m |
| `heat_<key>.tif` | NEX-GDDP-CMIP6 daily tasmax, 3 models; streamed and deleted | days > 35 °C (and > 40 °C, hottest day) |
| `cyclone_<key>.tif` | STORM synthetic tracks → wind field → annual maxima → return levels | 1-in-100-yr 10-min wind, m/s |
| `basins.gpkg` | Aqueduct 4.0 baseline + future water stress, drought risk | withdrawals ÷ supply; drought score |
| `ibtracs_points.npz` | IBTrACS | observed storms within 150 km |

Scenario keys: `baseline`, `ssp245_2030`, `ssp245_2050`, `ssp585_2030`, `ssp585_2050`.

## Website (`web/apps/app`)
Next.js 14 App Router, TypeScript, Tailwind with HSL design tokens (light + dark), Radix primitives, TanStack Query
(portfolio polling while assessing), Recharts, MapLibre GL. URL state (`?tab=&key=`) makes every view linkable.
Risk colours are a fixed 5-step scale with text always shown beside colour (never colour alone).

## Scaling notes
The lookup is read-only and CPU-light, so the API is stateless apart from the database. For production: Postgres, layers on
a read-only volume or object storage, a worker process for assessments, and a real tile provider (see OPERATIONS.md).
