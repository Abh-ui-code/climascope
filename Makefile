## ClimaScope monorepo - Makefile
##
## Backend:  FastAPI (backend/)          - venv at backend/.venv
## Website:  Next.js app (web/apps/app)
## Data:     open hazard datasets -> data/raw, generated layers -> data/layers
##
## Run `make help` for the full target list.

.DEFAULT_GOAL := help

PY       := backend/.venv/bin/python
API_PORT ?= 8100
WEB_PORT ?= 3100
BACKEND  := cd backend && .venv/bin/uvicorn app.main:app
WEB      := cd web/apps/app && npx next

# =======================================================================
# Help
# =======================================================================
.PHONY: help
help:
	@echo "ClimaScope - common targets"
	@echo ""
	@echo "  Setup"
	@echo "    setup                One-time: venv, packages, .env files, database (scripts/setup.sh)"
	@echo "    data                 Download the open datasets into data/raw (resumable, ~10 GB)"
	@echo "    pipeline             Build the hazard layers in data/layers from data/raw"
	@echo "    layers               Download the prebuilt hazard layers (instead of data + pipeline)"
	@echo "    seed                 Demo workspace + sample portfolio (demo@climascope.test / demo-password-1)"
	@echo ""
	@echo "  Development"
	@echo "    dev                  API + website together (-j2)"
	@echo "    stop                 Stop dev servers left running on the API/web ports"
	@echo "    backend              FastAPI with reload on :$(API_PORT)"
	@echo "    frontend             Next.js dev server on :$(WEB_PORT)"
	@echo "    frontend-prod        Production website (next start) - run 'make build' first"
	@echo "    prod                 API (4 workers) + production website"
	@echo "    build                Production build of the website"
	@echo ""
	@echo "  Install / Clean"
	@echo "    install              Backend (dev) + website packages"
	@echo "    clean                Remove venv, node_modules and build output (keeps data/)"
	@echo ""
	@echo "  Testing / Linting"
	@echo "    test                 Backend pytest (scoring, ingest, API, tenant isolation)"
	@echo "    e2e                  Browser tests (needs 'make dev' running and Chrome)"
	@echo "    lint                 ruff + eslint + typecheck"
	@echo ""
	@echo "  Database / Workspaces"
	@echo "    db-reset             Delete the local SQLite database (asks first)"
	@echo "    workspace            New company + admin: make workspace COMPANY=Acme NAME=Ada EMAIL=a@b.co PASSWORD=...."
	@echo "    users                List workspaces and users"
	@echo "    shell                Python shell with the app loaded"

# =======================================================================
# Setup
# =======================================================================
.PHONY: setup
setup:
	@bash scripts/setup.sh

.PHONY: data
data:
	$(PY) scripts/download_data.py

.PHONY: pipeline
pipeline:
	cd backend && .venv/bin/python -m app.pipeline.build_flood
	cd backend && .venv/bin/python -m app.pipeline.build_basins
	cd backend && .venv/bin/python -m app.pipeline.build_ibtracs
	cd backend && .venv/bin/python -m app.pipeline.build_gazetteer
	cd backend && .venv/bin/python -m app.pipeline.build_cyclone
	cd backend && .venv/bin/python -m app.pipeline.build_heat

.PHONY: layers
layers:
	@bash scripts/get_layers.sh

.PHONY: seed
seed:
	cd backend && .venv/bin/python -m app.cli seed

# =======================================================================
# Development
# =======================================================================
.PHONY: dev
dev: check-ports
	@$(MAKE) -j2 backend frontend

# Fail early with a clear message instead of a stack trace when the ports are taken.
.PHONY: check-ports
check-ports:
	@for p in $(API_PORT) $(WEB_PORT); do \
	  if ss -ltn 2>/dev/null | grep -q ":$$p "; then echo "Port $$p is already in use (a previous 'make dev' is probably still running)."; echo "Run 'make stop' to stop it, or pick other ports: make dev API_PORT=8200 WEB_PORT=3200"; exit 1; fi; \
	done

.PHONY: stop
stop:
	@bash scripts/stop.sh

.PHONY: backend
backend:
	$(BACKEND) --reload --host 0.0.0.0 --port $(API_PORT)

.PHONY: frontend
frontend:
	$(WEB) dev -p $(WEB_PORT)

.PHONY: frontend-prod
frontend-prod:
	$(WEB) start -p $(WEB_PORT)

.PHONY: prod
prod:
	@$(MAKE) -j2 backend-prod frontend-prod

.PHONY: backend-prod
backend-prod:
	$(BACKEND) --host 0.0.0.0 --port $(API_PORT) --workers 4

.PHONY: build
build:
	$(WEB) build

# =======================================================================
# Install / Clean
# =======================================================================
.PHONY: install
install:
	backend/.venv/bin/pip install -r backend/requirements/development.txt
	npm install

.PHONY: clean
clean:
	@echo "Removing venv, node_modules and .next (data/ is kept)..."
	rm -rf backend/.venv node_modules web/apps/app/node_modules web/apps/app/.next backend/.pytest_cache backend/.ruff_cache

# =======================================================================
# Testing / Linting
# =======================================================================
.PHONY: test
test:
	cd backend && .venv/bin/python -m pytest -q

.PHONY: e2e
e2e:
	$(PY) web/e2e/smoke.py
	$(PY) web/e2e/flows.py
	$(PY) web/e2e/tenancy.py

.PHONY: lint
lint:
	cd backend && .venv/bin/ruff check app tests
	cd web/apps/app && npx tsc --noEmit && npx next lint

# =======================================================================
# Database / Workspaces
# =======================================================================
.PHONY: db-reset
db-reset:
	@read -p "Delete data/climascope.db (all workspaces, users and portfolios)? [y/N] " a; \
	if [ "$$a" = "y" ]; then rm -f data/climascope.db data/climascope.db-wal data/climascope.db-shm; echo "Deleted. It is recreated on next start."; else echo "Cancelled."; fi

.PHONY: workspace
workspace:
	@test -n "$(COMPANY)$(EMAIL)$(PASSWORD)$(NAME)" || { echo "Usage: make workspace COMPANY=Acme NAME=Ada EMAIL=ada@acme.com PASSWORD=long-password"; exit 1; }
	cd backend && .venv/bin/python -m app.cli create-workspace --company "$(COMPANY)" --name "$(NAME)" --email "$(EMAIL)" --password "$(PASSWORD)"

.PHONY: users
users:
	cd backend && .venv/bin/python -m app.cli list

.PHONY: shell
shell:
	cd backend && .venv/bin/python -i -c "from app.db import SessionLocal, init_db; init_db(); from app.models import *; db = SessionLocal(); print('db, Tenant, User, Portfolio, Site, Score ready')"
