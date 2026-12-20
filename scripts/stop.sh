#!/usr/bin/env bash
# Stop ClimaScope dev servers left running on the API/web ports.
# Only touches processes whose working directory is inside this repository.
cd "$(dirname "$0")/.." && ROOT="$(pwd)"
for port in "${API_PORT:-8100}" "${WEB_PORT:-3100}"; do
  for pid in $(ss -ltnp 2>/dev/null | grep ":${port} " | grep -o 'pid=[0-9]*' | cut -d= -f2 | sort -u); do
    cwd="$(readlink "/proc/$pid/cwd" 2>/dev/null)"
    case "$cwd" in
      "$ROOT"*) kill "$pid" && echo "stopped pid $pid on :$port" ;;
      *) echo "port $port is used by pid $pid (cwd $cwd): not a ClimaScope process, left alone" ;;
    esac
  done
done
sleep 1
echo done
