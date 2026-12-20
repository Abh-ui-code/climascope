"""Shared pipeline helpers: paths, scenario keys, manifest writing."""
from __future__ import annotations

import json
from datetime import UTC, datetime
from pathlib import Path

from app.config import get_settings

S = get_settings()
RAW = S.raw_dir
LAYERS = S.layers_dir

# Scenario/time keys used everywhere (pipeline file names, API, DB).
SCENARIOS = ("ssp245", "ssp585")
YEARS = (2030, 2050)
BASELINE_YEAR = 2020
KEYS = ["baseline"] + [f"{s}_{y}" for s in SCENARIOS for y in YEARS]


def layer_path(name: str) -> Path:
    LAYERS.mkdir(parents=True, exist_ok=True)
    return LAYERS / name


def update_manifest(entry_key: str, entry: dict) -> None:
    p = layer_path("manifest.json")
    m = json.loads(p.read_text()) if p.exists() else {"layers": {}}
    entry["built_at"] = datetime.now(UTC).isoformat(timespec="seconds")
    m["layers"][entry_key] = entry
    p.write_text(json.dumps(m, indent=2))
