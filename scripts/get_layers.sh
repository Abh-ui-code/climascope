#!/usr/bin/env bash
# Downloads the prebuilt hazard layers into data/layers, instead of `make data && make pipeline`.
set -euo pipefail
cd "$(dirname "$0")/.."

URL="https://github.com/Abh-ui-code/climascope/releases/download/data-v1.0.0/climascope-layers.tar.gz"
SHA256="7d8a4430b15291bc8260305150f7261b889f576f348454811a2f50885dffac51"

tmp="$(mktemp)"
trap 'rm -f "$tmp"' EXIT
echo "Downloading the hazard layers..."
curl -fL --retry 3 -o "$tmp" "$URL"
echo "$SHA256  $tmp" | sha256sum -c --quiet
tar -xzf "$tmp"
echo "Hazard layers are in data/layers. Next: make seed"
