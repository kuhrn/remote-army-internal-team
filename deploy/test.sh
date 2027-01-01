#!/usr/bin/env bash
# Runs every test for both apps on this computer, side by side. Add "e2e" to also check the running local stack.
cd "$(dirname "$0")/.." || exit 1
logs=$(mktemp -d); trap 'rm -rf "$logs"' EXIT; pids=() names=()
run() { names+=("$1"); ( shift; "$@" ) > "$logs/${#names[@]}" 2>&1 & pids+=($!); }
for t in $(node -p 'Object.keys(require("./package.json").scripts).filter(k => k.startsWith("test:")).join(" ")'); do run "dashboard $t" npm run -s "$t"; done
run "dashboard build" npm run -s build
if [ -d apps/hiring/vendor ] && [ -f apps/hiring/.env ]; then
  # TEST_TOKEN gives each file its own scratch folder, as they run at the same time
  for f in apps/hiring/tests/Feature/*Test.php; do run "hiring $(basename "$f" .php)" env TEST_TOKEN="$(basename "$f" .php)" php apps/hiring/vendor/bin/phpunit -c apps/hiring/phpunit.xml "$f"; done
else echo "SKIP  hiring tests: first run  cd apps/hiring && composer install && cp .env.example .env && php artisan key:generate"; skipped=1; fi
bad=${skipped:-0}
for i in "${!pids[@]}"; do
  if wait "${pids[$i]}"; then echo "ok    ${names[$i]}"; else echo "FAIL  ${names[$i]}"; tail -30 "$logs/$((i + 1))"; bad=1; fi
done
if [ "${1:-}" = e2e ]; then node deploy/local/e2e.test.mjs || bad=1; fi
[ "$bad" = 0 ] && echo "Everything passed."; exit "$bad"
