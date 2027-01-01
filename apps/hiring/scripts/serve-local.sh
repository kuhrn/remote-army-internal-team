#!/bin/sh
set -eu
cd "$(dirname "$0")/../public"
ra_port="${PORT:-8000}"
exec php -d opcache.enable=0 -d upload_max_filesize=10M -d post_max_size=35M -S "127.0.0.1:$ra_port" -t . ../vendor/laravel/framework/src/Illuminate/Foundation/resources/server.php
