#!/usr/bin/env bash
# One encrypted file with both databases and the applicants' uploads. Run nightly by cron.
# Keeps 30 days here, and copies to BACKUP_REMOTE when that is set.
. "$(dirname "$0")/lib.sh"
umask 077
out=${BACKUP_DIR:-$PWD/backups}; mkdir -p "$out"
tmp=$(mktemp -d); trap 'rm -rf "$tmp"' EXIT
stamp=$(date +%Y%m%d-%H%M%S)
# Dashboard: the data of the app and of sign-in. The tables themselves come from supabase/migrations.
dc exec -T db pg_dump -U supabase_admin -d postgres --data-only --disable-triggers -n public -n auth -T auth.schema_migrations > "$tmp/dashboard.sql"
pg -c "select name from deploy.applied order by name" > "$tmp/migrations.txt"
dc exec -T hiring-db sh -c 'MYSQL_PWD=$MYSQL_ROOT_PASSWORD mysqldump -uroot --single-transaction --no-tablespaces --set-gtid-purged=OFF hiring' > "$tmp/hiring.sql"
dc exec -T hiring tar -C storage/app/private -cf - . > "$tmp/uploads.tar"
grep -q "PostgreSQL database dump complete" "$tmp/dashboard.sql" && grep -q "Dump completed" "$tmp/hiring.sql" || { echo "Backup incomplete, not saved."; exit 1; }
file="$out/remote-army-$stamp.tar.gz.enc"
BACKUP_PASSPHRASE=$(setting BACKUP_PASSPHRASE); export BACKUP_PASSPHRASE
tar -C "$tmp" -czf - . | openssl enc -aes-256-cbc -pbkdf2 -iter 200000 -salt -pass env:BACKUP_PASSPHRASE -out "$file.part"
openssl enc -d -aes-256-cbc -pbkdf2 -iter 200000 -pass env:BACKUP_PASSPHRASE -in "$file.part" | tar -tzf - >/dev/null
mv "$file.part" "$file"
remote=$(setting BACKUP_REMOTE)
if [ -n "$remote" ]; then rclone copy "$file" "$remote" && rclone delete --min-age 30d "$remote"; fi
find "$out" -name 'remote-army-*.tar.gz.enc' -mtime +30 -delete
echo "Backup saved: $(basename "$file") ($(du -h "$file" | cut -f1))${remote:+, copied to $remote}"
