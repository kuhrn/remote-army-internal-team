#!/usr/bin/env bash
# Builds and starts (or updates) everything, then waits until it is healthy.
. "$(dirname "$0")/lib.sh"
dc up -d --build --remove-orphans --wait --wait-timeout 300 "$@"
echo "Dashboard: $(setting DASHBOARD_URL)"
echo "Hiring:    $(setting HIRING_URL)"
if [ "$MODE" = local ]; then echo "Emails:    http://localhost:8025"; fi
