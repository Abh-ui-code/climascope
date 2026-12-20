# Changelog

## 1.1.0
- Subdomain workspaces like crediqs: `<company>.localhost`, `app.localhost` for sign-in and sign-up, workspace address chosen at sign-up with a live availability check, per-subdomain sessions, `X-Workspace` check in the API.
- Multi-tenant workspaces: sign-up, login, admin / analyst / viewer roles, Team page, per-workspace data isolation with tests.
- crediqs-style Makefile (`setup`, `dev`, `backend`, `frontend`, `prod`, `build`, `install`, `clean`, `test`, `lint`, `db-reset`, `workspace`, `seed`), `scripts/setup.sh`, `python -m app.cli`.
- Fixed: site detail endpoint did not check the portfolio's workspace (caught by the isolation tests before release).

## 1.0.0
- Portfolio upload (CSV/XLSX/GeoJSON), offline geocoding, location review, assessment of up to 5,000 sites.
- Flood, extreme heat, tropical cyclone and drought scores; SSP2-4.5 and SSP5-8.5; baseline, 2030, 2050; model range and change from baseline.
- Results: overview, map with hazard layers, sites table, roll-ups, IFRS S2 view; PDF and Excel export.
- Quick assess with pin, polygon drawing, search and GeoJSON paste.
- Methodology page generated from the versioned method (1.0.0), data licences and limitations.
