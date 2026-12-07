#!/usr/bin/env bash
# Instala o GestorBarber de uma barbearia numa VPS Ubuntu (22.04 ou 24.04).
# Uso: sudo ./instalar.sh [/caminho/backup.json]
set -euo pipefail
cd "$(dirname "$0")"
[ "$(id -u)" = "0" ] || { echo "Rode com sudo: sudo ./instalar.sh"; exit 1; }

echo "==> 1/6 Atualizando o sistema e instalando o Docker"
apt-get update -y
apt-get install -y ca-certificates curl ufw cron
if ! command -v docker >/dev/null; then curl -fsSL https://get.docker.com | sh; fi

echo "==> 2/6 Memória extra (swap) para compilar o site"
if [ "$(swapon --show | wc -l)" = "0" ] && [ "$(free -m | awk '/Mem:/{print $2}')" -lt 3500 ]; then
  fallocate -l 2G /swapfile && chmod 600 /swapfile && mkswap /swapfile && swapon /swapfile
  grep -q '/swapfile' /etc/fstab || echo '/swapfile none swap sw 0 0' >> /etc/fstab
fi

echo "==> 3/6 Firewall (libera só SSH, HTTP e HTTPS)"
ufw allow OpenSSH >/dev/null; ufw allow 80/tcp >/dev/null; ufw allow 443 >/dev/null
ufw --force enable >/dev/null

echo "==> 4/6 Configuração (.env)"
if [ ! -f .env ]; then
  cp .env.example .env
  read -r -p "Seu e-mail (avisos do certificado HTTPS): " ACME
  read -r -p "E-mail do master (primeiro acesso, se o banco estiver vazio): " ADM
  sed -i "s|^ACME_EMAIL=.*|ACME_EMAIL=$ACME|; s|^ADMIN_EMAIL=.*|ADMIN_EMAIL=$ADM|" .env
  sed -i "s|^JWT_SECRET=.*|JWT_SECRET=$(openssl rand -hex 32)|" .env
  sed -i "s|^ADMIN_PASSWORD=.*|ADMIN_PASSWORD=$(openssl rand -base64 18 | tr -d '/+=')|" .env
  chmod 600 .env
fi
# CPU sem AVX não roda o MongoDB 5+; usa a versão compatível
if ! grep -qm1 avx /proc/cpuinfo && ! grep -q '^MONGO_IMAGE=' .env; then echo "MONGO_IMAGE=mongo:4.4" >> .env; fi
chmod +x ./*.sh

echo "==> 5/6 Compilando e subindo (pode levar 5-10 minutos na primeira vez)"
docker compose build
docker compose up -d mongo
until docker compose exec -T mongo sh -c "mongosh --quiet --eval 1 >/dev/null 2>&1 || mongo --quiet --eval 1 >/dev/null 2>&1"; do echo "aguardando o banco..."; sleep 3; done
if [ -n "${1:-}" ]; then
  FILE="$(realpath "$1")"
  docker compose run --rm --no-deps -v "$FILE":/backup.json:ro -v "$PWD/restaurar.py":/restaurar.py:ro \
    backend python /restaurar.py /backup.json
fi
docker compose up -d

echo "==> 6/6 Backup automático diário às 03:30"
( crontab -l 2>/dev/null | grep -v 'deploy/backup.sh'; echo "30 3 * * * $PWD/backup.sh >> $PWD/../backups.log 2>&1" ) | crontab -

IP=$(curl -fsS https://api.ipify.org || hostname -I | awk '{print $1}')
echo
echo "PRONTO! Site subindo em https://$(grep ^DOMAIN= .env | cut -d= -f2)"
echo "IP desta VPS: $IP  (é este IP que vai nos registros A do Registro.br)"
[ -z "${1:-}" ] && echo "Senha inicial do master: $(grep ^ADMIN_PASSWORD= .env | cut -d= -f2)  (troque no primeiro acesso)"
echo "Ver logs: cd $PWD && docker compose logs -f backend"
