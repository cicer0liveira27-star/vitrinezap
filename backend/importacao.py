"""
Importação de clientes (botão no painel → Planos).
Planilha no modelo clientes_completo.csv (o mesmo do "Exportar clientes"): uma linha por cliente,
com dados pessoais, plano, valor, vencimento e status (Regular/Atrasado).
Cliente novo entra com a senha padrão; cliente que já existe tem os dados e o plano atualizados
e mantém a senha. Nada é apagado.
"""
import calendar
import csv
import io
import re
import uuid
from datetime import datetime, timezone

import bcrypt

# Plano antigo → plano novo (cliente mantém o valor que já paga até você mudar no painel)
PLAN_MAP = {
    "plano de corte e barba ilimitado": "vip",
    "plano de corte ilimitado": "premium",
    "plano de barba ilimitado": "essencial",
    "plano exclusivo": "vip",
}

DEFAULT_PLANS = [
    {"id": "essencial", "name": "Essencial", "price": 49.99, "order": 1,
     "benefits": ["Barba ilimitada", "5% off nos produtos", "Fila"]},
    {"id": "premium", "name": "Premium", "price": 69.99, "order": 2,
     "benefits": ["Cortes ilimitados", "5% off nos produtos", "Agendamento", "Fila"]},
    {"id": "vip", "name": "VIP", "price": 100.00, "order": 3,
     "benefits": ["Corte + barba", "5% off nos produtos", "Agendamento", "Fila"]},
]

STAFF_ROLES = ("master", "admin", "barbeiro", "recepcionista")
PLAN_IDS = {p["id"] for p in DEFAULT_PLANS}

def norm_billing(v) -> str:
    """Cobrança do plano: Manual, Site-Pix ou Site-Crédito (nomes antigos são convertidos)."""
    t = (v or "").strip().lower().replace("é", "e").replace("ã", "a")
    if "pix" in t: return "Site-Pix"
    if any(k in t for k in ("cashpag", "cartao", "credito", "card")): return "Site-Crédito"
    return "Manual"

def now_iso():
    return datetime.now(timezone.utc).isoformat()


def digits(s):
    return re.sub(r"\D", "", s or "")


def clean_name(s):
    s = re.sub(r"^[\s:;.,-]+|[\s:;.,-]+$", "", s or "")
    s = re.sub(r"\s*\(.*?\)\s*", " ", s)
    s = re.sub(r"\s+", " ", s).strip()
    small = ("da", "de", "do", "das", "dos", "e")
    return " ".join(w.lower() if w.lower() in small else w[:1].upper() + w[1:].lower() for w in s.split(" ")) if s else s


def br_date(s):
    try:
        d = datetime.strptime((s or "").strip(), "%d/%m/%Y").date()
        return d if 1900 <= d.year <= 2100 else None
    except Exception:
        return None


def money(s):
    s = re.sub(r"[^\d,]", "", s or "").replace(",", ".")
    try:
        return float(s)
    except Exception:
        return None


def add_month(d):
    y, m = (d.year + 1, 1) if d.month == 12 else (d.year, d.month + 1)
    return d.replace(year=y, month=m, day=min(d.day, calendar.monthrange(y, m)[1]))


def parse_csv(text: str) -> list:
    text = (text or "").lstrip("﻿")
    sample = text[:2000]
    delim = ";" if sample.count(";") > sample.count(",") else ","
    return list(csv.DictReader(io.StringIO(text), delimiter=delim))


def _status_from_sheet(v: str) -> str:
    v = (v or "").strip().lower()
    if v == "pendente":  # aguardando o 1º pagamento (vem do "Exportar clientes")
        return "pendente"
    # Inativo/cancelado/atrasado = não está pagando → entra como "atrasado"
    return "atrasado" if any(w in v for w in ("atras", "inadimpl", "vencid", "pendente", "inativ", "cancel", "suspens")) else "regular"


IMPORT_SOURCES = ("importacao", "importacao_site_antigo")


async def run_import(db, contratos_text, clientes_text: str, senha: str, *, dry: bool = True, today=None,
                     substituir: bool = False) -> dict:
    if len(senha or "") < 8:
        raise ValueError("A senha padrão precisa ter pelo menos 8 caracteres.")
    # Aceita uma ou várias planilhas de contratos (ex.: ativos + inativos)
    texts = contratos_text if isinstance(contratos_text, (list, tuple)) else [contratos_text]
    contratos = [r for t in texts for r in parse_csv(t) if "@" in (r.get("Email") or "")]
    # Se o mesmo e-mail aparecer em mais de uma planilha, vale a linha Regular (contrato vigente)
    contratos.sort(key=lambda r: _status_from_sheet(r.get("Status")) != "regular")
    if not contratos:
        raise ValueError("Planilha sem linhas válidas (coluna Email).")
    # Modelo completo (uma planilha só, já com CPF/endereço/plano/status): dispensa a planilha Clientes
    completo = "CPF" in contratos[0] and "Status" in contratos[0]
    clientes = contratos if completo else parse_csv(clientes_text or "")
    if not clientes or "Email" not in clientes[0]:
        raise ValueError("Envie a planilha Clientes (ou use o modelo completo, com CPF e Status na mesma planilha).")
    today = today or datetime.now(timezone.utc).date()
    summary = {"simulacao": dry}

    # Planos da própria barbearia: aceita o id ou o nome do plano (ex.: "VIP" ou "vip")
    plan_ids, plan_names = set(), {}
    for p in await db.plans.find({}, {"_id": 0, "id": 1, "name": 1}).to_list(200):
        plan_ids.add(p["id"]); plan_names[(p.get("name") or "").strip().lower()] = p["id"]
    if not plan_ids and not dry:
        for p in DEFAULT_PLANS:
            await db.plans.update_one({"id": p["id"]}, {"$setOnInsert": {**p, "active": True}}, upsert=True)
            plan_ids.add(p["id"]); plan_names[p["name"].lower()] = p["id"]
    if not plan_ids:
        plan_ids, plan_names = set(PLAN_IDS), {p["name"].lower(): p["id"] for p in DEFAULT_PLANS}

    by_email = {(c.get("Email") or "").strip().lower(): c for c in clientes if c.get("Email")}
    by_phone = {}
    for c in clientes:
        by_phone.setdefault(digits(c.get("Telefone")), []).append(c)

    pwd_hash = bcrypt.hashpw(senha.encode(), bcrypt.gensalt()).decode()
    report, seen = [], set()
    n_new = n_existing = n_skip = 0
    for r in contratos:
        email = r["Email"].strip().lower()
        if email in seen:
            continue
        seen.add(email)
        c, how = by_email.get(email), "e-mail"
        if not c:
            cands = by_phone.get(digits(r.get("Telefone")), [])
            c, how = (cands[0], "telefone") if len(cands) == 1 else (None, "-")
        plano = (r.get("Plano") or "").strip().lower()
        plan_id = plano if plano in plan_ids else (plan_names.get(plano) or
            PLAN_MAP.get(plano) or PLAN_MAP.get((r.get("Plano (original)") or "").strip().lower()))
        if plan_id and plan_id not in plan_ids: plan_id = None
        if completo:
            how = r.get("Cruzado por") or "modelo completo"
        sem_plano = completo and not (r.get("Plano") or "").strip()  # cliente sem plano: cadastra só os dados
        if not c or (not plan_id and not sem_plano):
            n_skip += 1
            report.append({"cliente": r.get("Cliente") or r.get("Nome"), "email": email, "resultado": "NÃO CADASTRADO",
                           "motivo": "não está na planilha Clientes" if not c else f"plano desconhecido: {r.get('Plano')}"})
            continue

        status = _status_from_sheet(r.get("Status"))
        sheet_due = br_date(r.get("Vencimento"))
        due = sheet_due or add_month(today)
        while status == "regular" and due < today:  # Regular = ciclo atual pago
            due = add_month(due)
        if status == "atrasado" and due >= today:  # regra: só atrasa depois do vencimento
            status = "regular"
        birth = br_date(c.get("Data de nascimento"))
        profile = {
            "name": clean_name(c.get("Nome") or r.get("Cliente")),
            "matched_by": how,
            "phone": (c.get("Telefone") or r.get("Telefone") or "").strip() or None,
            "cpf": (c.get("CPF") or "").strip() or None,
            "birth_date": birth.isoformat() if birth else None,
            "address": {k: (c.get(src) or "").strip() for k, src in (
                ("street", "Logradouro"), ("number", "Número"), ("district", "Bairro"),
                ("city", "Cidade"), ("state", "UF"))},
            "legacy_id": c.get("ID") or c.get("ID cadastro"),
            "registered_at": (br_date(c.get("Data de cadastro")) or today).isoformat(),
            "last_visit": br_date(c.get("Data útima visita") or c.get("Data última visita")).isoformat()
                          if br_date(c.get("Data útima visita") or c.get("Data última visita")) else None,
        }

        existing = await db.users.find_one({"email": email}, {"_id": 0})
        if existing and existing.get("role") in STAFF_ROLES:
            uid, action = existing["id"], "JÁ EXISTIA (equipe) · plano vinculado"
            fill = {k: v for k, v in profile.items() if v and not existing.get(k)}
            if not dry and fill:
                await db.users.update_one({"id": uid}, {"$set": fill})
            n_existing += 1
        else:
            uid = existing["id"] if existing else str(uuid.uuid4())
            action = "CADASTRADO" if not existing else "ATUALIZADO"
            if not dry:
                if existing:  # já cadastrado: atualiza os dados, mas mantém a senha dele
                    await db.users.update_one({"id": uid}, {"$set": {k: v for k, v in profile.items() if v}})
                else:
                    await db.users.insert_one({"id": uid, "email": email, "role": "cliente", "password_hash": pwd_hash,
                                               "must_change_password": True, "source": "importacao", **profile,
                                               "created_at": now_iso()})
            n_new += 1

        if not plan_id:
            if not dry:  # planilha diz que está sem plano: encerra plano antigo, se houver
                await db.subscriptions.update_many({"user_id": uid, "status": {"$ne": "cancelado"}},
                                                   {"$set": {"status": "cancelado"}})
            report.append({"cliente": profile["name"], "email": email, "resultado": action + " (sem plano)",
                           "motivo": f"cruzado por {how}", "status": None})
            continue
        sub = {"plan_id": plan_id, "price": money(r.get("Valor")), "due_date": due.isoformat(),
               "billing_type": norm_billing(r.get("Tipo de cobrança")),
               "status": status, "legacy_plan": r.get("Plano (original)") or r.get("Plano"),
               "legacy_due_date": sheet_due.isoformat() if sheet_due else None,
               "legacy_status": (r.get("Status") or "").strip(), "updated_at": now_iso()}
        if not dry:
            await db.subscriptions.update_many({"user_id": uid, "status": {"$ne": "cancelado"}},
                                               {"$set": {"status": "cancelado"}})
            await db.subscriptions.insert_one({"id": str(uuid.uuid4()), "user_id": uid,
                                               "created_at": now_iso(), "source": "importacao", **sub})
        report.append({"cliente": profile["name"], "email": email, "resultado": action,
                       "motivo": f"cruzado por {how}", "plano_antigo": r.get("Plano (original)") or r.get("Plano"), "plano_novo": plan_id,
                       "valor": sub["price"], "vencimento": due.strftime("%d/%m/%Y"),
                       "vencimento_planilha": sheet_due.strftime("%d/%m/%Y") if sheet_due else "",
                       "cpf": profile["cpf"], "nascimento": birth.strftime("%d/%m/%Y") if birth else "",
                       "cliente_desde": datetime.fromisoformat(profile["registered_at"]).strftime("%d/%m/%Y"),
                       "endereco": ", ".join(x for x in (profile["address"]["street"], profile["address"]["number"],
                                                         profile["address"]["district"], profile["address"]["city"],
                                                         profile["address"]["state"]) if x),
                       "status": status, "cobranca": sub["billing_type"]})

    # Substituir: clientes que vieram de importação anterior e não estão nesta planilha saem da base
    removidos = []
    if substituir:
        olds = await db.users.find({"role": "cliente", "source": {"$in": list(IMPORT_SOURCES)}},
                                   {"_id": 0, "id": 1, "email": 1, "name": 1}).to_list(50000)
        removidos = [u for u in olds if (u.get("email") or "").lower() not in seen]
        if not dry and removidos:
            ids = [u["id"] for u in removidos]
            await db.subscriptions.delete_many({"user_id": {"$in": ids}})
            await db.users.delete_many({"id": {"$in": ids}})

    summary.update({"contratos": len(seen), "removidos": len(removidos), "cadastrados": n_new, "equipe_vinculada": n_existing,
                    "nao_cadastrados": n_skip,
                    "regulares": sum(1 for x in report if x.get("status") == "regular"),
                    "atrasados": sum(1 for x in report if x.get("status") == "atrasado"),
                    "relatorio": report})
    return summary
