#!/usr/bin/env python3
"""
Vitrinezap · implantar um cliente novo (sistema exclusivo, separado de todos os outros).

Gera o arquivo do Render do cliente em deploy/clientes-vitrinezap/<apelido>.yaml, registra o cliente em
deploy/clientes-vitrinezap/clientes.csv (para nunca repetir banco nem endereço) e mostra o passo a passo
e a mensagem de boas-vindas para mandar no WhatsApp.

Uso (na pasta do repositório):
    python3 deploy/novo-cliente-vitrinezap.py --apelido studiobela --nome "Studio Bela" \
        --nicho salao --plano agenda --dono-email bela@gmail.com --dono-nome "Isabela Souza" \
        --whatsapp 81999990000

Endereço:
    sem --dominio      usa o endereço do Render (vz-<apelido>.onrender.com), bom enquanto
                       vitrinezaphub.com.br não estiver registrado
    --subdominio       usa <apelido>.vitrinezaphub.com.br (depois de registrar o domínio)
    --dominio X        usa um domínio próprio do cliente (ex.: agendar.studiobela.com.br)

O plano Vitrine (R$ 79) não usa este sistema: é só uma página, sem painel nem login.
"""
import argparse
import csv
import re
import sys
from datetime import date
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
PASTA = RAIZ / "deploy" / "clientes-vitrinezap"
REGISTRO = PASTA / "clientes.csv"
DOMINIO_BASE = "vitrinezaphub.com.br"
# plano vendido no site -> nível do sistema (GB_PLANO)
PLANOS = {"agenda": "essential", "catalogo": "professional", "completo": "premium"}
NOMES_PLANO = {"agenda": "Agenda", "catalogo": "Catálogo", "completo": "Completo"}
NICHOS = ("salao", "nail", "cilios", "psicologia", "clinica", "estetica")
RESERVADOS = {"www", "links", "sistema", "dev", "teste", "demo", "send", "rsend", "api", "admin", "mail",
              "app", "painel", "bio"}


def erro(msg):
    print(f"\nERRO: {msg}\n", file=sys.stderr)
    sys.exit(1)


def aspas(v: str) -> str:
    return '"' + v.replace("\\", "\\\\").replace('"', '\\"') + '"'


def main():
    ap = argparse.ArgumentParser(description="Gera a implantação de um cliente novo da Vitrinezap.")
    ap.add_argument("--apelido", required=True, help="nome curto: letras minúsculas, números e hífen (ex.: studiobela)")
    ap.add_argument("--nome", required=True, help="nome do negócio (ex.: \"Studio Bela\")")
    ap.add_argument("--nicho", required=True, choices=NICHOS)
    ap.add_argument("--plano", required=True, choices=tuple(PLANOS),
                    help="agenda, catalogo ou completo (o Vitrine não usa painel)")
    ap.add_argument("--dono-email", required=True)
    ap.add_argument("--dono-nome", required=True)
    ap.add_argument("--whatsapp", help="WhatsApp do cliente com DDD, só números (para a mensagem de boas-vindas)")
    g = ap.add_mutually_exclusive_group()
    g.add_argument("--dominio", help="domínio próprio do cliente (ex.: agendar.studiobela.com.br)")
    g.add_argument("--subdominio", action="store_true", help=f"usa <apelido>.{DOMINIO_BASE}")
    a = ap.parse_args()

    apelido = a.apelido.strip().lower()
    if not re.fullmatch(r"[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])?", apelido):
        erro("apelido inválido: use 2 a 30 letras minúsculas, números ou hífen (ex.: studio-bela).")
    if apelido in RESERVADOS:
        erro(f"\"{apelido}\" é reservado. Escolha outro apelido.")
    email = a.dono_email.strip().lower()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[a-z]{2,}", email):
        erro("e-mail do cliente inválido.")
    zap = re.sub(r"\D", "", a.whatsapp or "")
    if zap and len(zap) not in (10, 11, 12, 13):
        erro("WhatsApp inválido: use DDD + número, ex.: 81999990000.")
    if zap and not zap.startswith("55"):
        zap = "55" + zap

    servico = f"vz-{apelido}"
    banco = "vz_" + apelido.replace("-", "_")
    if a.dominio:
        dominio = a.dominio.strip().lower().removeprefix("https://").removeprefix("http://").rstrip("/")
        if not re.fullmatch(r"(?:[a-z0-9-]+\.)+[a-z]{2,}", dominio):
            erro("domínio inválido.")
        proprio = True
    elif a.subdominio:
        dominio, proprio = f"{apelido}.{DOMINIO_BASE}", True
    else:
        dominio, proprio = f"{servico}.onrender.com", False

    PASTA.mkdir(parents=True, exist_ok=True)
    existentes = []
    if REGISTRO.exists():
        with REGISTRO.open(newline="", encoding="utf-8") as f:
            existentes = list(csv.DictReader(f))
    for r in existentes:
        if r["apelido"] == apelido or r["banco"] == banco:
            erro(f"já existe o cliente \"{r['nome']}\" com esse apelido/banco ({r['banco']}). Banco repetido misturaria os dados.")
        if r["dominio"] == dominio:
            erro(f"o endereço {dominio} já é do cliente \"{r['nome']}\".")
    arq = PASTA / f"{apelido}.yaml"
    if arq.exists():
        erro(f"{arq.relative_to(RAIZ)} já existe.")

    dominios = f"    domains:\n      - {dominio}\n" if proprio else ""
    arq.write_text(f"""# Vitrinezap · {a.nome} (gerado por deploy/novo-cliente-vitrinezap.py em {date.today():%d/%m/%Y})
# Sistema exclusivo: serviço, banco, chave de login e endereço só deste cliente.
# Criar: Render > New > Blueprint > repositório vitrinezap > branch main
#        > Blueprint Path: deploy/clientes-vitrinezap/{apelido}.yaml
services:
  - type: web
    name: {servico}
    runtime: docker
    dockerfilePath: ./Dockerfile
    plan: starter
    region: virginia
    branch: main
    autoDeploy: true
    healthCheckPath: /health
{dominios}    envVars:
      - key: PLATAFORMA           # liga o modo Vitrinezap (cores, fontes e vocabulário)
        value: vitrinezap
      - key: NICHO
        value: {a.nicho}
      - key: GB_SHOP_DOMAIN
        value: {DOMINIO_BASE}
      - key: MONGO_URL            # o mesmo link do Atlas de sempre (mongodb+srv://...)
        sync: false
      - key: DB_NAME              # banco SÓ deste cliente. Nunca reutilize.
        value: {banco}
      - key: JWT_SECRET           # gerado pelo Render: login daqui não vale em nenhum outro cliente
        generateValue: true
      - key: GB_PLANO             # plano {NOMES_PLANO[a.plano]}
        value: {PLANOS[a.plano]}
      - key: SHOP_NAME
        value: {aspas(a.nome)}
      - key: ADMIN_EMAIL          # login do cliente no painel
        value: {email}
      - key: ADMIN_NAME
        value: {aspas(a.dono_nome.strip())}
      - key: ADMIN_PASSWORD       # senha provisória (o cliente troca no 1º acesso). Digite no Render, não aqui.
        sync: false
      - key: SUPPORT_EMAILS       # seu e-mail, para você entrar e dar suporte
        sync: false
      - key: SITE_URL
        value: https://{dominio}
      - key: CLIENT_EMAIL_DOMAIN
        value: clientes.{DOMINIO_BASE}
      - key: RESEND_API_KEY       # chave só de envio do Resend. Não crie SMTP_HOST: ele desliga o Resend.
        sync: false
      - key: RESEND_FROM
        value: {aspas(f"{re.sub(r'[<>,;:@]', ' ', a.nome).strip()} <nao-responda@{DOMINIO_BASE}>")}
      - key: EMAIL_REPLY_TO       # respostas dos clientes vão para o dono
        value: {email}
""", encoding="utf-8")

    novo = not REGISTRO.exists()
    with REGISTRO.open("a", newline="", encoding="utf-8") as f:
        w = csv.writer(f)
        if novo:
            w.writerow(["apelido", "nome", "nicho", "plano", "dono_email", "dominio", "servico", "banco", "criado_em"])
        w.writerow([apelido, a.nome, a.nicho, a.plano, email, dominio, servico, banco, date.today().isoformat()])

    if not proprio:
        dns = (f"Sem domínio por enquanto: o endereço é https://{dominio}\n"
               f"     (confira em Render > {servico} se o .onrender.com saiu igual; se não, ajuste SITE_URL)")
    elif dominio.endswith("." + DOMINIO_BASE):
        dns = (f"Registro.br > {DOMINIO_BASE} > Configurar zona DNS > Nova entrada:\n"
               f"     CNAME  |  {apelido}  |  {servico}.onrender.com")
    else:
        dns = f"No provedor do domínio do cliente: CNAME de {dominio} apontando para {servico}.onrender.com"

    primeiro = a.dono_nome.strip().split()[0]
    msg = (f"Oi, {primeiro}! O sistema da {a.nome} está pronto 🎉\n\n"
           f"Seu painel: https://{dominio}/login\n"
           f"E-mail: {email}\n"
           f"Senha provisória: (vou te mandar na próxima mensagem)\n\n"
           f"No primeiro acesso o sistema pede para você criar a sua senha. "
           f"Pelo painel você muda serviços, preços, horários e fotos, e acompanha a agenda.\n\n"
           f"O link para suas clientes é https://{dominio}. Coloque na bio do Instagram e no "
           f"WhatsApp Business. Qualquer dúvida, é só me chamar aqui.")
    print(f"""
OK! Arquivos gerados:
  - deploy/clientes-vitrinezap/{apelido}.yaml
  - deploy/clientes-vitrinezap/clientes.csv (registro de todos os clientes)

PASSO A PASSO · {a.nome} ({a.nicho}, plano {NOMES_PLANO[a.plano]})
  1. Envie para o GitHub:
       git add deploy/clientes-vitrinezap && git commit -m "Novo cliente Vitrinezap: {apelido}" && git push
  2. Render > New > Blueprint > repositório vitrinezap > branch main
       Blueprint Path: deploy/clientes-vitrinezap/{apelido}.yaml
     Preencha: MONGO_URL (o de sempre), ADMIN_PASSWORD (senha provisória) e SUPPORT_EMAILS (seu e-mail).
  3. {dns}
  4. Abra https://{dominio}/login com o SEU e-mail de suporte e deixe tudo pronto:
       - Marca e regras: logo, fotos, WhatsApp, Instagram, endereço, horários e PIX;
       - Serviços e preços do cliente (já vêm exemplos do ramo para editar).
  5. Teste: marque um horário pelo site e confira se chega no painel e no WhatsApp.
  6. Mande a mensagem abaixo e, em OUTRA mensagem, a senha provisória.
""")
    print("Mensagem pronta para o cliente:\n")
    print("  " + msg.replace("\n", "\n  "))
    if zap:
        from urllib.parse import quote
        print(f"\nAbrir já no WhatsApp do cliente:\n  https://wa.me/{zap}?text={quote(msg)}")
    print()


if __name__ == "__main__":
    main()
