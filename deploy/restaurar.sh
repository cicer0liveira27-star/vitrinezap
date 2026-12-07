#!/usr/bin/env bash
# Uso: ./restaurar.sh /caminho/backup-barbearia-AAAA-MM-DD.json
set -euo pipefail
cd "$(dirname "$0")"
FILE="${1:-}"
[ -f "$FILE" ] || { echo "Informe o arquivo de backup. Ex.: ./restaurar.sh /opt/backup-barbearia.json"; exit 1; }
FILE="$(realpath "$FILE")"
read -r -p "Isso APAGA os dados atuais do site na VPS e coloca os do backup. Continuar? (s/N) " ok
[ "${ok,,}" = "s" ] || { echo "Cancelado."; exit 0; }
./backup.sh || true   # guarda uma cópia do que existe hoje, por segurança
docker compose up -d mongo
until docker compose exec -T mongo sh -c "mongosh --quiet --eval 1 >/dev/null 2>&1 || mongo --quiet --eval 1 >/dev/null 2>&1"; do echo "aguardando o banco..."; sleep 3; done
docker compose build backend
docker compose run --rm --no-deps \
  -v "$FILE":/backup.json:ro -v "$PWD/restaurar.py":/restaurar.py:ro \
  backend python /restaurar.py /backup.json
docker compose up -d
docker compose restart backend
echo "Restauração concluída."
