#!/usr/bin/env bash
# Aplica uma atualização: ./atualizar.sh /caminho/atualizacao.tar.gz  (ou sem argumento, só recompila)
set -euo pipefail
cd "$(dirname "$0")"
if [ -n "${1:-}" ]; then
  ./backup.sh || true
  tar -xzf "$1" -C ..
fi
docker compose up -d --build
docker image prune -f >/dev/null
echo "ATUALIZADO COM SUCESSO"
