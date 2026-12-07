"""
Vitrinezap: o mesmo sistema do GestorBarber para outros ramos (salão, nail designer, cílios,
psicologia, clínica e estética).

Liga com duas variáveis no Render:
    PLATAFORMA=vitrinezap
    NICHO=salao | nail | cilios | psicologia | clinica | estetica

Sem PLATAFORMA (ou com PLATAFORMA=gestorbarber) nada muda: o sistema continua sendo o GestorBarber.
"""
import os
import re

PLATAFORMA = (os.environ.get("PLATAFORMA") or "vitrinezap").strip().lower()
VZ = PLATAFORMA == "vitrinezap"

# Cores e fontes da marca Vitrinezap (as mesmas do site vitrinezap)
VZ_TEMA = {"accent": "#F6C343", "accent2": "#5AD1FF", "font_display": "sora", "font_body": "geist"}

_P = "Agendamento online"
NICHOS = {
    "salao": {
        "label": "Salão de beleza", "local": "salão", "locais": "salões", "genero": "m", "profissional": "profissional",
        "slogan": "Cabelo, unhas e beleza no seu horário.",
        "servicos": [
            ("Escova", "Escova modelada.", 45, 45.0),
            ("Corte feminino", "Corte com finalização.", 60, 70.0),
            ("Coloração", "Coloração completa dos fios.", 120, 120.0),
            ("Hidratação", "Hidratação profunda dos fios.", 45, 60.0),
            ("Progressiva", "Alisamento progressivo.", 180, 180.0),
            ("Mão e pé", "Manicure e pedicure.", 60, 50.0),
        ],
        "planos": [("Essencial", 89.90, ["2 escovas por mês", "5% off nos produtos", _P]),
                   ("Beleza", 149.90, ["4 escovas por mês", "1 hidratação por mês", "10% off nos produtos", _P]),
                   ("VIP", 249.90, ["Escovas ilimitadas", "1 hidratação por mês", "Mão e pé", "Prioridade na agenda"])],
        "plano_cobre": {"essencial": ["Escova"], "premium": ["Escova", "Hidratação"], "vip": ["Escova", "Hidratação", "Mão e pé"]},
        "estoque": [("Shampoo profissional 1L", "revenda", 10, 3, 35.0, 79.0), ("Máscara de hidratação 500g", "revenda", 8, 3, 40.0, 89.0),
                    ("Coloração (tubo)", "uso", 24, 8, 18.0, 0.0), ("Esmalte", "uso", 40, 10, 4.0, 0.0), ("Toalha", "uso", 20, 10, 12.0, 0.0)],
    },
    "nail": {
        "label": "Nail designer", "local": "estúdio", "locais": "estúdios", "genero": "m", "profissional": "nail designer",
        "slogan": "Unhas impecáveis, com hora marcada.",
        "servicos": [
            ("Alongamento em gel", "Alongamento com gel na fibra ou molde.", 150, 120.0),
            ("Manutenção", "Manutenção do alongamento.", 90, 80.0),
            ("Esmaltação em gel", "Esmaltação que dura semanas.", 60, 50.0),
            ("Banho de gel", "Proteção em gel na unha natural.", 75, 70.0),
            ("Mão simples", "Manicure tradicional.", 40, 30.0),
            ("Remoção", "Remoção de gel ou alongamento.", 30, 30.0),
        ],
        "planos": [("Essencial", 89.90, ["1 manutenção por mês", "5% off nos produtos", _P]),
                   ("Unhas em dia", 149.90, ["2 manutenções por mês", "10% off nos produtos", _P]),
                   ("VIP", 249.90, ["Manutenções ilimitadas", "1 esmaltação em gel por mês", "Prioridade na agenda"])],
        "plano_cobre": {"essencial": ["Manutenção"], "premium": ["Manutenção"], "vip": ["Manutenção", "Esmaltação em gel"]},
        "estoque": [("Gel construtor", "uso", 10, 3, 45.0, 0.0), ("Esmalte em gel", "uso", 30, 8, 18.0, 0.0),
                    ("Lixas", "uso", 100, 30, 0.8, 0.0), ("Óleo de cutícula", "revenda", 12, 4, 9.0, 25.0)],
    },
    "cilios": {
        "label": "Cílios e sobrancelhas", "local": "estúdio", "locais": "estúdios", "genero": "m", "profissional": "lash designer",
        "slogan": "Cílios e sobrancelhas com hora marcada.",
        "servicos": [
            ("Fio a fio", "Extensão de cílios fio a fio.", 120, 150.0),
            ("Volume brasileiro", "Extensão volume brasileiro.", 120, 180.0),
            ("Manutenção de cílios", "Manutenção da extensão.", 75, 90.0),
            ("Design de sobrancelha", "Design com pinça.", 30, 50.0),
            ("Design com henna", "Design de sobrancelha com henna.", 45, 65.0),
            ("Lash lifting", "Curvatura dos cílios naturais.", 60, 120.0),
        ],
        "planos": [("Essencial", 89.90, ["1 manutenção por mês", "5% off nos produtos", _P]),
                   ("Olhar em dia", 149.90, ["2 manutenções por mês", "1 design de sobrancelha", _P]),
                   ("VIP", 249.90, ["Manutenções ilimitadas", "Design de sobrancelha ilimitado", "Prioridade na agenda"])],
        "plano_cobre": {"essencial": ["Manutenção de cílios"], "premium": ["Manutenção de cílios", "Design de sobrancelha"],
                        "vip": ["Manutenção de cílios", "Design de sobrancelha"]},
        "estoque": [("Fios de cílios (caixa)", "uso", 20, 5, 30.0, 0.0), ("Cola para cílios", "uso", 6, 2, 60.0, 0.0),
                    ("Henna", "uso", 8, 3, 25.0, 0.0), ("Rímel para extensão", "revenda", 10, 3, 20.0, 49.0)],
    },
    "psicologia": {
        "label": "Psicologia", "local": "consultório", "locais": "consultórios", "genero": "m", "profissional": "psicólogo(a)",
        "slogan": "Atendimento presencial e online, com hora marcada.",
        # Valores só para a cobrança da sessão; o site não usa preço como propaganda (Nota Técnica CFP nº 1/2022)
        "servicos": [
            ("Primeira conversa", "Conversa inicial para entender a demanda.", 50, 150.0),
            ("Sessão individual", "Psicoterapia individual.", 50, 150.0),
            ("Sessão online", "Psicoterapia por videochamada.", 50, 150.0),
            ("Terapia de casal", "Sessão com o casal.", 60, 200.0),
        ],
        "planos": [], "plano_cobre": {},
        "estoque": [],
    },
    "clinica": {
        "label": "Clínica", "local": "clínica", "locais": "clínicas", "genero": "f", "profissional": "profissional",
        "slogan": "Consultas e exames com hora marcada.",
        "servicos": [
            ("Consulta clínica", "Consulta com clínico geral.", 30, 200.0),
            ("Retorno", "Retorno de consulta.", 20, 100.0),
            ("Teleconsulta", "Consulta por videochamada.", 30, 150.0),
            ("Eletrocardiograma", "Exame com laudo.", 20, 90.0),
            ("Fisioterapia", "Sessão de fisioterapia.", 50, 110.0),
            ("Nutrição", "Consulta com nutricionista.", 50, 180.0),
        ],
        "planos": [], "plano_cobre": {},
        "estoque": [("Luvas (caixa)", "uso", 10, 3, 30.0, 0.0), ("Papel lençol (rolo)", "uso", 12, 4, 15.0, 0.0),
                    ("Álcool 70% 1L", "uso", 10, 3, 9.0, 0.0)],
    },
    "estetica": {
        "label": "Estética", "local": "clínica", "locais": "clínicas", "genero": "f", "profissional": "esteticista",
        "slogan": "Estética facial e corporal com hora marcada.",
        "servicos": [
            ("Limpeza de pele", "Limpeza facial completa.", 60, 120.0),
            ("Drenagem linfática", "Sessão de drenagem.", 60, 100.0),
            ("Massagem modeladora", "Sessão de massagem modeladora.", 60, 110.0),
            ("Peeling", "Peeling facial.", 45, 150.0),
            ("Depilação", "Depilação com cera.", 45, 60.0),
        ],
        "planos": [("Essencial", 149.90, ["2 drenagens por mês", _P]),
                   ("Corpo em dia", 249.90, ["4 drenagens por mês", "1 limpeza de pele por mês", _P])],
        "plano_cobre": {"essencial": ["Drenagem linfática"], "premium": ["Drenagem linfática", "Limpeza de pele"]},
        "estoque": [("Gel de drenagem 1kg", "uso", 6, 2, 45.0, 0.0), ("Cera depilatória", "uso", 8, 3, 35.0, 0.0),
                    ("Protetor solar facial", "revenda", 10, 3, 40.0, 89.0)],
    },
}

NICHO = (os.environ.get("NICHO") or "salao").strip().lower()
if NICHO not in NICHOS: NICHO = "salao"


def nicho_conf() -> dict:
    return NICHOS[NICHO]


def servicos_padrao():
    return list(nicho_conf()["servicos"])


def planos_padrao():
    """Planos de assinatura do cliente final no formato do DEFAULT_PLANS do server."""
    ids = ["essencial", "premium", "vip"]
    out = []
    for i, (nome, preco, beneficios) in enumerate(nicho_conf()["planos"]):
        out.append({"id": ids[i], "name": nome, "price": preco, "order": i + 1, "benefits": list(beneficios)})
    return out


def plano_cobre_padrao():
    return {k: list(v) for k, v in nicho_conf()["plano_cobre"].items()}


def estoque_padrao():
    return [{"name": n, "category": c, "quantity": q, "min_qty": m, "unit_cost": u, "sale_price": s}
            for n, c, q, m, u, s in nicho_conf()["estoque"]]


def tier_nomes() -> dict:
    return {"essential": "Agenda", "professional": "Agenda Pro", "premium": "Completo", "teste": "Teste"}


def publico() -> dict:
    """O que o site precisa saber para trocar marca, vocabulário e mensagens."""
    c = nicho_conf()
    return {"plataforma": PLATAFORMA, "nicho": NICHO, "nicho_label": c["label"], "nicho_local": c["local"],
            "nicho_genero": c["genero"], "nicho_profissional": c["profissional"]}


# ---------------- Vocabulário: textos de barbearia viram textos do ramo ----------------
# Artigos e possessivos femininos que acompanham "barbearia" mudam junto quando o local do ramo é masculino
# (a barbearia -> o salão, da sua barbearia -> do seu salão). A maiúscula do original é mantida.
_MASC = {"a": "o", "à": "ao", "da": "do", "na": "no", "pela": "pelo", "uma": "um", "esta": "este", "essa": "esse",
         "desta": "deste", "dessa": "desse", "nesta": "neste", "nessa": "nesse", "sua": "seu", "nossa": "nosso",
         "as": "os", "às": "aos", "das": "dos", "nas": "nos", "pelas": "pelos", "suas": "seus", "nossas": "nossos"}
_ART = r"(?:(a|à|da|na|pela|uma|esta|essa|desta|dessa|nesta|nessa|as|às|das|nas|pelas)\s+)?"
_POS = r"(?:(sua|nossa|suas|nossas)\s+)?"
_RX_LOCAL = re.compile(r"\b" + _ART + _POS + r"(barbearias?)\b", re.IGNORECASE)
_RX_PROF = re.compile(r"\b(barbeir[oa]s?)(?![A-Za-zÀ-ÿ])(\(a\))?", re.IGNORECASE)
_RX_MARCA = re.compile(r"\bGestor ?Barber\b")
_FRASES = [
    (re.compile(r"cortes ilimitados, descontos em serviços de barba e química, além de atendimento prioritário"),
     "os serviços do plano, descontos e atendimento prioritário"),
    (re.compile(r"Não fique sem o seu visual em dia!"), "Não fique sem os seus benefícios!"),
]


def _caso(orig: str, novo: str) -> str:
    if orig[:1].isupper(): return novo[:1].upper() + novo[1:]
    return novo


def _troca_local(m) -> str:
    c = nicho_conf()
    art, pos, nome = m.group(1), m.group(2), m.group(3)
    plural = nome.lower().endswith("s")
    novo_nome = c["locais"] if plural else c["local"]
    masc = c["genero"] == "m"
    partes = []
    if art: partes.append(_caso(art, _MASC.get(art.lower(), art.lower())) if masc else art)
    if pos: partes.append(_caso(pos, _MASC.get(pos.lower(), pos.lower())) if masc else pos)
    partes.append(_caso(nome, novo_nome))
    return " ".join(partes)


def _troca_prof(m) -> str:
    return _caso(m.group(1), "profissionais" if m.group(1).lower().endswith("s") else "profissional")


def termos(texto):
    """Troca o vocabulário de barbearia pelo do ramo. Fora do modo Vitrinezap devolve o texto igual."""
    if not VZ or not isinstance(texto, str) or not texto: return texto
    if not re.search(r"(?i)barb|gestor ?barber", texto): return texto
    for rx, novo in _FRASES:
        texto = rx.sub(novo, texto)
    texto = _RX_MARCA.sub("Vitrinezap", texto)
    texto = _RX_LOCAL.sub(_troca_local, texto)
    return _RX_PROF.sub(_troca_prof, texto)
