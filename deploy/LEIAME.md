# GestorBarber numa VPS

Tudo roda em Docker: banco (MongoDB), sistema (FastAPI) e site (React) com HTTPS automático (Caddy).

## Instalar (uma vez)

1. Contrate uma VPS **Ubuntu 24.04**, com no mínimo **2 GB de RAM**.
2. Envie o pacote para a VPS (no PowerShell do Windows):
   `scp barbearia-vps.tar.gz root@IP_DA_VPS:/opt/`
3. Entre na VPS: `ssh root@IP_DA_VPS`
4. Rode:
   ```
   mkdir -p /opt/barbearia && cd /opt/barbearia && tar -xzf /opt/barbearia-vps.tar.gz
   cd deploy && sudo ./instalar.sh /opt/backup-barbearia.json
   ```
   (sem backup, rode só `sudo ./instalar.sh`)
5. No Registro.br, troque os dois registros **A** para o IP da VPS. O CNAME `www` continua igual.

## Dia a dia

| O que | Comando (dentro de /opt/barbearia/deploy) |
|---|---|
| Aplicar atualização | `./atualizar.sh /opt/atualizacao.tar.gz` |
| Ver erros do sistema | `docker compose logs -f backend` |
| Reiniciar tudo | `docker compose restart` |
| Backup agora | `./backup.sh` (automático todo dia às 03:30, guarda 14 dias em /opt/barbearia/backups) |
| Restaurar backup do painel | `./restaurar.sh /opt/backup-barbearia.json` |
| Mudar chaves (Pagar.me, e-mail) | `nano .env` e depois `docker compose up -d` |

## E-mail (Gmail)

Na conta Google: Segurança → Verificação em duas etapas (ligar) → Senhas de app → criar.
No `.env`: `SMTP_USER=seuemail@gmail.com` e `SMTP_PASSWORD=` a senha de app de 16 letras.

## Importante

- O arquivo `.env` tem as senhas do sistema. Não compartilhe.
- Os backups em `/opt/barbearia/backups` têm dados dos clientes. Copie de vez em quando para fora da VPS.
