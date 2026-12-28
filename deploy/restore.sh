#!/usr/bin/env bash
# Replaces ALL data on this server with a backup. Practise on Staging every month.
#   deploy/restore.sh backups/remote-army-….tar.gz.enc
# To restore another server's backup, set its passphrase: BACKUP_PASSPHRASE=… deploy/restore.sh …
file=$(cd "$(dirname "${1:?backup file missing}")" && pwd)/$(basename "$1")
. "$(dirname "$0")/lib.sh"
echo "This replaces every record on $(setting DASHBOARD_URL) and $(setting HIRING_URL) with $(basename "$file")."
read -r -p 'Type RESTORE to continue: ' yes; [ "$yes" = RESTORE ] || { echo "Stopped. Nothing changed."; exit 1; }
umask 077; tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
export BACKUP_PASSPHRASE=${BACKUP_PASSPHRASE:-$(setting BACKUP_PASSPHRASE)}
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in "$file" | tar -C "$tmp" -xzf -
pg -c "select name from deploy.applied order by name" | diff - "$tmp/migrations.txt" >/dev/null || { echo "This backup is from a different version of the dashboard. Check out the matching code first. Nothing changed."; exit 1; }
dc stop web functions realtime rest auth >/dev/null 2>&1
# Everything in one transaction: if any part fails, the old data stays.
{ echo "begin; set session_replication_role = replica;"
  PGROLE=supabase_admin pg -c "select format('truncate %s cascade;', string_agg(format('%I.%I', schemaname, tablename), ', ')) from pg_tables where schemaname in ('public','auth') and tablename <> 'schema_migrations'"
  cat "$tmp/dashboard.sql"; echo "commit;"; } | PGROLE=supabase_admin pg >/dev/null
dc exec -T hiring-db sh -c 'MYSQL_PWD=$MYSQL_ROOT_PASSWORD mysql -uroot hiring' < "$tmp/hiring.sql"
dc exec -T hiring sh -c 'find storage/app/private -mindepth 1 -delete; tar -C storage/app/private -xf - && chown -R www-data:www-data storage/app/private' < "$tmp/uploads.tar"
dc up -d --wait --wait-timeout 180 >/dev/null 2>&1
echo "Restored. The hiring app's saved email password only works if HIRING_APP_KEY matches the server the backup came from."
