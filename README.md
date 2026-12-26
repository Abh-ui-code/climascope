# ClimaScope

**Physical climate risk for every site you own.** Upload a list of locations (CSV, Excel or GeoJSON), or draw an
area on the map, and get a 1–5 risk score for **flood, extreme heat, tropical cyclone and drought / water stress**,
under **SSP2-4.5 and SSP5-8.5** at **baseline, 2030 and 2050**, with a map, a PDF + Excel report structured for
**IFRS S2**, and a versioned method note. Website only; no mobile app.

```
backend/   FastAPI API, scoring engine, offline data pipeline      (Python 3.11+)
web/       Next.js 14 website (App Router, Tailwind, MapLibre)      (Node 20+)
scripts/   data download helper
docs/      architecture, methodology, data sources, API, operations
data/      raw downloads (symlink) and generated hazard layers (git-ignored)
```

## Quick start

```bash
make setup        # venv, packages, .env files (with a fresh secret key), database
make data         # download the open datasets (resumable; ~10 GB)
make pipeline     # build the hazard layers (flood, cyclone, heat, basins, gazetteer)
make seed         # demo login: demo@climascope.test / demo-password-1, with a scored sample portfolio
make dev          # API on :8100 and website on :3100, together
```

To skip `make data` and `make pipeline`, run `make layers` instead: it downloads the prebuilt hazard layers from the
[data release](https://github.com/Abh-ui-code/climascope/releases/tag/data-v1.0.0).

Open **http://demo.localhost:3100** (the demo workspace) and sign in. Opening http://localhost:3100 sends you to http://app.localhost:3100/login, which signs you in and forwards you to your workspace's own address. Browsers resolve `*.localhost` to your machine, so no hosts-file changes are needed. `make help` lists every target;
the names follow the crediqs Makefile: `setup`, `dev`, `backend`, `frontend`, `prod`, `build`, `install`, `clean`, `test`, `lint`, `db-reset`, `shell`.

## Workspaces (multi-tenant, one subdomain per company)

| Address | What it is |
|---|---|
| `localhost:3100` | bounces to the app domain |
| `app.localhost:3100` | sign in / create a workspace; after sign-in you are sent to your workspace |
| `<company>.localhost:3100` | that company's workspace; sign-in there only accepts that company's users |

In production the same pattern is `acme.yourdomain.com` (set `NEXT_PUBLIC_SINGLE_ORIGIN_MODE=true` for one-host deployments such as Vercel previews). The website tells the API which workspace it is on (`X-Workspace`), and a login token only works on its own company's subdomain.

Each company has its own **workspace**. Portfolios, sites and scores belong to one workspace and are invisible to all others (a foreign portfolio
returns 404, never 403, so IDs cannot be probed). Roles: **admin** (manages the team), **analyst** (creates and assesses portfolios), **viewer** (read-only, can
download reports). The first person to sign up for a company is its admin and adds teammates on the **Team** page. Reference data (methodology, hazard
layers) is shared. `make workspace COMPANY=... NAME=... EMAIL=... PASSWORD=...` creates one from the command line; `make users` lists them.

## What you can do

| Page | Purpose |
|---|---|
| Sign in / Sign up | Company workspaces with admin, analyst and viewer roles |
| Team | Admins add teammates, change roles, deactivate or remove users |
| Dashboard | Recent portfolios, how it works, one-click sample |
| New portfolio | Drag and drop CSV/XLSX/GeoJSON (templates provided), up to 5,000 sites |
| Review | Map and list of sites whose location needs a look; type coordinates, click the map, or search a city |
| Results | Overview, Map (with hazard layers), Sites table, Roll-ups, IFRS S2; scenario selector; PDF and Excel export |
| Site | Per-hazard metric, band scale, model range, baseline → 2030 → 2050 for both scenarios, mini-map |
| Quick assess | Drop a pin, draw an area, search, or paste GeoJSON: instant score without a file |
| Methodology | Thresholds, formulas, vulnerability matrix, IFRS S2 mapping, data licences, limitations |

## How a score is built

`score = 1 + (hazard band − 1) × vulnerability` (clipped to 1–5), where the band comes from fixed global
thresholds and vulnerability (0.5–1.5) depends on asset type. The overall score is `0.6 × worst hazard + 0.4 × mean`.
Portfolio roll-ups are value-weighted. Full detail in [docs/METHODOLOGY.md](docs/METHODOLOGY.md).

## Testing

```bash
make test    # 57 backend tests: scoring, ingest, geocoding, API lifecycle, reports, tenant isolation, roles
make lint    # ruff, tsc, next lint
make e2e     # Playwright (system Chrome): subdomains, sign-up, upload → review → assess → results → quick assess, two-company isolation, viewer role
```

## Status and honest limits

Version 1.0 is a complete, working vertical slice. Read [docs/METHODOLOGY.md](docs/METHODOLOGY.md#limitations) before using a
score in a disclosure: global hazard data at 1–25 km, no flood defences, SSP2-4.5 water stress and cyclone use documented
proxies, and the vulnerability matrix is an expert assumption. Items marked "to confirm" in
[docs/DATA_SOURCES.md](docs/DATA_SOURCES.md) (licences) must be checked before a commercial launch.
