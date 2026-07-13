#!/usr/bin/env bash
# demo.sh — One-command demo setup for Hypocrisy Auditor
# Usage: npm run demo
#
# What this does:
#   1. Start Supermemory Local via docker compose
#   2. Wait for it to pass its healthcheck (up to 60s)
#   3. Ingest the sample dataset (18 events)
#   4. Run the contradiction audit for sample-dev
#   5. Start the web server at http://localhost:8787
set -euo pipefail

GREEN='\033[38;2;61;220;132m'
ACCENT='\033[38;2;124;108;255m'
AMBER='\033[38;2;255;177;77m'
RESET='\033[0m'

log() { echo -e "${ACCENT}▸${RESET}  $1"; }
ok()  { echo -e "${GREEN}✔${RESET}  $1"; }
warn(){ echo -e "${AMBER}⚠${RESET}  $1"; }

echo ""
log "Starting Hypocrisy Auditor demo…"
echo ""

# ── 1. Bring up Supermemory ──────────────────────────────────────────────────
if command -v docker &>/dev/null && command -v docker compose &>/dev/null 2>&1; then
  log "Starting Supermemory Local via docker compose…"
  docker compose up -d --wait 2>&1 | grep -v "^#" || true

  log "Waiting for Supermemory health check (up to 60s)…"
  timeout=60
  elapsed=0
  until docker compose ps supermemory --format json 2>/dev/null | grep -q '"Health":"healthy"' || \
        curl -sf http://localhost:6767/health >/dev/null 2>&1; do
    sleep 2
    elapsed=$((elapsed + 2))
    if [ $elapsed -ge $timeout ]; then
      warn "Supermemory docker healthcheck timed out. Trying npx fallback…"
      break
    fi
  done
else
  warn "Docker not found — trying npx supermemory local instead."
  warn "Start it in a separate terminal: npx supermemory local"
fi

# ── Fallback: if Supermemory isn't reachable via docker, try npx ─────────────
if ! curl -sf http://localhost:6767/health >/dev/null 2>&1; then
  warn "Supermemory not reachable at :6767."
  warn "Starting via npx supermemory local (background)…"
  npx supermemory local &
  SM_PID=$!
  sleep 10
  if ! curl -sf http://localhost:6767/health >/dev/null 2>&1; then
    echo -e "\n${AMBER}✖${RESET}  Could not start Supermemory. Please start it manually:"
    echo "     npx supermemory local"
    echo "  Then re-run: npm run demo"
    exit 1
  fi
fi

ok "Supermemory is running at http://localhost:6767"
echo ""

# ── 2. Ingest sample data ────────────────────────────────────────────────────
log "Ingesting sample dataset (18 events → 5 contradictory arcs)…"
npx tsx src/cli.ts ingest --file data/sample-events.json --user sample-dev
echo ""

# ── 3. Run audit ─────────────────────────────────────────────────────────────
log "Running contradiction audit for sample-dev…"
npx tsx src/cli.ts audit sample-dev
echo ""

# ── 4. Start web server ──────────────────────────────────────────────────────
ok "Demo ready!  Opening web UI at ${GREEN}http://localhost:8787${RESET}"
echo ""
npx tsx src/server.ts
