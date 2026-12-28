#!/usr/bin/env sh
set -eu

cd /var/www/html

: "${APP_KEY:?APP_KEY must be supplied by the runtime environment}"

# Dokploy injects the environment before this process starts. Cache only after
# that injection so production values never get baked into the image.
php artisan config:cache

# Apply pending migrations before serving the new release when deployment opts in.
if [ "${RUN_MIGRATIONS:-false}" = "true" ]; then
    php artisan migrate --force
fi

php artisan route:cache
php artisan view:cache

exec "$@"
