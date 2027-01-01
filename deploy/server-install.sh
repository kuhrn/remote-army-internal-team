#!/usr/bin/env bash
# Prepares a NEW Hostinger VPS (Ubuntu 24.04): Docker, firewall, automatic security updates, nightly backup, health check.
# Run once as root from the project folder. Don't run it on a server that already hosts something else.
set -euo pipefail
[ "$(id -u)" = 0 ] || { echo "Run as root."; exit 1; }
. /etc/os-release; [ "$ID" = ubuntu ] || { echo "This is for Ubuntu."; exit 1; }
if [ -n "$(ss -ltnH '( sport = :80 or sport = :443 )')" ]; then echo "Something already uses port 80 or 443 (for example Dokploy). Use a new server, or stop that first."; exit 1; fi
dir=$(cd "$(dirname "$0")/.." && pwd)
export DEBIAN_FRONTEND=noninteractive
apt-get update -q && apt-get install -yq docker.io docker-compose-v2 docker-buildx ufw fail2ban unattended-upgrades rclone cron curl openssl
systemctl enable --now docker cron fail2ban
ufw allow OpenSSH && ufw allow 80/tcp && ufw allow 443 && ufw --force enable
printf 'APT::Periodic::Update-Package-Lists "1";\nAPT::Periodic::Unattended-Upgrade "1";\n' > /etc/apt/apt.conf.d/20auto-upgrades
# Passwords are switched off only when a key is already in place, so nobody is locked out.
if [ -s /root/.ssh/authorized_keys ]; then
  printf 'PasswordAuthentication no\nPermitRootLogin prohibit-password\n' > /etc/ssh/sshd_config.d/00-remote-army.conf; sshd -t && systemctl reload ssh
else echo "NOTE: no SSH key found, so password sign-in stays on. Add a key and run this again."; fi
[ -e /swapfile ] || { fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile >/dev/null && swapon /swapfile && echo '/swapfile none swap sw 0 0' >> /etc/fstab; }
cat > /etc/cron.d/remote-army <<CRON
SHELL=/bin/bash
PATH=/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin
# Server time is UTC: 18:00 UTC = 2:00 AM Manila
0 18 * * * root $dir/deploy/backup.sh >> /var/log/remote-army-backup.log 2>&1
*/5 * * * * root $dir/deploy/health.sh > /var/log/remote-army-health.log 2>&1
CRON
echo "Server ready. Next: deploy/setup.sh server <dashboard address> <hiring address>"
