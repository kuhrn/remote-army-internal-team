# Shared by the other scripts: loads the settings and defines `dc` (docker compose for this stack).
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"
[ -e .env ] || { echo "Run deploy/setup.sh first."; exit 1; }
setting() { sed -n "s/^$1=//p" .env | tail -1; }
MODE=$(setting MODE)
ctx=$(setting DOCKER_CONTEXT); if [ -n "$ctx" ]; then export DOCKER_CONTEXT=$ctx; fi # optional: a separate Docker on your own computer
files=(-f compose.yml)
if [ "$MODE" = local ]; then files+=(-f compose.local.yml); fi
dc() { docker compose --env-file .env "${files[@]}" "$@"; }
pg() { dc exec -T db psql -v ON_ERROR_STOP=1 -qtAX -U "${PGROLE:-postgres}" -d postgres "$@"; }
