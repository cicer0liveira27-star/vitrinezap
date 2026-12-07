#!/usr/bin/env bash
# Cópia de segurança diária do banco (roda sozinho às 03:30). Guarda 14 dias.
set -euo pipefail
cd "$(dirname "$0")"
DB_NAME="$(grep -m1 "^DB_NAME=" .env | cut -d= -f2-)"
mkdir -p ../backups
F="../backups/banco-$(date +%Y-%m-%d_%H%M).archive.gz"
docker compose exec -T mongo sh -c "mongodump --quiet --archive --gzip --db '$DB_NAME'" > "$F"
find ../backups -name 'banco-*.archive.gz' -mtime +14 -delete
echo "Backup salvo em $(realpath "$F")"
