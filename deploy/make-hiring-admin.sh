#!/usr/bin/env bash
# Creates the first hiring app login (role: developer) and prints a temporary password, once.
#   deploy/make-hiring-admin.sh you@remotearmyph.com "Your Name"
. "$(dirname "$0")/lib.sh"
email=${1:?email missing} name=${2:?name missing} pass=$(openssl rand -hex 8)
dc exec -T -e NEW_EMAIL="$email" -e NEW_NAME="$name" -e NEW_PASS="$pass" hiring php artisan tinker --execute '
$e = strtolower(trim(getenv("NEW_EMAIL")));
if (App\Models\User::where("email", $e)->exists()) { echo "exists"; return; }
$u = new App\Models\User(); $u->forceFill(["name" => getenv("NEW_NAME"), "email" => $e, "password" => Illuminate\Support\Facades\Hash::make(getenv("NEW_PASS")), "role" => App\Enums\UserRole::DEVELOPER, "status" => App\Enums\UserStatus::ACTIVE, "must_change_password" => true])->save(); echo "created";' | tee /tmp/ra-hiring-admin.$$ >/dev/null
r=$(cat /tmp/ra-hiring-admin.$$); rm -f /tmp/ra-hiring-admin.$$
case $r in *created*) echo "Hiring login created: $email  temporary password: $pass (it must be changed at first sign-in)" ;;
  *exists*) echo "$email already has a hiring login. Nothing changed." ;; *) echo "Failed: $r"; exit 1 ;; esac
