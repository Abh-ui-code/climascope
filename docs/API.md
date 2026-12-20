# API

Interactive docs at `/docs` (OpenAPI). Base path `/api`.

**Authentication:** send `Authorization: Bearer <token>` from `POST /auth/login` or `/auth/register`. Everything except `/health`, `/meta`, `/methodology`, `/layers/*` and the templates requires it. Data is scoped to the caller's workspace; another workspace's portfolio is a 404. Viewers get 403 on any write.

| Method | Path | Notes |
|---|---|---|
| POST | `/auth/register` | `{company, name, email, password}` → new workspace + admin + token |
| POST | `/auth/login` | `{email, password}` → token |
| GET | `/auth/me` | current user and workspace |
| PATCH | `/tenant` | rename workspace (admin) |
| GET/POST | `/users` | list team / add teammate (admin) |
| PATCH/DELETE | `/users/{id}` | role, activate, password, remove (admin; the last admin is protected) |

| Method | Path | Notes |
|---|---|---|
| GET | `/health`, `/meta`, `/methodology` | status and layer readiness; labels, bands, asset types; full method |
| POST | `/assess` | `{geometry: Point|Polygon|MultiPolygon, asset_type}` → instant result for all 5 keys. Polygons over 50,000 km² → 422 |
| POST | `/geocode` | offline city lookup |
| GET | `/places?q=` | city autocomplete |
| GET | `/layers/{flood|heat|cyclone}/overlay.png?key=&bbox=&w=` | Mercator-aligned PNG for the map |
| GET/POST | `/portfolios` | list / create from an uploaded file (`multipart`: `file`, `name`, `entity`) |
| POST | `/portfolios/sample` | demo portfolio |
| GET/PATCH/DELETE | `/portfolios/{id}` | |
| POST | `/portfolios/{id}/assess` | starts a background assessment (202); poll the portfolio for `status`/`progress` |
| GET | `/portfolios/{id}/sites` | `key, hazard, q, country, asset_type, min_level, geo, sort, order, page, page_size` |
| POST/GET/PATCH/DELETE | `/portfolios/{id}/sites[/{sid}]` | edits re-score the site immediately |
| GET | `/portfolios/{id}/summary?key=` | KPIs, hazards, trend, by country / asset type |
| GET | `/portfolios/{id}/geojson?key=&hazard=` | points for the map |
| GET | `/portfolios/{id}/report.pdf`, `report.xlsx` | IFRS S2 report and workbook |
| GET | `/template.csv`, `/template.xlsx` | upload templates |
