"""Every setting in one place; override with environment variables (see .env.example)."""
from __future__ import annotations

from functools import lru_cache
from pathlib import Path

from pydantic_settings import BaseSettings, SettingsConfigDict

ROOT = Path(__file__).resolve().parents[2]  # repository root


class Settings(BaseSettings):
    model_config = SettingsConfigDict(env_file=ROOT / "backend" / ".env", env_prefix="CLIMASCOPE_", extra="ignore")

    app_name: str = "ClimaScope"
    method_version: str = "1.0.0"
    environment: str = "development"

    # Storage -------------------------------------------------------------
    database_url: str = f"sqlite:///{ROOT / 'data' / 'climascope.db'}"
    raw_dir: Path = ROOT / "data" / "raw"
    layers_dir: Path = ROOT / "data" / "layers"

    # API -----------------------------------------------------------------
    cors_origins: list[str] = ["http://localhost:3000", "http://127.0.0.1:3000"]
    # Any localhost port is fine for development; set to "" in production.
    cors_origin_regex: str = r"https?://([a-z0-9-]+\.)*(localhost|127\.0\.0\.1)(:\d+)?"
    max_sites: int = 5000  # MVP scope: up to 5,000 sites per portfolio
    max_upload_mb: int = 25

    # Auth ------------------------------------------------------------------
    # Signs login tokens. MUST be overridden in production (any long random string).
    secret_key: str = "dev-only-change-me-please-use-a-long-random-string"
    token_hours: int = 24 * 7
    # Allow anyone to create a new company workspace. Turn off for invite-only deployments.
    allow_signup: bool = True

    # Hazard lookup ---------------------------------------------------------
    # Flood layers are ~1 km; a point is snapped to the worst cell within this many cells (2 = ~2 km),
    # which absorbs geocoding error and the coarse grid.
    flood_search_cells: int = 2
    # Cyclone winds beyond this radius from a track point are ignored by the pipeline.
    cyclone_radius_km: float = 300.0

    # Geocoding ---------------------------------------------------------------
    # offline GeoNames gazetteer is always on; Nominatim is OFF by default because the public
    # server bans bulk use. Point this at a self-hosted instance to enable it.
    nominatim_url: str = ""
    geocoder_user_agent: str = "ClimaScope/1.0 (self-hosted)"


@lru_cache
def get_settings() -> Settings:
    return Settings()
