# Operations

## Local
`make setup && make data && make pipeline && make seed && make dev`.
Ports: API 8100, web 3100 (change with `API_PORT`, `WEB_PORT`; set `NEXT_PUBLIC_API_URL` to match).

## Rebuilding data
Each pipeline step is idempotent and logs to the console. `build_heat` streams NetCDFs from the public NEX-GDDP S3 bucket and deletes each
one after use; plan for about 2–3 hours for all five keys. `data/layers/manifest.json` lists what is built; `/api/meta` reports layer readiness
and the website shows it in the sidebar ("ready" / "partial"). A key without its layer simply omits that hazard instead of failing.

## Workspace addresses
Each tenant has a unique `slug` (its subdomain): chosen at sign-up or derived from the company name; `www, api, app, admin` and a few others are reserved. Wildcard DNS (`*.yourdomain.com`) and a wildcard TLS certificate must point at the website; the API can stay on one host. Add the site origins to `CLIMASCOPE_CORS_ORIGIN_REGEX` (for example `https://([a-z0-9-]+\.)?yourdomain\.com`). Sessions are stored per subdomain; sign-in on `app.` hands the token to the workspace through the URL fragment (never sent to a server).

## Production checklist
- Postgres: set `CLIMASCOPE_DATABASE_URL`.
- Set `CLIMASCOPE_CORS_ORIGINS` to the site origin and `CLIMASCOPE_CORS_ORIGIN_REGEX=""`.
- Mount `data/layers` read-only (about 0.5 GB); no raw data is needed at runtime.
- Basemap: set `NEXT_PUBLIC_TILE_URL` (and `NEXT_PUBLIC_TILE_ATTRIBUTION`) to a hosted tile service; the public OSM servers must not carry production traffic.
- Geocoding: the offline gazetteer is city-level. For street addresses run your own Nominatim and set `CLIMASCOPE_NOMINATIM_URL`.
- **Set `CLIMASCOPE_SECRET_KEY`** to a long random string (it signs login tokens; `make setup` generates one for local use). Set `CLIMASCOPE_ALLOW_SIGNUP=false` for invite-only deployments and create the first workspace with `make workspace`.
- Tenancy: every portfolio carries a `tenant_id`; the API reads portfolios only through `get_tenant_db` (`app/api/deps.py`). Tests in `backend/tests/test_tenancy.py` fail if any route leaks across workspaces. SSO, password reset by email and audit logs are not implemented.
- Databases created before workspaces existed gain the `tenant_id` column automatically; their old portfolios belong to nobody until you run `python -m app.cli assign-orphans --email you@company.com`.
- Run uvicorn with multiple workers behind a proxy; assessments run in a background thread of the worker that received the request.
