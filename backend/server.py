from dotenv import load_dotenv
from pathlib import Path

ROOT_DIR = Path(__file__).parent
load_dotenv(ROOT_DIR / '.env')

import os
import re
import secrets
import ipaddress
import logging
import uuid
from datetime import datetime, timezone, timedelta, time, date as date_cls
from typing import Dict, List, Optional, Union
from html import escape
from html.parser import HTMLParser
from urllib.parse import urlparse, quote

import bcrypt
import httpx
import jwt
import stripe
from fastapi import FastAPI, APIRouter, HTTPException, Depends, Request, Response, BackgroundTasks
import time as _time
from fastapi.middleware.cors import CORSMiddleware
from motor.motor_asyncio import AsyncIOMotorClient
from pydantic import BaseModel, Field, EmailStr

# ---------------- Setup ----------------
mongo_url = os.environ['MONGO_URL']
# Senha do banco pode vir separada (MONGO_PASSWORD): o endereço fica "mongodb+srv://usuario:@host/..."
if os.environ.get("MONGO_PASSWORD") and ":@" in mongo_url:
    from urllib.parse import quote_plus as _qp
    mongo_url = mongo_url.replace(":@", ":" + _qp(os.environ["MONGO_PASSWORD"].strip()) + "@", 1)
client = AsyncIOMotorClient(mongo_url)
# Barbearias em teste podem ficar num cluster separado (GB_TRIAL_MONGO_URL), para não lotar o banco principal.
trial_client = AsyncIOMotorClient(os.environ["GB_TRIAL_MONGO_URL"].strip()) if (os.environ.get("GB_TRIAL_MONGO_URL") or "").strip() else client


# ---------------- Multi-barbearia: cada barbearia tem o próprio banco e as próprias configurações ----------------
# O endereço decide a barbearia: nome.gestorbarber.app.br usa o banco dela; os outros endereços (sistema., dev.,
# onrender) são a plataforma GestorBarber (demonstração, teste grátis e painel Master), como antes.
# "db" e "T" apontam sempre para a barbearia da requisição atual (contextvars), então o resto do código não muda.
import contextvars as _cv
# Vitrinezap: mesmo sistema para outros ramos (PLATAFORMA=vitrinezap, NICHO=salao|nail|cilios|psicologia|clinica|estetica)
from nichos import VZ, VZ_TEMA, termos, servicos_padrao, planos_padrao, plano_cobre_padrao, estoque_padrao, tier_nomes, publico as nicho_publico, nicho_conf


class ShopState:
    """Estado de uma barbearia: banco, chave de login e as configurações que antes eram globais."""
    def __init__(self, slug: str, db_name: str, platform: bool = False, cli=None):
        self.SLUG = slug
        self.PLATFORM = platform
        self.DB_NAME = db_name
        self.db = (cli or client)[db_name]
        self.TRIAL: Optional[dict] = None   # barbearia em teste: o teste do dono (plano, prazo, recursos liberados)
        self.JWT_KEY = os.environ["JWT_SECRET"] if platform else f"{os.environ['JWT_SECRET']}::{slug}"
        self.REGISTRY: dict = {}
        self.loaded = False


_PLATFORM = ShopState("", os.environ['DB_NAME'], platform=True)
_SHOP: "_cv.ContextVar[Optional[ShopState]]" = _cv.ContextVar("gb_shop", default=None)
# Área de teste (demo.gestorbarber.app.br): mesmo banco da plataforma, só os links apontam para ela
_SITE: "_cv.ContextVar[str]" = _cv.ContextVar("gb_site", default="")
# Pedido /api/gb/* feito de dentro da barbearia em teste: roda na plataforma como a conta do dono (id na plataforma)
_BRIDGE: "_cv.ContextVar[str]" = _cv.ContextVar("gb_bridge", default="")
# Endereço do pedido na plataforma: "admin" (painel Master), "site" (vitrine/teste) ou "" (outros: onrender, testes)
_HOSTKIND: "_cv.ContextVar[str]" = _cv.ContextVar("gb_hostkind", default="")


def _cur() -> ShopState:
    return _SHOP.get() or _PLATFORM


class _ShopAttrs:
    """T.NOME = configuração da barbearia atual (ex.: T.UNITS, T.PIX_KEY, T.SITE_URL)."""
    def __getattr__(self, name):
        if name == "SITE_URL" and _SHOP.get() is None and _SITE.get():
            return _SITE.get()
        return getattr(_cur(), name)

    def __setattr__(self, name, value):
        setattr(_cur(), name, value)


class _ShopDb:
    """db.colecao = coleção no banco da barbearia atual."""
    def __getattr__(self, name):
        return getattr(_cur().db, name)

    def __getitem__(self, name):
        return _cur().db[name]


T = _ShopAttrs()
db = _ShopDb()
platform_db = _PLATFORM.db

JWT_ALGORITHM = "HS256"
JWT_SECRET = os.environ["JWT_SECRET"]
EMAIL_BASE_URL = "https://integrations.emergentagent.com"
EMAIL_KEY = os.environ.get("EMERGENT_EMAIL_KEY", "")
T.EMAIL_FROM_NAME = os.environ.get("SHOP_NAME") or os.environ.get("EMAIL_FROM_NAME") or "Minha Barbearia"
# Envio por SMTP (ex.: Gmail com senha de app) — usado fora do Emergent (VPS)
T.SMTP_HOST = os.environ.get("SMTP_HOST", "")
T.SMTP_PORT = int(os.environ.get("SMTP_PORT", "587"))
T.SMTP_USER = os.environ.get("SMTP_USER", "")
T.SMTP_PASSWORD = os.environ.get("SMTP_PASSWORD", "")
T.SMTP_FROM = os.environ.get("SMTP_FROM", "") or T.SMTP_USER
# Endereço "não responda": respostas dos clientes vão para o contato da barbearia (opcional)
T.EMAIL_REPLY_TO = os.environ.get("EMAIL_REPLY_TO", "")
RESEND_API_KEY = os.environ.get("RESEND_API_KEY", "")
RESEND_FROM = os.environ.get("RESEND_FROM", "")  # ex.: Navalha Negra <nao-responda@navalhanegra.com.br>
T.EMAIL_ENABLED = bool(T.SMTP_HOST or RESEND_API_KEY or EMAIL_KEY)


def email_provider() -> str:
    return "smtp" if T.SMTP_HOST else "resend" if RESEND_API_KEY else "emergent" if EMAIL_KEY else "nenhum"

stripe.api_key = os.environ.get("STRIPE_SECRET_KEY") or "sk_test_emergent"
STRIPE_WEBHOOK_SECRET = os.environ.get("STRIPE_WEBHOOK_SECRET", "")

app = FastAPI(title="GestorBarber API")
api = APIRouter(prefix="/api")

logging.basicConfig(level=logging.INFO)
logger = logging.getLogger(__name__)


# ---------------- Helpers ----------------
def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


async def audit(user: Optional[dict], action: str, detail: dict):
    """Histórico de alterações importantes (quem, quando, o quê). Guarda cópia do que foi apagado."""
    try:
        await db.audit_log.insert_one({"id": str(uuid.uuid4()), "at": now_iso(), "action": action,
                                       "by": (user or {}).get("email"), "by_name": (user or {}).get("name"), **detail})
    except Exception as e:
        logger.warning(f"audit: {e}")


def hash_password(password: str) -> str:
    return bcrypt.hashpw(password.encode("utf-8"), bcrypt.gensalt()).decode("utf-8")


def verify_password(plain: str, hashed: str) -> bool:
    try:
        return bcrypt.checkpw(plain.encode("utf-8"), hashed.encode("utf-8"))
    except Exception:
        return False


def create_access_token(user_id: str, email: str) -> str:
    payload = {"sub": user_id, "email": email,
               "exp": datetime.now(timezone.utc) + timedelta(hours=12), "type": "access"}
    return jwt.encode(payload, T.JWT_KEY, algorithm=JWT_ALGORITHM)


def create_refresh_token(user_id: str) -> str:
    payload = {"sub": user_id,
               "exp": datetime.now(timezone.utc) + timedelta(days=7), "type": "refresh"}
    return jwt.encode(payload, T.JWT_KEY, algorithm=JWT_ALGORITHM)


def set_auth_cookies(response: Response, access: str, refresh: str):
    response.set_cookie("access_token", access, httponly=True, secure=True, samesite="lax", max_age=43200, path="/")
    response.set_cookie("refresh_token", refresh, httponly=True, secure=True, samesite="lax", max_age=604800, path="/")


# ---------------- Models ----------------
class RegisterIn(BaseModel):
    name: str
    email: EmailStr
    password: str
    phone: Optional[str] = None
    cpf: Optional[str] = None
    birth_date: Optional[str] = None
    address: Optional[dict] = None
    sem_cpf: bool = False


class LoginIn(BaseModel):
    email: EmailStr
    password: str


class Service(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    description: str
    duration_min: int
    price: float
    image: Optional[str] = None
    lookup_key: Optional[str] = None  # Stripe price lookup key for prepay
    category: str = "principal"  # principal | extra


class ServiceIn(BaseModel):
    name: str
    description: str
    duration_min: int
    price: float
    image: Optional[str] = None
    lookup_key: Optional[str] = None
    category: Optional[str] = "principal"


class Unit(BaseModel):
    id: str
    name: str
    address: str
    phone: Optional[str] = None


class Barber(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    specialty: Optional[str] = ""
    bio: Optional[str] = ""
    photo: Optional[str] = None
    unit_id: str
    schedule: dict = Field(default_factory=lambda: {str(i): "08:00-20:00" for i in range(0, 6)} | {"6": ""})
    intervalo: Optional[str] = ""   # almoço/pausa diária, ex.: "12:00-13:00" (vazio = sem intervalo)
    slug: Optional[str] = None      # nome no link de agendamento: <site>/b/<slug>
    commission_pct: float = 40.0
    user_id: Optional[str] = None


class BarberIn(BaseModel):
    name: str
    specialty: Optional[str] = ""
    bio: Optional[str] = ""
    photo: Optional[str] = None
    unit_id: str
    schedule: Optional[dict] = None
    intervalo: Optional[str] = None
    slug: Optional[str] = None
    commission_pct: Optional[float] = None
    user_id: Optional[str] = None


class AppointmentIn(BaseModel):
    service_id: str
    barber_id: Optional[str] = None     # vazio/"any" = qualquer barbeiro (escolhido ao confirmar a presença)
    unit_id: str
    date: str
    time: str
    notes: Optional[str] = None
    extra_ids: List[str] = []          # serviços extras adicionados
    payment_choice: str = "after"      # pix_now (pagou no PIX ao agendar) | after (paga depois do atendimento)


class Appointment(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    user_id: str
    user_name: str
    user_email: str
    user_phone: Optional[str] = None
    service_id: str
    service_name: str
    service_price: float
    service_duration: int
    barber_id: Optional[str] = None
    barber_name: Optional[str] = None
    unit_id: str
    unit_name: str
    date: str
    time: str
    status: str = "confirmed"
    paid: bool = False
    payment_method: Optional[str] = None  # pix | dinheiro | cartao | stripe | None
    notes: Optional[str] = None
    created_at: str = Field(default_factory=now_iso)


class StatusIn(BaseModel):
    status: str
    payment_method: Optional[str] = None


class QueueJoinIn(BaseModel):
    unit_id: str
    service_id: str
    barber_id: Optional[str] = None
    extra_ids: List[str] = []   # serviços adicionais (botão "Adicionar serviço" / "+")


class QueueCallIn(BaseModel):
    barber_id: Optional[str] = None


class ChargePayIn(BaseModel):
    method: Optional[str] = None  # pix | dinheiro | cartao | later


class QueueEntry(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    unit_id: str
    unit_name: str
    user_id: str
    user_name: str
    user_phone: Optional[str] = None
    service_id: str
    service_name: str
    service_duration: int
    barber_id: Optional[str] = None
    barber_name: Optional[str] = None
    items: List[dict] = []   # todos os serviços pedidos (preço/sem custo por cliente)
    status: str = "waiting"  # waiting | in_service | done | left
    joined_at: str = Field(default_factory=now_iso)
    called_at: Optional[str] = None
    done_at: Optional[str] = None


class CheckoutIn(BaseModel):
    lookup_key: str
    origin_url: str
    quantity: int = 1
    appointment_id: Optional[str] = None  # if paying for a specific appointment


class FinanceIn(BaseModel):
    kind: str  # income | expense
    category: str
    description: str
    amount: float
    unit_id: Optional[str] = None
    date: Optional[str] = None
    method: Optional[str] = None  # pix | dinheiro | cartao | stripe | outros
    barber_id: Optional[str] = None  # "Vale / Adiantamento": barbeiro que recebeu (desconta da comissão)
    time: Optional[str] = None       # hora do adiantamento (HH:MM); vazio = hora do lançamento


class FinanceEntry(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    kind: str
    category: str
    description: str
    amount: float
    unit_id: Optional[str] = None
    unit_name: Optional[str] = None
    method: Optional[str] = None
    date: str
    created_at: str = Field(default_factory=now_iso)
    source: str = "manual"
    barber_id: Optional[str] = None
    barber_name: Optional[str] = None
    time: Optional[str] = None
    created_by: Optional[str] = None


class RoleUpdateIn(BaseModel):
    role: str  # cliente | barbeiro | recepcionista | master
    unit_id: Optional[str] = None  # obrigatório para recepcionista
    barber_id: Optional[str] = None  # barbeiro: perfil vinculado a este login


class CashClosingIn(BaseModel):
    date: str  # YYYY-MM-DD
    unit_id: str
    counted_pix: float = 0.0
    counted_cash: float = 0.0
    counted_card: float = 0.0
    notes: Optional[str] = None


class InventoryIn(BaseModel):
    name: str
    category: str  # uso | revenda | geral
    description: Optional[str] = None
    quantity: int = 0            # quantidade inicial na unidade (unit_id)
    unit_id: Optional[str] = None
    min_qty: int = 5
    unit_cost: float = 0.0
    sale_price: float = 0.0
    commission_pct: float = 10.0  # % de quem vende este produto
    photo: Optional[str] = None   # link da foto
    barcode: Optional[str] = None  # código de barras (EAN/GTIN), lido pela pistola


class InventoryEditIn(BaseModel):
    name: Optional[str] = None
    category: Optional[str] = None
    description: Optional[str] = None
    min_qty: Optional[int] = None
    unit_cost: Optional[float] = None
    sale_price: Optional[float] = None
    commission_pct: Optional[float] = None
    photo: Optional[str] = None
    barcode: Optional[str] = None


class InventoryItem(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str
    category: str
    description: Optional[str] = None
    quantity: int
    min_qty: int = 5
    unit_cost: float = 0.0
    sale_price: float = 0.0
    commission_pct: float = 10.0
    updated_at: str = Field(default_factory=now_iso)


class InventoryAdjustIn(BaseModel):
    delta: int  # positivo = entrada, negativo = baixa
    reason: Optional[str] = "ajuste"
    unit_id: Optional[str] = None


# Tabela de serviços (out/2026). Duração é estimada: ajuste no painel em "Serviços".
MAIN_SERVICES = [
    ("Corte de Cabelo", "Corte masculino com acabamento.", 30, 30.0),
    ("Barba", "Barba feita com toalha quente e acabamento na navalha.", 30, 20.0),
    ("Corte de Cabelo + Barba", "Corte e barba na mesma sessão.", 60, 40.0),
]
NEW_SERVICES = [
    ("Limpeza de Pele", "Limpeza facial completa.", 30, 10.0),
    ("Pigmentação de Cabelo", "Pigmentação para realçar o corte.", 30, 10.0),
    ("Pintura", "Coloração do cabelo.", 40, 20.0),
    ("Alisamento", "Alisamento dos fios.", 60, 20.0),
    ("Selagem", "Selagem para redução de volume e brilho.", 90, 40.0),
    ("Sobrancelha", "Design de sobrancelha.", 15, 5.0),
    ("Luzes", "Mechas e luzes.", 120, 50.0),
    ("Platinado", "Descoloração completa (platinado).", 150, 60.0),
    ("Pigmentação de Barba", "Preenchimento e realce da barba.", 20, 10.0),
    ("Higienização Premium", "Higienização profunda.", 20, 10.0),
    ("Hidratação Profunda", "Hidratação intensa dos fios.", 30, 15.0),
]
if VZ:   # serviços iniciais do ramo (só valem para instalação nova, com a tabela de serviços vazia)
    MAIN_SERVICES, NEW_SERVICES = servicos_padrao(), []


# ---------------- Unidades (vêm do cadastro da barbearia, em "Marca e regras") ----------------
T.UNITS: List[Unit] = [Unit(id="principal", name="Unidade principal", address="", phone="")]
T.UNIT_INDEX = {u.id: u for u in T.UNITS}

CLIENT_EMAIL_DOMAIN = os.environ.get("CLIENT_EMAIL_DOMAIN", "clientes.gestorbarber.com.br")

# =====================================================================
# ---------------- GestorBarber: cadastro da barbearia -----------------
# Marca, unidades, contatos e regras ficam no banco (settings id="tenant") e o dono ajusta em
# Painel > Marca e regras. O plano GestorBarber contratado (GB_PLANO) vem da instalação: o dono não muda.
# =====================================================================
GB_TIERS = ("essential", "professional", "premium", "teste")   # "teste": R$ 1 temporário para validar o pagamento
GB_TIERS_PUBLIC = ("essential", "professional", "premium")   # oferecidos ao cliente ("teste" só existe para contas antigas)
GB_TIER_NAMES = {"essential": "Essential", "professional": "Professional", "premium": "Premium", "teste": "Teste"}
if VZ: GB_TIER_NAMES = tier_nomes()
_GB_BASE = ["agenda", "fila", "tv", "comandas", "caixa", "clientes", "importar_clientes", "servicos", "equipe", "pesquisa"]
_GB_PRO = _GB_BASE + ["planos_assinatura", "comissoes", "repasse", "estoque", "descontos"]
GB_FEATURES = {"essential": _GB_BASE, "professional": _GB_PRO,
               "premium": _GB_PRO + ["multiunidade", "pagamento_online", "auditoria", "backup"]}
GB_FEATURES["teste"] = list(GB_FEATURES["premium"])
GB_LIMITS = {"essential": {"barbeiros": 3, "unidades": 1}, "professional": {"barbeiros": 6, "unidades": 1},
             "premium": {"barbeiros": 0, "unidades": 0}, "teste": {"barbeiros": 0, "unidades": 0}}   # 0 = sem limite
T.GB_TIER = (os.environ.get("GB_PLANO") or "premium").strip().lower()
if T.GB_TIER not in GB_TIERS: T.GB_TIER = "premium"
T.DEFAULT_BARBER_PCT = 40.0

TENANT_RULES_DEFAULT = {"tolerancia_min": 15, "plano_dias_semana": 2, "desconto_plano_produtos": 5.0,
                        "comissao_produtos": 10.0, "comissao_padrao": 40.0, "lembrete_dias": 3}
TENANT_RULES_RANGE = {"tolerancia_min": (0, 180), "plano_dias_semana": (1, 7), "desconto_plano_produtos": (0, 90),
                      "comissao_produtos": (0, 100), "comissao_padrao": (0, 100), "lembrete_dias": (0, 30)}
TENANT_DEFAULT = {
    "name": T.EMAIL_FROM_NAME, "slogan": "Corte, barba e estilo no seu tempo.", "about": "",
    "logo": "", "hero_image": "", "about_image": "", "accent": "#FF5A1F", "accent2": "#CFD2D7",
    "font_display": "playfair", "font_body": "outfit",
    "whatsapp": "", "instagram": "", "city": "", "hours": "Seg a Sáb · 08h às 20h",
    "units": [{"id": "principal", "name": "Unidade principal", "address": "", "phone": ""}],
    "rules": dict(TENANT_RULES_DEFAULT),
    "pix": {"key": "", "merchant": "", "city": ""},
}
if VZ:   # marca Vitrinezap: mesmas cores e fontes do site, slogan do ramo
    TENANT_DEFAULT.update({**VZ_TEMA, "slogan": nicho_conf()["slogan"], "hours": "Seg a Sáb · 09h às 19h"})
T.TENANT: dict = {}


def gb_features() -> set:
    tr = _cur().TRIAL
    if tr is not None: return _trial_features(tr)
    return set(GB_FEATURES[T.GB_TIER])


def gb_limit(kind: str) -> int:
    return int(GB_LIMITS[T.GB_TIER].get(kind) or 0)


def _slug(s: str) -> str:
    import unicodedata
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    return re.sub(r"[^a-z0-9]+", "-", s).strip("-")[:40] or "item"


def apply_tenant(t: dict) -> None:
    """Aplica o cadastro: nome nos e-mails, unidades, regras de agenda/plano/comissão e PIX."""
    pass  # (config por barbearia: T.*)
    pass  # (config por barbearia: T.*)
    T.TENANT.clear(); T.TENANT.update(t)
    T.EMAIL_FROM_NAME = t.get("name") or "Minha Barbearia"
    units = [Unit(id=u["id"], name=u["name"], address=u.get("address") or "", phone=u.get("phone") or "")
             for u in (t.get("units") or []) if u.get("id") and u.get("name")] or [Unit(id="principal", name="Unidade principal", address="")]
    T.UNITS[:] = units
    T.UNIT_INDEX.clear(); T.UNIT_INDEX.update({u.id: u for u in units})
    r = {**TENANT_RULES_DEFAULT, **(t.get("rules") or {})}
    T.TOLERANCIA_CHEGADA_MIN = int(r["tolerancia_min"])
    T.PLAN_DIAS_POR_SEMANA = int(r["plano_dias_semana"])
    T.PLAN_PRODUCT_DISCOUNT = float(r["desconto_plano_produtos"]) / 100.0
    T.PRODUCT_COMMISSION_PCT = float(r["comissao_produtos"])
    T.DEFAULT_BARBER_PCT = float(r["comissao_padrao"])
    T.REMINDER_DAYS_BEFORE = int(r["lembrete_dias"])
    pix = t.get("pix") or {}
    T.PIX_KEY = (pix.get("key") or os.environ.get("PIX_KEY") or "").strip()
    T.PIX_MERCHANT = (pix.get("merchant") or os.environ.get("PIX_MERCHANT_NAME") or T.EMAIL_FROM_NAME).strip()
    T.PIX_CITY = (pix.get("city") or os.environ.get("PIX_CITY") or t.get("city") or "").strip()


async def load_tenant() -> dict:
    try:
        await _settings_unique()
    except Exception as e:
        logger.warning(f"settings_unique: {e}")
    doc = await db.settings.find_one({"id": "tenant"}, {"_id": 0}) or {}
    import copy as _copy
    t = {**_copy.deepcopy(TENANT_DEFAULT), **{k: v for k, v in doc.items() if k in TENANT_DEFAULT}}
    t["rules"] = {**TENANT_RULES_DEFAULT, **(doc.get("rules") or {})}
    if not doc:   # 1ª instalação: grava o padrão (o dono ajusta depois no painel)
        await db.settings.update_one({"id": "tenant"}, {"$setOnInsert": {"id": "tenant", **t, "created_at": now_iso()}}, upsert=True)
    apply_tenant(t)
    return t


T.ADMIN_EMAIL = (os.environ.get("ADMIN_EMAIL") or "dono@gestorbarber.com.br").strip().lower()
# Dono da barbearia (criado na instalação) e, opcionalmente, o suporte GestorBarber: não podem ser rebaixados
T.MASTER_EMAILS = tuple(dict.fromkeys([T.ADMIN_EMAIL] + [e.strip().lower() for e in os.environ.get("SUPPORT_EMAILS", "").split(",") if e.strip()]))


# ---------------- Auth deps ----------------
_PWD_CHANGE_ALLOWED = {"/api/auth/me", "/api/auth/change-password", "/api/auth/logout"}

async def get_current_user(request: Request) -> dict:
    if _BRIDGE.get() and _cur().PLATFORM:   # dono da barbearia em teste mexendo no plano/pagamento dele
        user = await db.users.find_one({"id": _BRIDGE.get()}, {"_id": 0, "password_hash": 0})
        if not user: raise HTTPException(status_code=401, detail="Usuário não encontrado")
        return user
    token = request.cookies.get("access_token")
    if not token:
        auth = request.headers.get("Authorization", "")
        if auth.startswith("Bearer "):
            token = auth[7:]
    if not token:
        raise HTTPException(status_code=401, detail="Não autenticado")
    try:
        payload = jwt.decode(token, T.JWT_KEY, algorithms=[JWT_ALGORITHM])
        if payload.get("type") != "access":
            raise HTTPException(status_code=401, detail="Token inválido")
        user = await db.users.find_one({"id": payload["sub"]}, {"_id": 0, "password_hash": 0})
        if not user:
            raise HTTPException(status_code=401, detail="Usuário não encontrado")
        # Primeiro acesso (clientes importados): só libera trocar a senha.
        if user.get("must_change_password") and request.url.path not in _PWD_CHANGE_ALLOWED:
            raise HTTPException(status_code=403, detail="Troque sua senha para continuar")
        if user.get("role") == "barbeiro":   # unidade do barbeiro = a do perfil de barbeiro dele
            user["unit_id"] = await _user_unit(user)
        return user
    except jwt.ExpiredSignatureError:
        raise HTTPException(status_code=401, detail="Sessão expirada")
    except jwt.InvalidTokenError:
        raise HTTPException(status_code=401, detail="Token inválido")


async def require_admin(user: dict = Depends(get_current_user)) -> dict:
    # Legacy name kept for internal reuse. Treated as "master".
    if user.get("role") not in ("master", "admin"):
        raise HTTPException(status_code=403, detail="Acesso restrito")
    return user


async def require_master(user: dict = Depends(get_current_user)) -> dict:
    if user.get("role") not in ("master", "admin"):
        raise HTTPException(status_code=403, detail="Acesso restrito ao master")
    return user


async def require_staff(user: dict = Depends(get_current_user)) -> dict:
    if user.get("role") not in ("master", "admin", "barbeiro", "recepcionista"):
        raise HTTPException(status_code=403, detail="Acesso restrito à equipe")
    return user


async def require_front(user: dict = Depends(get_current_user)) -> dict:
    """Master ou recepcionista (fila, agendamentos, caixa e painel da unidade)."""
    if user.get("role") not in ("master", "admin", "recepcionista"):
        raise HTTPException(status_code=403, detail="Acesso restrito")
    if user.get("role") == "recepcionista" and not user.get("unit_id"):
        raise HTTPException(status_code=403, detail="Recepcionista sem unidade definida. Fale com o master.")
    return user


LOCKED_ROLES = ("recepcionista", "barbeiro")


def unit_scope(user: dict, requested: Optional[str] = None) -> Optional[str]:
    """Recepcionista e barbeiro só enxergam a própria unidade; master vê a unidade pedida (ou todas)."""
    if user.get("role") in LOCKED_ROLES:
        if requested and requested != user.get("unit_id"):
            raise HTTPException(403, "Você só tem acesso à sua unidade")
        return user.get("unit_id")
    return requested


def check_unit(user: dict, unit_id: Optional[str]):
    if user.get("role") in LOCKED_ROLES and unit_id != user.get("unit_id"):
        raise HTTPException(403, "Você só tem acesso à sua unidade")


# ---------------- Email Gate ----------------
_SHORTENERS = ("bit.ly", "tinyurl.com", "t.co", "is.gd", "cutt.ly", "goo.gl", "rebrand.ly")
_CRED_ASK = ("reply with your password", "reply with the code", "send your password", "cvv",
             "send us your password", "enter your password below", "confirm your card number",
             "your full card number", "seed phrase", "recovery phrase", "verify your card",
             "social security number", "confirm your bank details")
_HOSTISH = re.compile(r"\b(?:https?://)?((?:[a-z0-9-]+\.)+[a-z]{2,})", re.I)


def _host_ok(host: str) -> bool:
    if not host or "xn--" in host:
        return False
    try:
        ipaddress.ip_address(host); return False
    except ValueError:
        pass
    return not any(host == s or host.endswith("." + s) for s in _SHORTENERS)


def _same_site(shown: str, real: str) -> bool:
    return shown == real or real.endswith("." + shown) or shown.endswith("." + real)


class _EmailScan(HTMLParser):
    def __init__(self):
        super().__init__()
        self.tags, self.urls, self.anchors = set(), [], []
        self._href, self._text = None, []
    def handle_starttag(self, tag, attrs):
        self.tags.add(tag.lower())
        self.urls += [v for k, v in attrs if k.lower() in ("href", "src") and v]
        if tag.lower() == "a":
            self._href = dict((k.lower(), v) for k, v in attrs).get("href")
            self._text = []
    def handle_data(self, data):
        if self._href is not None: self._text.append(data)
    def handle_endtag(self, tag):
        if tag.lower() == "a" and self._href is not None:
            self.anchors.append((self._href, "".join(self._text)))
            self._href, self._text = None, []


def _assert_safe_email(subject: str, html: str) -> None:
    scan = _EmailScan(); scan.feed(html)
    if scan.tags & {"form", "input", "textarea", "select"}:
        raise ValueError("No forms (G2)")
    body = f"{subject}\n{html}".lower()
    for p in _CRED_ASK:
        if p in body: raise ValueError("Credential ask (G2)")
    for url in scan.urls:
        low = url.strip().lower()
        if low.startswith(("mailto:", "tel:", "cid:", "#")): continue
        if not low.startswith("https://"): raise ValueError("Non-https (G3)")
        host = urlparse(low).hostname or ""
        if not _host_ok(host) or urlparse(low).username is not None:
            raise ValueError("Bad host (G3)")
    for href, text in scan.anchors:
        real = urlparse(href.strip().lower()).hostname or ""
        if not real: continue
        for m in _HOSTISH.finditer(text):
            if not _same_site(m.group(1).lower(), real):
                raise ValueError("Anchor mismatch (G3)")


def _smtp_send(to: str, subject: str, html: str) -> str:
    import smtplib
    from email.message import EmailMessage
    from email.utils import formataddr, make_msgid
    msg = EmailMessage()
    msg["Subject"] = subject
    msg["From"] = formataddr((T.EMAIL_FROM_NAME, T.SMTP_FROM))
    msg["To"] = to
    if T.EMAIL_REPLY_TO: msg["Reply-To"] = T.EMAIL_REPLY_TO
    mid = make_msgid(domain=(T.SMTP_FROM.split("@")[-1] if "@" in T.SMTP_FROM else None))
    msg["Message-ID"] = mid
    msg.set_content("Abra este e-mail em um aplicativo que mostre HTML.")
    msg.add_alternative(html, subtype="html")
    if T.SMTP_PORT == 465:
        with smtplib.SMTP_SSL(T.SMTP_HOST, T.SMTP_PORT, timeout=30) as s:
            if T.SMTP_USER: s.login(T.SMTP_USER, T.SMTP_PASSWORD)
            s.send_message(msg)
    else:
        with smtplib.SMTP(T.SMTP_HOST, T.SMTP_PORT, timeout=30) as s:
            s.starttls()
            if T.SMTP_USER: s.login(T.SMTP_USER, T.SMTP_PASSWORD)
            s.send_message(msg)
    return mid


async def _send_email_raw(to: str, subject: str, html: str) -> str:
    """Envia pelo provedor configurado. Levanta exceção com o motivo se falhar."""
    prov = email_provider()
    if prov == "nenhum":
        raise RuntimeError("Nenhum provedor de e-mail configurado (SMTP_HOST, RESEND_API_KEY ou EMERGENT_EMAIL_KEY)")
    if prov == "smtp":
        import asyncio
        return await asyncio.to_thread(_smtp_send, to, subject, html)
    async with httpx.AsyncClient(timeout=30) as c:
        if prov == "resend":
            corpo = {"from": RESEND_FROM or f"{T.EMAIL_FROM_NAME} <onboarding@resend.dev>",
                     "to": [to], "subject": subject, "html": html}
            if T.EMAIL_REPLY_TO: corpo["reply_to"] = T.EMAIL_REPLY_TO
            r = await c.post("https://api.resend.com/emails", headers={"Authorization": f"Bearer {RESEND_API_KEY}"}, json=corpo)
        else:
            r = await c.post(f"{EMAIL_BASE_URL}/api/v1/email/send", headers={"X-Email-Key": EMAIL_KEY},
                             json={"to": [to], "subject": subject, "html": html, "from_name": T.EMAIL_FROM_NAME})
    if r.status_code >= 300:
        raise RuntimeError(f"{prov} HTTP {r.status_code}: {r.text[:300]}")
    try:
        return str((r.json() or {}).get("id") or "ok")
    except Exception:
        return "ok"


async def send_email(*, to: str, subject: str, html: str, kind: str = "geral") -> Optional[str]:
    """Envia e registra no histórico (painel → Planos → E-mails). Retorna o id ou None se falhou."""
    subject, html = termos(subject), termos(html)   # Vitrinezap: vocabulário do ramo (fora dele não muda nada)
    _assert_safe_email(subject, html)
    log = {"id": str(uuid.uuid4()), "to": to, "subject": subject, "kind": kind, "provider": email_provider(),
           "created_at": now_iso()}
    try:
        mid = await _send_email_raw(to, subject, html)
        log.update({"status": "enviado", "provider_id": mid})
    except Exception as e:
        mid = None
        log.update({"status": "erro", "error": str(e)[:400]})
        logger.error(f"E-mail para {to} falhou: {e}")
    try:
        await db.email_log.insert_one(log)
    except Exception:
        pass
    return mid


def booking_email_html(user_name, service_name, barber_name, unit_name, date_str, time_str, price):
    return (
        '<table role="presentation" width="100%" style="background:#0A0A0A;color:#F3F4F6;font-family:Arial,sans-serif">'
        '<tr><td style="padding:32px">'
        f'<h1 style="color:#C7CAD0;margin:0 0 16px 0;font-size:24px">Agendamento Confirmado</h1>'
        f'<p>Olá <strong>{escape(user_name)}</strong>, seu horário está confirmado.</p>'
        '<p style="font-size:13px;color:#9CA3AF">No dia, 30 minutos antes do horário, você recebe um e-mail para '
        '<strong>confirmar sua presença</strong> (também dá para confirmar em Meus agendamentos). Ao confirmar, você entra '
        'na fila com prioridade de agendamento.</p>'
        '<table role="presentation" width="100%" style="margin:24px 0;border-top:1px solid #333;border-bottom:1px solid #333">'
        f'<tr><td style="padding:8px 0;color:#9CA3AF">Unidade</td><td style="padding:8px 0;text-align:right"><strong>{escape(unit_name)}</strong></td></tr>'
        f'<tr><td style="padding:8px 0;color:#9CA3AF">Serviço</td><td style="padding:8px 0;text-align:right"><strong>{escape(service_name)}</strong></td></tr>'
        f'<tr><td style="padding:8px 0;color:#9CA3AF">Barbeiro</td><td style="padding:8px 0;text-align:right"><strong>{escape(barber_name)}</strong></td></tr>'
        f'<tr><td style="padding:8px 0;color:#9CA3AF">Data</td><td style="padding:8px 0;text-align:right"><strong>{escape(date_str)}</strong></td></tr>'
        f'<tr><td style="padding:8px 0;color:#9CA3AF">Horário</td><td style="padding:8px 0;text-align:right"><strong>{escape(time_str)}</strong></td></tr>'
        f'<tr><td style="padding:8px 0;color:#9CA3AF">Valor</td><td style="padding:8px 0;text-align:right"><strong>R$ {price:.2f}</strong></td></tr>'
        '</table>'
        f'<p style="font-size:12px;color:#666;margin-top:24px">Enviado por {escape(T.EMAIL_FROM_NAME)}.</p>'
        '</td></tr></table>'
    )


def _email_aviso_html(titulo: str, texto: str, a: dict, botao: Optional[tuple] = None, rodape: str = "") -> str:
    t = globals().get("T")
    marca = getattr(t, "EMAIL_FROM_NAME", None) if t is not None else globals().get("EMAIL_FROM_NAME")
    data_br = "/".join(reversed((a.get("date") or "").split("-")))
    linhas = (("Unidade", a.get("unit_name")), ("Serviço", a.get("service_name")), ("Barbeiro", a.get("barber_name")),
              ("Data", data_br), ("Horário", a.get("time")))
    rows = "".join(f'<tr><td style="padding:8px 0;color:#9CA3AF">{k}</td>'
                   f'<td style="padding:8px 0;text-align:right"><strong>{escape(str(v or "-"))}</strong></td></tr>' for k, v in linhas)
    return (
        '<table role="presentation" width="100%" style="background:#0A0A0A;color:#F3F4F6;font-family:Arial,sans-serif">'
        '<tr><td style="padding:32px">'
        f'<h1 style="color:#D4AF37;margin:0 0 16px 0;font-size:24px">{escape(titulo)}</h1>'
        f'<p>Olá <strong>{escape(a.get("user_name") or "")}</strong>, {escape(texto)}</p>'
        '<table role="presentation" width="100%" style="margin:24px 0;border-top:1px solid #333;border-bottom:1px solid #333">'
        f'{rows}</table>'
        + (f'<p style="margin:24px 0"><a href="{escape(botao[1])}" style="background:#D4AF37;color:#000;padding:14px 26px;'
           f'text-decoration:none;font-weight:bold;border-radius:999px;display:inline-block">{escape(botao[0])}</a></p>' if botao else '')
        + (f'<p style="font-size:13px;color:#9CA3AF">{escape(rodape)}</p>' if rodape else '')
        + f'<p style="font-size:12px;color:#666;margin-top:24px">Enviado por {escape(str(marca or ""))}.</p>'
        '</td></tr></table>'
    )


async def _avisar_agendamento(a: dict, tipo: str, texto: str) -> None:
    """E-mail ao cliente quando o agendamento é cancelado ou a presença é confirmada (nunca trava a operação)."""
    to = (a or {}).get("user_email")
    real = globals().get("_email_real")
    if not to or (real and not real(to)): return
    titulo = "Agendamento cancelado" if tipo == "cancelado" else "Presença confirmada"
    assunto = "Seu agendamento foi cancelado" if tipo == "cancelado" else "Sua presença foi confirmada"
    try:
        await send_email(to=to, subject=assunto, html=_email_aviso_html(titulo, texto, a))
    except Exception as e:
        logger.warning(f"email {tipo}: {e}")


# ---------------- Auth routes ----------------
# ----- Dados obrigatórios do cliente (cadastro no site e no painel) -----
UFS = {"AC","AL","AP","AM","BA","CE","DF","ES","GO","MA","MT","MS","MG","PA","PB","PR","PE","PI","RJ","RN","RS",
       "RO","RR","SC","SP","SE","TO"}


_NOME_MINUSC = {"da", "de", "do", "das", "dos", "e", "di", "du", "del", "della", "van", "von", "y"}
_NOME_ROMANOS = {"ii", "iii", "iv", "vi", "vii", "viii", "ix", "x"}


def nome_proprio(name: Optional[str]) -> str:
    """'CICERO ALVES DA SILVA' / 'cicero alves da silva' -> 'Cicero Alves da Silva'."""
    words = " ".join((name or "").split()).split(" ")
    out = []
    for i, w in enumerate(words):
        if not w: continue
        lw = w.lower()
        if i > 0 and lw in _NOME_MINUSC: out.append(lw); continue
        if lw in _NOME_ROMANOS and i > 0: out.append(lw.upper()); continue
        parts = re.split(r"([-'’])", lw)
        out.append("".join(x[:1].upper() + x[1:] if x not in ("-", "'", "’") else x for x in parts))
    return " ".join(out)


async def _novo_cpf_ficticio() -> str:
    """Identificação para quem não tem CPF (ex.: menor de idade). Não é um CPF válido, nunca colide com um real."""
    while True:
        code = "SEMCPF-" + "".join(str(secrets.randbelow(10)) for _ in range(6))
        if not await db.users.find_one({"cpf_ficticio": code}, {"_id": 0, "id": 1}): return code


def cpf_valido(cpf: str) -> bool:
    d = re.sub(r"\D", "", cpf or "")
    if len(d) != 11 or d == d[0] * 11: return False
    for n in (9, 10):
        s = sum(int(d[i]) * (n + 1 - i) for i in range(n))
        if (s * 10 % 11) % 10 != int(d[n]): return False
    return True


async def validar_dados_cliente(name, cpf, phone, birth_date, address, *, ignore_uid: Optional[str] = None,
                                sem_cpf: bool = False) -> dict:
    """Confere e padroniza Nome, CPF, Telefone, Nascimento e Endereço completo. Erro claro se faltar algo.
    sem_cpf: cliente que não tem CPF (ex.: menor de idade) recebe uma identificação fictícia."""
    name = nome_proprio(name)
    if len(name.split(" ")) < 2: raise HTTPException(400, "Informe o nome completo (nome e sobrenome)")
    d = re.sub(r"\D", "", cpf or "")
    if sem_cpf and not d:
        cpf_fmt = None
    else:
        if not cpf_valido(cpf): raise HTTPException(400, "CPF inválido (se o cliente não tiver CPF, marque \"Não possui CPF\")")
        cpf_fmt = f"{d[:3]}.{d[3:6]}.{d[6:9]}-{d[9:]}"
        dup = await db.users.find_one({"cpf": {"$in": [cpf_fmt, d]}, **({"id": {"$ne": ignore_uid}} if ignore_uid else {})},
                                      {"_id": 0, "email": 1})
        if dup: raise HTTPException(400, "Este CPF já tem cadastro. Entre com o e-mail cadastrado ou fale com a barbearia.")
    ph = re.sub(r"\D", "", phone or "")
    if ph.startswith("55") and len(ph) > 11: ph = ph[2:]
    if len(ph) not in (10, 11): raise HTTPException(400, "Informe o telefone com DDD")
    phone_fmt = f"({ph[:2]}) {ph[2:-4]}-{ph[-4:]}"
    try:
        bd = datetime.strptime(birth_date or "", "%Y-%m-%d").date()
    except Exception:
        raise HTTPException(400, "Informe a data de nascimento")
    if not (date_cls(1900, 1, 1) <= bd <= today_local()): raise HTTPException(400, "Data de nascimento inválida")
    a = {k: " ".join(str((address or {}).get(k) or "").split()) for k in ("cep", "street", "number", "complement", "district", "city", "state")}
    cep = re.sub(r"\D", "", a["cep"])
    if len(cep) != 8: raise HTTPException(400, "Informe o CEP (8 números)")
    a["cep"] = f"{cep[:5]}-{cep[5:]}"
    a["state"] = a["state"].upper()
    faltando = [lbl for k, lbl in (("street", "rua"), ("number", "número"), ("district", "bairro"), ("city", "cidade")) if not a[k]]
    if faltando: raise HTTPException(400, "Endereço incompleto: falta " + ", ".join(faltando))
    if a["state"] not in UFS: raise HTTPException(400, "Informe a UF (ex.: PE)")
    info = {"name": name, "cpf": cpf_fmt, "phone": phone_fmt, "birth_date": bd.isoformat(), "address": a}
    if cpf_fmt is None:
        old = await db.users.find_one({"id": ignore_uid}, {"_id": 0, "cpf_ficticio": 1}) if ignore_uid else None
        info.update({"sem_cpf": True, "cpf_ficticio": (old or {}).get("cpf_ficticio") or await _novo_cpf_ficticio()})
    else:
        info["sem_cpf"] = False
    return info


# ---------------- Proteção contra tentativas em massa (rate limiting) ----------------
# Login, cadastro, "esqueci minha senha" e acesso da TV: depois de muitas tentativas seguidas, a pessoa espera.
import time as _rl_time
_RL_HITS: Dict[str, List[float]] = {}


def _client_ip(request: Request) -> str:
    """IP real do visitante. Atrás do Render, o último endereço do X-Forwarded-For é o que o próprio Render viu."""
    xff = [x.strip() for x in (request.headers.get("x-forwarded-for") or "").split(",") if x.strip()]
    return xff[-1] if xff else (request.client.host if request.client else "?")


def _rl_count(key: str, window: int) -> int:
    agora = _rl_time.time()
    hits = [t for t in _RL_HITS.get(key, []) if t > agora - window]
    if hits: _RL_HITS[key] = hits
    else: _RL_HITS.pop(key, None)
    return len(hits)


def _rl_add(key: str):
    if len(_RL_HITS) > 20000: _RL_HITS.clear()
    _RL_HITS.setdefault(key, []).append(_rl_time.time())


def _rl_check(key: str, limit: int, window: int, msg: str):
    if _rl_count(key, window) >= limit:
        raise HTTPException(429, msg)


_RL_MSG_LOGIN = "Muitas tentativas de entrar. Aguarde 15 minutos ou use 'Esqueci minha senha'."


@api.post("/auth/register")
async def register(data: RegisterIn, response: Response, request: Request):
    ip = _client_ip(request)
    _rl_check(f"register:ip:{ip}", 10, 3600, "Muitos cadastros seguidos deste aparelho. Tente de novo mais tarde.")
    _rl_add(f"register:ip:{ip}")
    email = data.email.lower().strip()
    if await db.users.find_one({"email": email}):
        raise HTTPException(status_code=400, detail="E-mail já cadastrado")
    if len(data.password) < 8:
        raise HTTPException(status_code=400, detail="A senha precisa ter pelo menos 8 caracteres")
    info = await validar_dados_cliente(data.name, data.cpf, data.phone, data.birth_date, data.address, sem_cpf=data.sem_cpf)
    uid = str(uuid.uuid4())
    doc = {"id": uid, "email": email, **info,
           "password_hash": hash_password(data.password),
           "role": "cliente", "registered_at": today_local().isoformat(), "created_at": now_iso(), "source": "site"}
    await db.users.insert_one(doc)
    access = create_access_token(uid, email); refresh = create_refresh_token(uid)
    set_auth_cookies(response, access, refresh)
    return {"id": uid, "name": doc["name"], "email": email, "phone": doc["phone"], "role": "cliente", "token": access}


@api.post("/auth/login")
async def login(data: LoginIn, response: Response, request: Request):
    email = data.email.lower().strip()
    ip = _client_ip(request)
    _rl_check(f"login:email:{email}", 5, 900, _RL_MSG_LOGIN)     # 5 erros no mesmo e-mail em 15 min
    _rl_check(f"login:ip:{ip}", 20, 900, _RL_MSG_LOGIN)          # 20 erros do mesmo IP em 15 min
    user = await db.users.find_one({"email": email})
    if not user or not verify_password(data.password, user["password_hash"]):
        _rl_add(f"login:email:{email}"); _rl_add(f"login:ip:{ip}")
        raise HTTPException(status_code=401, detail="E-mail ou senha incorretos")
    _RL_HITS.pop(f"login:email:{email}", None)
    ir = await _gb_login_destino(user)
    if ir:
        if user.get("trial"): await gb_activity(user, "login", "Entrou e foi para a barbearia de teste dele")
        return {"id": user["id"], "name": user.get("name"), "email": email, "role": user.get("role"), "go_to": ir}
    access = create_access_token(user["id"], email); refresh = create_refresh_token(user["id"])
    if user.get("trial"):
        bloqueio = await _gb_login_block(user)
        if bloqueio:
            from fastapi.responses import JSONResponse
            await gb_activity(user, "login_barrado", f"Tentou entrar: {bloqueio['motivo']}")
            return JSONResponse({"detail": bloqueio["mensagem"], "acesso_bloqueado": bloqueio}, status_code=402)
    set_auth_cookies(response, access, refresh)
    if user.get("trial"): await gb_activity(user, "login", "Entrou no sistema")
    return {"id": user["id"], "name": user["name"], "email": email,
            "phone": user.get("phone"), "role": user["role"], "token": access, "unit_id": await _user_unit(user),
            "must_change_password": bool(user.get("must_change_password")),
            "trial": _trial_public(user["trial"]) if user.get("trial") else None, "super": gb_is_super(user)}


@api.post("/auth/logout")
async def logout(response: Response):
    response.delete_cookie("access_token", path="/"); response.delete_cookie("refresh_token", path="/")
    return {"ok": True}


async def _user_unit(user: dict) -> Optional[str]:
    """Unidade do login: recepcionista = a cadastrada; barbeiro = a do perfil de barbeiro."""
    if user.get("role") == "barbeiro":
        b = await db.barbers.find_one({"user_id": user["id"]}, {"_id": 0, "unit_id": 1})
        if b and b.get("unit_id"): return b["unit_id"]
    return user.get("unit_id")


@api.get("/auth/me")
async def me(user: dict = Depends(get_current_user)):
    return {"id": user["id"], "name": user["name"], "email": user["email"],
            "phone": user.get("phone"), "role": user["role"], "unit_id": await _user_unit(user),
            "must_change_password": bool(user.get("must_change_password")),
            "trial": _trial_public(user["trial"]) if user.get("trial") else _shop_trial_for(user), "super": gb_is_super(user),
            "acesso_bloqueado": await _gb_login_block(user) if user.get("trial") else None}


class ChangePasswordIn(BaseModel):
    current_password: str
    new_password: str


@api.post("/auth/change-password")
async def change_password(data: ChangePasswordIn, user: dict = Depends(get_current_user)):
    full = await db.users.find_one({"id": user["id"]})
    if not full or not verify_password(data.current_password, full["password_hash"]):
        raise HTTPException(status_code=400, detail="Senha atual incorreta")
    if len(data.new_password) < 8:
        raise HTTPException(status_code=400, detail="A nova senha precisa ter pelo menos 8 caracteres")
    if data.new_password == data.current_password:
        raise HTTPException(status_code=400, detail="A nova senha precisa ser diferente da atual")
    await db.users.update_one({"id": user["id"]},
                              {"$set": {"password_hash": hash_password(data.new_password),
                                        "must_change_password": False}})
    return {"ok": True}


# ---------------- Units ----------------
async def _unidades_so_fila() -> set:
    """Unidades em que o dono desligou o agendamento online (atendem só por fila)."""
    return {x["unit_id"] for x in await db.unit_settings.find({"agendamento": False}, {"_id": 0, "unit_id": 1}).to_list(100)}


async def _agendamento_ativo(unit_id: Optional[str]) -> bool:
    return not (unit_id and await db.unit_settings.find_one({"unit_id": unit_id, "agendamento": False}, {"_id": 1}))


@api.get("/units")
async def list_units():
    so_fila = await _unidades_so_fila()
    return [{**u.model_dump(), "agendamento": u.id not in so_fila} for u in T.UNITS]


class UnitBookingIn(BaseModel):
    agendamento: bool


@api.put("/units/{uid}/agendamento")
async def set_unit_booking(uid: str, data: UnitBookingIn, master: dict = Depends(require_master)):
    """Painel: liga/desliga o agendamento online da unidade. Desligado = só fila (os já agendados continuam valendo)."""
    if uid not in T.UNIT_INDEX: raise HTTPException(404, "Unidade não encontrada")
    await db.unit_settings.update_one({"unit_id": uid}, {"$set": {"unit_id": uid, "agendamento": bool(data.agendamento),
                                                                  "updated_at": now_iso(), "updated_by": master.get("id")}}, upsert=True)
    await audit(master, "agendamento_unidade", {"target": T.UNIT_INDEX[uid].name, "agendamento": bool(data.agendamento)})
    return {"unit_id": uid, "agendamento": bool(data.agendamento)}


# ---------------- Services ----------------
@api.get("/services")
async def list_services():
    items = await db.services.find({}, {"_id": 0}).to_list(500)
    order = {"principal": 0, "extra": 1}
    items.sort(key=lambda x: (order.get(x.get("category") or "principal", 0), x.get("order", 99), x["name"]))
    return items


@api.post("/services")
async def create_service(data: ServiceIn, admin: dict = Depends(require_admin)):
    svc = Service(**data.model_dump()).model_dump()
    await db.services.insert_one(svc); svc.pop("_id", None); return svc


@api.put("/services/{sid}")
async def update_service(sid: str, data: ServiceIn, admin: dict = Depends(require_admin)):
    r = await db.services.update_one({"id": sid}, {"$set": data.model_dump()})
    if r.matched_count == 0: raise HTTPException(404, "Serviço não encontrado")
    return await db.services.find_one({"id": sid}, {"_id": 0})


@api.delete("/services/{sid}")
async def delete_service(sid: str, admin: dict = Depends(require_admin)):
    await db.services.delete_one({"id": sid}); return {"ok": True}


# ---------------- Barbers ----------------
@api.get("/barbers")
async def list_barbers(unit_id: Optional[str] = None, dia: Optional[str] = None):
    """Barbeiros com a situação no dia (hoje, se não vier a data): tem_horario = a escala tem algum dia de trabalho;
    atende_no_dia = trabalha nesse dia pela escala (ou foi confirmado presente) e não está de folga."""
    q = {"unit_id": unit_id} if unit_id else {}
    return await _com_situacao(await _garantir_slugs(await db.barbers.find(q, {"_id": 0}).to_list(500)), dia)


async def _com_situacao(barbers: list, dia: Optional[str] = None) -> list:
    try: d = date_cls.fromisoformat((dia or "")[:10])
    except Exception: d = today_local()
    marcas = {m["barber_id"]: m.get("status") for m in
              await db.presenca_equipe.find({"date": d.isoformat()}, {"_id": 0, "barber_id": 1, "status": 1}).to_list(500)}
    for b in barbers:
        st = marcas.get(b.get("id"))
        b["tem_horario"] = any(_janelas(b, i) for i in range(7))
        b["folga_no_dia"] = st == "folga"
        b["atende_no_dia"] = st != "folga" and (st == "presente" or bool(_janelas(b, d.weekday())))
    return barbers


async def _barbeiro_fora_hoje(barber: dict) -> Optional[str]:
    """Sem horário hoje pela escala (e não confirmado presente) ou de folga: não entra na fila nem recebe cliente hoje."""
    hoje = today_local()
    m = await db.presenca_equipe.find_one({"barber_id": barber.get("id"), "date": hoje.isoformat()}, {"_id": 0, "status": 1}) or {}
    if m.get("status") == "folga": return f"{barber.get('name')} está de folga hoje. Escolha outro barbeiro ou qualquer um."
    if m.get("status") != "presente" and not _janelas(barber, hoje.weekday()):
        return f"{barber.get('name')} não atende hoje. Escolha outro barbeiro ou qualquer um."
    return None


# ---------------- Link de agendamento de cada barbeiro ----------------
# <nome>.<domínio> (ex.: gabriel.lucasbarberclub.com.br) leva direto para a agenda do barbeiro. /b/<nome> é o mesmo
# link sem subdomínio: funciona sempre, inclusive antes de o DNS coringa (*.domínio) estar no ar.
BARBER_SLUG_RESERVADOS = {"www", "api", "app", "admin", "mail", "email", "smtp", "ftp", "painel", "sistema", "agendar",
                          "fila", "tv", "b", "static", "assets", "cdn", "suporte", "blog", "master", "demo", "teste",
                          "login", "health", "_acme-challenge", "_cf-custom-hostname", "autodiscover", "webmail"}
_SLUG_RX = re.compile(r"^[a-z0-9](?:[a-z0-9-]{0,28}[a-z0-9])?$")


def _slug_texto(s: str) -> str:
    import unicodedata
    s = unicodedata.normalize("NFKD", s or "").encode("ascii", "ignore").decode().lower()
    s = re.sub(r"[^a-z0-9]+", "-", s).strip("-")
    return re.sub(r"-{2,}", "-", s)[:30].strip("-")


async def _slug_livre(slug: str, bid: Optional[str] = None) -> bool:
    if not _SLUG_RX.match(slug or "") or slug in BARBER_SLUG_RESERVADOS: return False
    q: dict = {"slug": slug}
    if bid: q["id"] = {"$ne": bid}
    return not await db.barbers.find_one(q, {"_id": 1})


async def _gerar_slug(nome: str, bid: Optional[str] = None) -> str:
    """Primeiro nome; se já existir, primeiro + segundo nome; depois com número."""
    partes = [x for x in _slug_texto(nome).split("-") if x]
    cands = []
    if partes:
        cands.append(partes[0])
        if len(partes) > 1: cands += [f"{partes[0]}-{partes[1]}", f"{partes[0]}{partes[1]}"]
        cands.append("-".join(partes)[:30].strip("-"))
    base = (cands[0] if cands else "barbeiro")[:26]
    for c in cands:
        if await _slug_livre(c, bid): return c
    for i in range(2, 500):
        if await _slug_livre(f"{base}{i}", bid): return f"{base}{i}"
    return f"barbeiro-{uuid.uuid4().hex[:6]}"


async def _slug_para_salvar(pedido: Optional[str], nome: str, bid: Optional[str] = None) -> str:
    pedido = _slug_texto(pedido or "")
    if not pedido: return await _gerar_slug(nome, bid)
    if pedido in BARBER_SLUG_RESERVADOS or not _SLUG_RX.match(pedido):
        raise HTTPException(400, "Nome no link inválido: use letras e números (ex.: gabriel ou gabriel-alves)")
    if not await _slug_livre(pedido, bid):
        raise HTTPException(400, f"O link \"{pedido}\" já é de outro barbeiro. Escolha outro nome.")
    return pedido


async def _garantir_slugs(barbers: list) -> list:
    """Barbeiros antigos ganham o nome no link na primeira vez que aparecem."""
    for b in barbers:
        if not b.get("slug"):
            b["slug"] = await _gerar_slug(b.get("name") or "", b["id"])
            await db.barbers.update_one({"id": b["id"], "slug": {"$in": [None, ""]}}, {"$set": {"slug": b["slug"]}})
    return barbers


def _link_base() -> str:
    """Base dos links dos barbeiros: o site da barbearia (ex.: navalha.gestorbarber.app.br/b/gabriel)."""
    return (T.SITE_URL or "").rstrip("/")


def _links_do_barbeiro(b: dict, base: str) -> dict:
    link = f"{base}/b/{b['slug']}"
    return {"slug": b["slug"], "link": link}


@api.get("/public/barbeiro/{slug}")
async def barbeiro_publico(slug: str):
    """Página pública do link do barbeiro: foto, unidade e o botão de agendar com ele."""
    slug = _slug_texto(slug)
    b = await db.barbers.find_one({"slug": slug}, {"_id": 0}) if slug else None
    if not b and slug:
        await _garantir_slugs(await db.barbers.find({"slug": {"$in": [None, ""]}}, {"_id": 0}).to_list(500))
        b = await db.barbers.find_one({"slug": slug}, {"_id": 0})
    if not b: raise HTTPException(404, "Barbeiro não encontrado. Confira o link.")
    u = T.UNIT_INDEX.get(b.get("unit_id"))
    return {"id": b["id"], "name": b.get("name"), "photo": b.get("photo"), "specialty": b.get("specialty"),
            "bio": b.get("bio"), "unit_id": b.get("unit_id"), "unit_name": u.name if u else "",
            "unit_address": getattr(u, "address", "") if u else "", "agendamento": await _agendamento_ativo(b.get("unit_id")),
            **{k: v for k, v in (await _com_situacao([dict(b)]))[0].items() if k in ("tem_horario", "folga_no_dia", "atende_no_dia")}}


def _email_links_ok() -> bool:
    """Links por e-mail saem pelo e-mail (SMTP) da própria barbearia."""
    return bool(T.SMTP_HOST) and (T.SMTP_SOURCE == "painel" or _cur().PLATFORM)


@api.get("/barbers/links")
async def barbers_links(user: dict = Depends(require_staff)):
    """Links de agendamento: o master vê os da equipe; o barbeiro vê só o dele."""
    barbers = await _garantir_slugs(await db.barbers.find({}, {"_id": 0}).to_list(500))
    if user.get("role") == "barbeiro":
        barbers = [b for b in barbers if b.get("user_id") == user["id"]]
    base = _link_base()
    ids = [b["user_id"] for b in barbers if b.get("user_id")]
    emails = {u["id"]: u.get("email") for u in await db.users.find({"id": {"$in": ids}}, {"_id": 0, "id": 1, "email": 1}).to_list(500)} if ids else {}
    master = user.get("role") in ("master", "admin")
    return {"base": base, "email_ok": _email_links_ok(), "site": T.SITE_URL,
            "barbeiros": [{"id": b["id"], "name": b.get("name"), "photo": b.get("photo"), "unit_id": b.get("unit_id"),
                           "email": emails.get(b.get("user_id")) if master else None, **_links_do_barbeiro(b, base)}
                          for b in barbers]}


@api.post("/barbers/{bid}/enviar-link")
async def barbers_enviar_link(bid: str, master: dict = Depends(require_master)):
    """Manda para o barbeiro, por e-mail, o link de agendamento dele (para postar no Instagram e no WhatsApp)."""
    if not _email_links_ok(): raise HTTPException(400, "Configure o e-mail de envio (SMTP) em Marca e regras para mandar os links para a equipe.")
    b = (await _garantir_slugs([await db.barbers.find_one({"id": bid}, {"_id": 0}) or {}]))[0] if bid else None
    if not b or not b.get("id"): raise HTTPException(404, "Barbeiro não encontrado")
    u = await db.users.find_one({"id": b.get("user_id")}, {"_id": 0, "email": 1}) if b.get("user_id") else None
    to = (u or {}).get("email")
    if not _email_real(to): raise HTTPException(400, f"{b.get('name')} não tem login com e-mail. Ligue o barbeiro a um usuário com e-mail.")
    lk = _links_do_barbeiro(b, _link_base())
    nome = first_name(b.get("name") or "")
    html = (f'<div style="font-family:Arial,sans-serif;max-width:560px;margin:auto;background:#141518;color:#E5E7EB;padding:32px">'
            f'<h1 style="color:#D4AF37;font-size:24px;margin:0 0 12px">Seu link de agendamento</h1>'
            f'<p>Olá, <strong>{escape(nome)}</strong>! Este é o seu link na {escape(str(T.EMAIL_FROM_NAME or ""))}. '
            f'Quem abrir já cai na sua agenda para marcar horário com você.</p>'
            f'<p style="margin:24px 0"><a href="{escape(lk["link"])}" style="background:#D4AF37;color:#000;padding:14px 26px;'
            f'text-decoration:none;font-weight:bold;border-radius:999px;display:inline-block">{escape(lk["link"].replace("https://", ""))}</a></p>'
            f'<p style="font-size:14px;color:#9CA3AF">Coloque na bio do Instagram, mande no WhatsApp e no status.</p></div>')
    await send_email(to=to, subject=f"Seu link de agendamento: {lk['link'].replace('https://', '')}", html=html)
    await audit(master, "enviar_link_barbeiro", {"target": b.get("name"), "link": lk["link"]})
    return {"ok": True, "to": to, "link": lk["link"]}


@api.post("/barbers")
async def create_barber(data: BarberIn, admin: dict = Depends(require_admin)):
    if data.unit_id not in T.UNIT_INDEX: raise HTTPException(400, "Unidade inválida")
    payload = {k: v for k, v in data.model_dump().items() if v is not None}
    payload["name"] = (payload.get("name") or "").strip()
    if not payload["name"]: raise HTTPException(400, "Informe o nome do barbeiro")
    payload["specialty"] = (payload.get("specialty") or "").strip()
    payload["bio"] = (payload.get("bio") or "").strip()
    if not payload.get("schedule"):
        payload["schedule"] = {str(i): "09:00-19:00" for i in range(0, 6)} | {"6": ""}
    _validar_escala(payload)
    payload.setdefault("commission_pct", T.DEFAULT_BARBER_PCT)
    lim = gb_limit("barbeiros")
    if lim and await db.barbers.count_documents({"active": {"$ne": False}}) >= lim:
        raise HTTPException(403, f"O plano {GB_TIER_NAMES[T.GB_TIER]} do GestorBarber permite até {lim} barbeiros. Fale com o suporte para mudar de plano.")
    payload["slug"] = await _slug_para_salvar(payload.get("slug"), payload["name"])
    b = Barber(**payload).model_dump()
    await db.barbers.insert_one(b); b.pop("_id", None); return b


@api.put("/barbers/{bid}")
async def update_barber(bid: str, data: BarberIn, admin: dict = Depends(require_admin)):
    await audit(admin, "editar_barbeiro", {"target": bid, "snapshot": await db.barbers.find_one({"id": bid}, {"_id": 0})})
    payload = {k: v for k, v in data.model_dump().items() if v is not None}
    if payload.get("name"): payload["name"] = " ".join(payload["name"].split())
    _validar_escala(payload)
    if "slug" in payload: payload["slug"] = await _slug_para_salvar(payload["slug"], payload.get("name") or "", bid)
    r = await db.barbers.update_one({"id": bid}, {"$set": payload})
    if r.matched_count == 0: raise HTTPException(404, "Barbeiro não encontrado")
    b = await db.barbers.find_one({"id": bid}, {"_id": 0})
    await _sync_barber_name(b)
    return b


BARBER_NAME_COLLS = ("appointments", "queue", "comandas", "product_sales", "finance", "feedbacks", "feedback_requests")


async def _sync_barber_name(b: dict):
    """O nome do barbeiro (depois de editado) aparece igual em todo lugar: agenda, fila, comandas,
    vendas, vales, feedbacks e no login dele."""
    if not b or not b.get("name"): return
    for coll in BARBER_NAME_COLLS:
        await db[coll].update_many({"barber_id": b["id"], "barber_name": {"$ne": b["name"]}}, {"$set": {"barber_name": b["name"]}})
    if b.get("user_id"):
        await db.users.update_one({"id": b["user_id"], "role": "barbeiro"},
                                  {"$set": {"name": b["name"], "unit_id": b.get("unit_id")}})


@api.delete("/barbers/{bid}")
async def delete_barber(bid: str, admin: dict = Depends(require_admin)):
    await audit(admin, "excluir_barbeiro", {"target": bid, "snapshot": await db.barbers.find_one({"id": bid}, {"_id": 0})})
    await db.barbers.delete_one({"id": bid}); return {"ok": True}


# ---------------- Escala: horário do dia + intervalo (almoço) ----------------
def _faixas(txt: str) -> List[tuple]:
    """'08:00-12:00, 13:00-20:00' -> [(480, 720), (780, 1200)]. Faixa inválida levanta ValueError."""
    out = []
    for parte in (txt or "").replace(";", ",").split(","):
        parte = parte.strip()
        if not parte: continue
        a, b = parte.split("-")
        ha, ma = map(int, a.strip().split(":")); hb, mb = map(int, b.strip().split(":"))
        ini, fim = ha * 60 + ma, hb * 60 + mb
        if not (0 <= ini < fim <= 24 * 60): raise ValueError(parte)
        out.append((ini, fim))
    return sorted(out)


def _validar_escala(payload: dict):
    if payload.get("intervalo") is not None:
        iv = (payload.get("intervalo") or "").strip()
        try: f = _faixas(iv)
        except Exception: raise HTTPException(400, "Intervalo inválido: use o formato 12:00-13:00 (ou deixe vazio)")
        if len(f) > 1: raise HTTPException(400, "Informe um intervalo só (ex.: 12:00-13:00)")
        payload["intervalo"] = f"{f[0][0] // 60:02d}:{f[0][0] % 60:02d}-{f[0][1] // 60:02d}:{f[0][1] % 60:02d}" if f else ""
    nomes = ["segunda", "terça", "quarta", "quinta", "sexta", "sábado", "domingo"]
    for k, v in (payload.get("schedule") or {}).items():
        try: _faixas(v or "")
        except Exception:
            dia = nomes[int(k)] if str(k).isdigit() and int(k) < 7 else k
            raise HTTPException(400, f"Horário de {dia} inválido: use 08:00-20:00 ou 08:00-12:00, 13:00-20:00 (vazio = folga)")


def _janelas(barber: dict, weekday) -> List[tuple]:
    """Faixas de trabalho do dia (minutos), já sem o intervalo do barbeiro."""
    try: faixas = _faixas((barber.get("schedule") or {}).get(str(weekday), "") or "")
    except Exception: return []
    try: pausa = _faixas(barber.get("intervalo") or "")
    except Exception: pausa = []
    for pi, pf in pausa:
        novas = []
        for a, b in faixas:
            if pf <= a or pi >= b: novas.append((a, b)); continue
            if a < pi: novas.append((a, pi))
            if pf < b: novas.append((pf, b))
        faixas = novas
    return faixas


def _minutos_trabalho(barber: dict, weekday) -> int:
    return sum(b - a for a, b in _janelas(barber, weekday))


# ---------------- Availability ----------------
def _slot_strings(start: str, end: str, duration_min: int, step_min: int = 30) -> List[str]:
    try:
        sh, sm = map(int, start.split(":")); eh, em = map(int, end.split(":"))
    except Exception:
        return []
    start_min = sh * 60 + sm; end_min = eh * 60 + em
    slots = []; t = start_min
    while t + duration_min <= end_min:
        slots.append(f"{t // 60:02d}:{t % 60:02d}"); t += step_min
    return slots


async def _barbeiro_livre_em(barber: dict) -> int:
    """Minuto do dia (hora local) em que o barbeiro termina a fila de hoje: o que falta de quem está em
    atendimento + quem aguarda com ele + a parte dele de quem aguarda 'qualquer barbeiro'. 0 = sem fila."""
    agora = datetime.now(_TZ)
    now_min = agora.hour * 60 + agora.minute
    total = 0
    sem_barbeiro = 0
    for q in await db.queue.find({"unit_id": barber.get("unit_id"), "status": {"$in": ["waiting", "in_service"]}},
                                 {"_id": 0}).to_list(500):
        if q.get("appointment_id"): continue   # cliente agendado já ocupa o próprio horário
        dur = int(q.get("service_duration") or 30)
        if q.get("barber_id") == barber["id"]:
            if q.get("status") == "in_service":
                try:
                    ini = datetime.fromisoformat(q.get("called_at")).astimezone(_TZ)
                    falta = dur - int((agora - ini).total_seconds() // 60)
                except Exception:
                    falta = dur
                total += max(falta, 5)
            else:
                total += dur
        elif not q.get("barber_id") and q.get("status") == "waiting":
            sem_barbeiro += dur
    if sem_barbeiro:
        wd = str(agora.weekday())
        ativos = [b for b in await db.barbers.find({"unit_id": barber.get("unit_id")}, {"_id": 0, "schedule": 1}).to_list(100)
                  if "-" in ((b.get("schedule") or {}).get(wd) or "")]
        total += -(-sem_barbeiro // max(len(ativos), 1))
    if not total: return 0
    fim = now_min + total
    try: pausa = _faixas(barber.get("intervalo") or "")
    except Exception: pausa = []
    for pi, pf in pausa:   # a fila atravessa o almoço: ele só termina depois do intervalo
        if now_min < pf and fim > pi: fim += pf - max(pi, now_min)
    return fim


SEM_BARBEIRO = "A definir na chegada"
QUALQUER = ("", "any", "qualquer", None)


async def _availability_barber(barber_id: str, service_id: str, date: str, extras: Optional[str] = None):
    barber = await db.barbers.find_one({"id": barber_id}, {"_id": 0})
    service = await db.services.find_one({"id": service_id}, {"_id": 0})
    if not barber or not service: raise HTTPException(404, "Barbeiro ou serviço inválido")
    extra_ids = [x for x in (extras or "").split(",") if x and x != service_id]
    if extra_ids:
        ex = await db.services.find({"id": {"$in": extra_ids}}, {"_id": 0, "duration_min": 1}).to_list(50)
        service = {**service, "duration_min": service["duration_min"] + sum(int(e.get("duration_min") or 0) for e in ex)}
    try: d = datetime.strptime(date, "%Y-%m-%d").date()
    except Exception: raise HTTPException(400, "Data inválida")
    if await _folga_no_dia(barber_id, date): return {"slots": [], "booked": [], "folga": True}
    weekday = d.weekday()
    janelas = _janelas(barber, weekday)
    if not janelas: return {"slots": [], "booked": []}
    # cada horário precisa caber inteiro numa faixa: o serviço não começa antes e invade o almoço
    all_slots = []
    for a, b in janelas:
        all_slots += _slot_strings(f"{a // 60:02d}:{a % 60:02d}", f"{b // 60:02d}:{b % 60:02d}", service["duration_min"])
    booked = await db.appointments.find(
        {"barber_id": barber_id, "date": date, "status": {"$ne": "cancelled"}},
        {"_id": 0, "time": 1, "service_duration": 1}
    ).to_list(500)
    booked_ranges = []
    for b in booked:
        try: bh, bm = map(int, b["time"].split(":"))
        except Exception: continue
        s = bh * 60 + bm; e = s + int(b.get("service_duration") or 30)
        booked_ranges.append((s, e))
    duration = service["duration_min"]
    # hoje: o barbeiro só fica livre depois de atender quem já está na fila dele
    livre_min = await _barbeiro_livre_em(barber) if d == today_local() else 0
    now_utc = datetime.now(timezone.utc); available = []
    for slot in all_slots:
        sh, sm = map(int, slot.split(":"))
        s = sh * 60 + sm; e = s + duration
        if s < livre_min: continue
        if any(not (e <= bs or s >= be) for bs, be in booked_ranges): continue
        slot_dt = datetime.combine(d, time(sh, sm), tzinfo=timezone.utc)
        if slot_dt < now_utc - timedelta(hours=3): continue
        available.append(slot)
    return {"slots": available, "booked": [b["time"] for b in booked]}


async def _vagas_unidade(unit_id: str, service_id: str, date: str, extras: Optional[str]):
    """Horários livres de cada barbeiro da unidade + agendamentos 'qualquer barbeiro' que ainda ocupam alguém."""
    service = await db.services.find_one({"id": service_id}, {"_id": 0})
    if not service: raise HTTPException(404, "Serviço inválido")
    dur = int(service.get("duration_min") or 30)
    extra_ids = [x for x in (extras or "").split(",") if x and x != service_id]
    if extra_ids:
        ex = await db.services.find({"id": {"$in": extra_ids}}, {"_id": 0, "duration_min": 1}).to_list(50)
        dur += sum(int(e.get("duration_min") or 0) for e in ex)
    por_barbeiro = {}
    for b in await db.barbers.find({"unit_id": unit_id}, {"_id": 0, "id": 1, "active": 1}).to_list(100):
        if b.get("active") is False: continue
        por_barbeiro[b["id"]] = set((await _availability_barber(b["id"], service_id, date, extras))["slots"])
    sem = []
    for a in await db.appointments.find({"unit_id": unit_id, "date": date, "status": {"$ne": "cancelled"},
                                         "$or": [{"barber_id": None}, {"barber_id": {"$exists": False}}]},
                                        {"_id": 0, "time": 1, "service_duration": 1}).to_list(500):
        try:
            h, m = map(int, a["time"].split(":")); ini = h * 60 + m
            sem.append((ini, ini + int(a.get("service_duration") or 30)))
        except Exception:
            continue

    def livres(slot: str) -> int:
        h, m = map(int, slot.split(":")); s0 = h * 60 + m; e0 = s0 + dur
        ocupados = sum(1 for bs, be in sem if not (e0 <= bs or s0 >= be))
        return sum(1 for st in por_barbeiro.values() if slot in st) - ocupados
    return por_barbeiro, livres


# ---------------- Presença da equipe (folga do dia) ----------------
# Todo dia, a partir das 07:00, a recepção, o dono ou o master confirma quem veio trabalhar. Barbeiro de folga
# no dia não recebe agendamento (os horários dele somem) nem entra na fila escolhido pelo nome.
PRESENCA_EQUIPE_HORA = 7


async def _folga_no_dia(barber_id: Optional[str], day_iso: str) -> bool:
    if not barber_id or not day_iso: return False
    d = await db.presenca_equipe.find_one({"barber_id": barber_id, "date": day_iso[:10]}, {"_id": 0, "status": 1})
    return bool(d and d.get("status") == "folga")


async def _pode_presenca(user: dict) -> bool:
    if user.get("role") in ("master", "admin", "recepcionista"): return True
    return bool(await db.barbers.find_one({"user_id": user.get("id"), "dono": True}, {"_id": 0, "id": 1}))


@api.get("/equipe/presenca")
async def presenca_equipe(date: Optional[str] = None, unit_id: Optional[str] = None, user: dict = Depends(require_staff)):
    """Barbeiros do dia com a presença (presente, folga, a confirmar) e os agendamentos de cada um."""
    if not await _pode_presenca(user): raise HTTPException(403, "Só a recepção, o dono ou o master confirmam a presença da equipe")
    dia = (date or today_local().isoformat())[:10]
    try: d = date_cls.fromisoformat(dia)
    except Exception: raise HTTPException(400, "Data inválida")
    q = {"active": {"$ne": False}}
    uid = user.get("unit_id") if (user.get("role") == "recepcionista" and user.get("unit_id")) else unit_id
    if uid: q["unit_id"] = uid
    marcas = {m["barber_id"]: m for m in await db.presenca_equipe.find({"date": dia}, {"_id": 0}).to_list(500)}
    out = []
    for b in await db.barbers.find(q, {"_id": 0}).sort("name", 1).to_list(200):
        escala = bool(_janelas(b, d.weekday()))
        m = marcas.get(b["id"]) or {}
        n = await db.appointments.count_documents({"barber_id": b["id"], "date": dia,
                                                   "status": {"$in": ["confirmed", "aguardando_pagamento"]}})
        un = T.UNIT_INDEX.get(b.get("unit_id"))
        out.append({"barber_id": b["id"], "name": b.get("name"), "photo": b.get("photo"), "unit_id": b.get("unit_id"),
                    "unit_name": un.name if un else None, "escala": escala,
                    "status": m.get("status") or ("pendente" if escala else "folga_escala"),
                    "por": m.get("by_name"), "em": m.get("at"), "agendamentos": n})
    pend = sum(1 for x in out if x["status"] == "pendente")
    hoje = dia == today_local().isoformat()
    return {"date": dia, "hora_aviso": PRESENCA_EQUIPE_HORA, "pendentes": pend, "barbeiros": out,
            "pedir": hoje and datetime.now(_TZ).hour >= PRESENCA_EQUIPE_HORA and pend > 0}


class PresencaIn(BaseModel):
    barber_id: str
    status: str                  # presente | folga
    date: Optional[str] = None   # vazio = hoje


@api.put("/equipe/presenca")
async def marcar_presenca(data: PresencaIn, user: dict = Depends(require_staff)):
    if not await _pode_presenca(user): raise HTTPException(403, "Só a recepção, o dono ou o master confirmam a presença da equipe")
    if data.status not in ("presente", "folga"): raise HTTPException(400, "Use presente ou folga")
    dia = (data.date or today_local().isoformat())[:10]
    try: date_cls.fromisoformat(dia)
    except Exception: raise HTTPException(400, "Data inválida")
    if dia < today_local().isoformat(): raise HTTPException(400, "Esse dia já passou")
    b = await db.barbers.find_one({"id": data.barber_id}, {"_id": 0, "id": 1, "name": 1, "unit_id": 1})
    if not b: raise HTTPException(404, "Barbeiro não encontrado")
    check_unit(user, b.get("unit_id"))
    await db.presenca_equipe.update_one({"barber_id": b["id"], "date": dia}, {"$set": {
        "barber_id": b["id"], "barber_name": b.get("name"), "unit_id": b.get("unit_id"), "date": dia, "status": data.status,
        "by": user.get("id"), "by_name": user.get("name") or user.get("email"), "at": now_iso()}}, upsert=True)
    await audit(user, "presenca_barbeiro", {"target": b.get("name"), "dia": dia, "status": data.status})
    afetados = []
    if data.status == "folga":
        afetados = await db.appointments.find(
            {"barber_id": b["id"], "date": dia, "status": {"$in": ["confirmed", "aguardando_pagamento"]}},
            {"_id": 0, "id": 1, "time": 1, "user_name": 1, "service_name": 1}).sort("time", 1).to_list(100)
    return {"ok": True, "status": data.status, "agendamentos": afetados}


@api.get("/availability")
async def availability(service_id: str, date: str, barber_id: Optional[str] = None, extras: Optional[str] = None,
                       unit_id: Optional[str] = None):
    """Horários livres. Com barbeiro: os dele. Sem barbeiro ("qualquer"): horários em que algum barbeiro da unidade
    está livre, descontando os agendamentos que ainda vão escolher barbeiro na chegada."""
    await _expirar_reservas()
    if not unit_id and barber_id not in QUALQUER:
        unit_id = ((await db.barbers.find_one({"id": barber_id}, {"_id": 0, "unit_id": 1})) or {}).get("unit_id")
    if unit_id and not await _agendamento_ativo(unit_id):
        return {"slots": [], "booked": [], "so_fila": True}
    if barber_id not in QUALQUER:
        base = await _availability_barber(barber_id, service_id, date, extras)
        barber = await db.barbers.find_one({"id": barber_id}, {"_id": 0, "unit_id": 1})
        if not base["slots"] or not barber: return base
        _, livres = await _vagas_unidade(barber["unit_id"], service_id, date, extras)
        return {**base, "slots": [x for x in base["slots"] if livres(x) >= 1]}
    if not unit_id or unit_id not in T.UNIT_INDEX: raise HTTPException(400, "Escolha a unidade")
    por_barbeiro, livres = await _vagas_unidade(unit_id, service_id, date, extras)
    todos = sorted(set().union(*por_barbeiro.values())) if por_barbeiro else []
    return {"slots": [x for x in todos if livres(x) >= 1], "booked": []}


# ---------------- Regra: agendar sem pagar só para quem tem plano em dia ----------------
RESERVA_PAGAMENTO_MIN = 15   # sem plano: o horário fica reservado enquanto o cliente paga


async def _agenda_sem_pagar(user: dict, day: Optional[str] = None) -> bool:
    # vale para todo mundo que agenda pelo site (inclusive conta da equipe): sem plano em dia, paga na hora
    if not user: return True
    sub = await db.subscriptions.find_one({"user_id": user["id"], "status": "regular"}, {"_id": 0})
    if not (sub and not is_overdue(sub)): return False
    return _plano_vale_no_dia(await db.plans.find_one({"id": sub["plan_id"]}, {"_id": 0}) or {}, day)


async def _expirar_reservas() -> None:
    """Reserva que não foi paga no prazo: o horário volta a ficar livre."""
    agora = datetime.now(timezone.utc).isoformat()
    for a in await db.appointments.find({"status": "aguardando_pagamento", "reserva_ate": {"$lt": agora}}, {"_id": 0}).to_list(200):
        r = await db.appointments.update_one({"id": a["id"], "status": "aguardando_pagamento"},
                                             {"$set": {"status": "cancelled", "reserva_expirada": True, "cancelled_at": agora}})
        if r.modified_count:
            await _avisar_agendamento(a, "cancelado", "sua reserva foi cancelada porque o pagamento não foi concluído a tempo. "
                                                      "O horário foi liberado; se quiser, faça um novo agendamento.")


@api.get("/me/agendamento-regra")
async def my_booking_rule(date: Optional[str] = None, user: dict = Depends(get_current_user)):
    return {"sem_pagar": await _agenda_sem_pagar(user, date), "pagamento_online": bool(T.INFINITEPAY_HANDLE),
            "reserva_min": RESERVA_PAGAMENTO_MIN}


# ---------------- Appointments ----------------
@api.post("/appointments")
async def create_appointment(data: AppointmentIn, user: dict = Depends(get_current_user)):
    await ensure_not_overdue(user)
    service = await db.services.find_one({"id": data.service_id}, {"_id": 0})
    qualquer = data.barber_id in QUALQUER
    barber = None if qualquer else await db.barbers.find_one({"id": data.barber_id}, {"_id": 0})
    unit = T.UNIT_INDEX.get(data.unit_id)
    if not service or not unit or (not qualquer and not barber):
        raise HTTPException(404, "Serviço, barbeiro ou unidade inválidos")
    if not await _agendamento_ativo(data.unit_id):
        raise HTTPException(400, f"A unidade {unit.name} está atendendo só por fila no momento. Entre na fila ou escolha outra unidade.")
    if barber and barber["unit_id"] != data.unit_id:
        raise HTTPException(400, "Barbeiro não pertence a esta unidade")
    # Revalida no servidor: horário dentro da escala do barbeiro, não está no passado
    # e não se sobrepõe a outro agendamento (considerando a duração dos serviços).
    extra_ids = [x for x in dict.fromkeys(data.extra_ids) if x != data.service_id]
    avail = await availability(data.service_id, data.date, None if qualquer else data.barber_id, ",".join(extra_ids),
                               data.unit_id)
    if data.time not in avail["slots"]:
        raise HTTPException(409, "Horário indisponível. Escolha outro horário.")
    block = await _plan_interval_block(user["id"], data.date)
    if block: raise HTTPException(400, block)
    extras = await db.services.find({"id": {"$in": extra_ids}}, {"_id": 0}).to_list(50) if extra_ids else []
    if len(extras) != len(extra_ids): raise HTTPException(400, "Serviço extra inválido")
    base_price, included = await price_for(user, service, data.date)
    items = [{"id": service["id"], "name": service["name"], "price": base_price,
              "list_price": float(service["price"]), "included": included}]
    for e in extras:
        p, inc = await price_for(user, e, data.date)
        items.append({"id": e["id"], "name": e["name"], "price": p, "list_price": float(e["price"]), "included": inc})
    total = round(sum(i["price"] for i in items), 2)
    duration = int(service["duration_min"]) + sum(int(e.get("duration_min") or 0) for e in extras)
    name = service["name"] + (" + " + " + ".join(e["name"] for e in extras) if extras else "")
    if total <= 0:
        pay_status = "free"
    else:
        pay_status = "informed" if data.payment_choice == "pix_now" else "pending"
    # Sem plano em dia: só agenda pagando na hora (o horário fica reservado até o pagamento)
    reserva = total > 0 and not await _agenda_sem_pagar(user, data.date)
    if reserva and not T.INFINITEPAY_HANDLE:
        raise HTTPException(400, "O agendamento pelo site sem pagar é exclusivo de quem tem plano em dia. Venha pela fila.")
    appt = Appointment(
        user_id=user["id"], user_name=user["name"], user_email=user["email"],
        user_phone=user.get("phone"), service_id=service["id"], service_name=name,
        service_price=total, service_duration=duration,
        barber_id=barber["id"] if barber else None, barber_name=barber["name"] if barber else SEM_BARBEIRO,
        unit_id=unit.id, unit_name=unit.name,
        date=data.date, time=data.time, notes=data.notes, payment_method="pix",
        paid=total <= 0).model_dump()
    appt.update({"items": items, "payment_choice": data.payment_choice if total > 0 else None,
                 "payment_status": pay_status})
    if reserva:
        appt.update({"status": "aguardando_pagamento", "reserva_pagamento": True, "payment_choice": "online",
                     "payment_status": "pending",
                     "reserva_ate": (datetime.now(timezone.utc) + timedelta(minutes=RESERVA_PAGAMENTO_MIN)).isoformat()})
    await db.appointments.insert_one(appt); appt.pop("_id", None)
    if reserva:
        return appt   # confirma (e avisa por e-mail) quando o pagamento entrar
    _wa_background(_wa_confirmacao(appt))
    try:
        html = booking_email_html(user["name"], name, barber["name"] if barber else SEM_BARBEIRO, unit.name,
                                  data.date, data.time, total)
        await send_email(to=user["email"],
                         subject=f"Seu agendamento na {T.EMAIL_FROM_NAME} está confirmado", html=html)
    except Exception as e:
        logger.warning(f"email failed: {e}")
    return appt


@api.get("/appointments/mine")
async def my_appointments(user: dict = Depends(get_current_user)):
    return await db.appointments.find({"user_id": user["id"]}, {"_id": 0}).sort("date", -1).to_list(500)


@api.get("/appointments")
async def all_appointments(unit_id: Optional[str] = None, barber_id: Optional[str] = None,
                           date: Optional[str] = None, admin: dict = Depends(require_staff)):
    """Agendamentos: master vê tudo; recepção, os da sua unidade; barbeiro, só os agendados com ele."""
    try:
        await _cancelar_nao_compareceu()
    except Exception as e:
        logger.warning(f"tolerância: {e}")
    unit_id = unit_scope(admin, unit_id)
    q = {"unit_id": unit_id} if unit_id else {}
    if admin.get("role") == "barbeiro":   # os dele + os "qualquer barbeiro" da unidade (ele pode assumir na chegada)
        meu = await db.barbers.find_one({"user_id": admin["id"]}, {"_id": 0, "id": 1})
        q["$or"] = [{"barber_id": (meu or {}).get("id") or "-"}, {"barber_id": None}]
    elif barber_id:
        q["barber_id"] = barber_id
    if date: q["date"] = date
    items = await db.appointments.find(q, {"_id": 0}).sort([("date", -1), ("time", -1)]).to_list(2000)
    return _no_money(items, admin) if admin.get("role") == "barbeiro" else items


@api.patch("/appointments/{aid}/status")
async def update_status(aid: str, data: StatusIn, user: dict = Depends(require_staff)):
    if data.status not in ("confirmed", "cancelled", "completed"):
        raise HTTPException(400, "Status inválido")
    appt = await db.appointments.find_one({"id": aid}, {"_id": 0})
    if not appt: raise HTTPException(404, "Agendamento não encontrado")
    check_unit(user, appt.get("unit_id"))
    if appt.get("comanda_id") and data.status == "completed":
        raise HTTPException(400, "Este atendimento está numa comanda: o barbeiro finaliza e a recepção recebe em Comandas.")
    if data.status == "completed" and not appt.get("barber_id"):
        raise HTTPException(400, "Este cliente agendou sem barbeiro: confirme a presença escolhendo quem vai atender")
    if data.status == "completed":
        # Todo atendimento concluído vira Comanda Agendamento e aparece no Caixa do Dia
        c = await _concluir_agendamento_por_comanda(appt, user, data.payment_method)
        if c:
            return {"ok": True, "comanda_id": c["id"], "comanda_number": c.get("number"), "comanda_status": c.get("status")}
    update = {"status": data.status}
    paying = bool(data.payment_method) and data.payment_method != "later"
    if paying:
        update.update({"payment_method": data.payment_method, "paid": True, "payment_status": "paid"})
    await db.appointments.update_one({"id": aid}, {"$set": update})
    if data.status == "cancelled" and appt.get("status") != "cancelled":
        await _avisar_agendamento(appt, "cancelado", "seu agendamento foi cancelado pela barbearia. "
                                                     "Se quiser, faça um novo agendamento pelo site ou venha pela fila.")
    if data.status in ("cancelled", "completed"):
        saindo = await db.queue.find({"appointment_id": aid, "status": {"$in": ["waiting", "in_service"]}}, {"_id": 0}).to_list(10)
        await db.queue.update_many({"appointment_id": aid, "status": {"$in": ["waiting", "in_service"]}},
                                   {"$set": {"status": "left" if data.status == "cancelled" else "closed", "done_at": now_iso()}})
        if data.status == "cancelled":   # cancelado depois do check-in: o número do dia é liberado (sem buraco)
            for x in sorted(saindo, key=lambda y: -(y.get("senha") or 0)):
                await _liberar_senha(x)
    # Recebido → entra no caixa (uma vez). "later" = fica pendente no cadastro do cliente.
    if data.status == "completed" and (paying or appt.get("paid")):
        await _book_charge_income("appointments", {**appt, **update})
    return {"ok": True}


@api.delete("/appointments/{aid}")
async def cancel_my_appointment(aid: str, user: dict = Depends(get_current_user)):
    appt = await db.appointments.find_one({"id": aid}, {"_id": 0})
    if not appt: raise HTTPException(404, "Agendamento não encontrado")
    if appt["user_id"] != user["id"] and user["role"] != "admin":
        raise HTTPException(403, "Não autorizado")
    if appt.get("comanda_id") or await _agendamento_em_atendimento(aid):
        raise HTTPException(400, "Você já está em atendimento: fale com a recepção")
    await db.appointments.update_one({"id": aid}, {"$set": {"status": "cancelled", "cancelled_at": now_iso()},
                                                   "$unset": {"queue_id": "", "checked_in_at": "", "checked_in_by": ""}})
    await _sair_da_fila_do_agendamento(aid)
    if appt.get("status") != "cancelled":
        await _avisar_agendamento(appt, "cancelado", "o cancelamento do seu agendamento foi registrado e o horário ficou livre.")
    return {"ok": True}


class RescheduleIn(BaseModel):
    date: str
    time: str


@api.post("/appointments/{aid}/reschedule")
async def reschedule_my_appointment(aid: str, data: RescheduleIn, user: dict = Depends(get_current_user)):
    """Cliente remarca o próprio horário (mesmo barbeiro e serviços). Valem as regras do agendamento;
    o pagamento e o 'incluso no plano' seguem para o novo horário e o antigo fica livre."""
    appt = await db.appointments.find_one({"id": aid}, {"_id": 0})
    if not appt: raise HTTPException(404, "Agendamento não encontrado")
    if appt.get("user_id") != user["id"]: raise HTTPException(403, "Só o próprio cliente remarca o horário")
    if appt.get("status") != "confirmed" or appt.get("comanda_id"):
        raise HTTPException(400, "Este horário não pode mais ser remarcado")
    if await _agendamento_em_atendimento(aid):
        raise HTTPException(400, "Você já foi chamado para o atendimento: fale com a recepção")
    estava_na_fila = bool(appt.get("queue_id") or appt.get("checked_in_at"))
    if (appt.get("date"), appt.get("time")) == (data.date, data.time):
        raise HTTPException(400, "Escolha um dia ou horário diferente")
    unit = T.UNIT_INDEX.get(appt.get("unit_id"))
    if not unit: raise HTTPException(400, "Unidade inválida")
    if not await _agendamento_ativo(unit.id):
        raise HTTPException(400, f"A unidade {unit.name} está atendendo só por fila no momento.")
    barber_id = appt.get("barber_id")
    if barber_id:
        b = await db.barbers.find_one({"id": barber_id}, {"_id": 0, "unit_id": 1, "active": 1})
        if not b or b.get("active") is False or b.get("unit_id") != unit.id:
            raise HTTPException(400, "Este barbeiro não está mais disponível: cancele e faça um novo agendamento.")
    main_id = appt.get("service_id") or ((appt.get("items") or [{}])[0]).get("id")
    extra_ids = [i.get("id") for i in appt.get("items") or [] if i.get("id") and i.get("id") != main_id]
    # o próprio horário antigo não pode atrapalhar a conferência do novo
    r = await db.appointments.update_one({"id": aid, "status": "confirmed"}, {"$set": {"status": "cancelled", "reagendando": True}})
    if not r.modified_count: raise HTTPException(409, "Tente de novo")
    try:
        avail = await availability(main_id, data.date, barber_id or None, ",".join(extra_ids), unit.id)
        if data.time not in (avail.get("slots") or []):
            raise HTTPException(409, "Horário indisponível. Escolha outro horário.")
        block = await _plan_interval_block(user["id"], data.date, ignore_appt=aid)
        if block: raise HTTPException(400, block)
        if any(i.get("included") for i in appt.get("items") or []):   # o "incluso no plano" só vale nos dias do plano
            block = await _bloqueio_dia_plano(user["id"], data.date)
            if block: raise HTTPException(400, block)
    except Exception:
        await db.appointments.update_one({"id": aid, "reagendando": True},
                                         {"$set": {"status": "confirmed"}, "$unset": {"reagendando": ""}})
        raise
    antes = {"date": appt.get("date"), "time": appt.get("time"), "at": now_iso()}
    await db.appointments.update_one({"id": aid}, {
        "$set": {"status": "confirmed", "date": data.date, "time": data.time, "rescheduled_from": antes,
                 "rescheduled_at": now_iso(), "rescheduled_by": "cliente"},
        "$unset": {"reagendando": "", "reminder_sent": "", "reminded_at": "", "presenca_email_at": "", "wa_lembrete_at": "",
                   "queue_id": "", "checked_in_at": "", "checked_in_by": "", "presenca_via": ""},
        "$push": {"reschedules": antes}})
    if estava_na_fila:   # tinha confirmado a presença: sai da fila (o novo horário pede nova confirmação)
        await _sair_da_fila_do_agendamento(aid)
    novo = await db.appointments.find_one({"id": aid}, {"_id": 0})
    _wa_background(_wa_confirmacao(novo))
    try:
        html = booking_email_html(user["name"], novo.get("service_name"), novo.get("barber_name") or SEM_BARBEIRO,
                                  unit.name, data.date, data.time, float(novo.get("service_price") or 0))
        await send_email(to=user["email"], subject=f"Seu horário na {T.EMAIL_FROM_NAME} foi remarcado", html=html)
    except Exception as e:
        logger.warning(f"email remarcação: {e}")
    return novo


# ---------------- Queue (fila walk-in) ----------------
async def _queue_items(client: dict, service: dict, extra_ids: List[str]) -> tuple:
    """Serviço principal + adicionais -> (itens, nome, duração). Preço e 'sem custo' calculados para o cliente."""
    svcs = [service]
    ids = [x for x in extra_ids or [] if x]
    if ids:
        found = {x["id"]: x for x in await db.services.find({"id": {"$in": ids}}, {"_id": 0}).to_list(50)}
        if any(i not in found for i in ids): raise HTTPException(400, "Serviço adicional inválido")
        svcs += [found[i] for i in ids]
    items = []
    for sv in svcs:
        price, inc = await price_for(client, sv)
        items.append({"id": sv["id"], "name": sv["name"], "price": price,
                      "list_price": float(sv.get("price") or 0), "included": inc})
    name = ", ".join(i["name"] for i in items)
    dur = sum(int(sv.get("duration_min") or 30) for sv in svcs)
    return items, name, dur
T.PLAN_DIAS_POR_SEMANA = 2   # cliente de plano em dia: até 2 dias de atendimento por semana (segunda a domingo)


async def _plan_interval_block(user_id: Optional[str], day_iso: Optional[str] = None,
                               ignore_appt: Optional[str] = None) -> Optional[str]:
    """Cliente de plano (em dia) usa o plano em até 2 dias por semana (segunda a domingo), somando agendamento,
    fila e balcão. Quem não tem plano (ou está com o plano atrasado) não tem limite.
    Devolve a mensagem de bloqueio, ou None se pode atender."""
    info = await _plan_info(user_id)
    if not info or info.get("status") != "regular": return None
    try: d = date_cls.fromisoformat((day_iso or "")[:10])
    except Exception: d = today_local()
    ini = d - timedelta(days=d.weekday())          # segunda-feira
    fim = ini + timedelta(days=6)                    # domingo
    lo, hi = ini.isoformat(), fim.isoformat()
    dias = set()
    for a in await db.appointments.find({"user_id": user_id, "status": {"$in": ["confirmed", "completed"]},
                                         "date": {"$gte": lo, "$lte": hi}}, {"_id": 0, "id": 1, "date": 1}).to_list(100):
        if a.get("id") != ignore_appt: dias.add(a.get("date"))
    for q in await db.queue.find({"user_id": user_id, "status": {"$in": ["waiting", "in_service", "done"]},
                                  "joined_at": {"$gte": lo}}, {"_id": 0}).to_list(200):
        if ignore_appt and q.get("appointment_id") == ignore_appt: continue
        dias.add((q.get("date") or q.get("joined_at") or "")[:10])
    for c in await db.comandas.find({"user_id": user_id, "status": {"$in": ["open", "awaiting_payment", "paid"]},
                                     "date": {"$gte": lo, "$lte": hi}}, {"_id": 0, "date": 1, "ref_id": 1}).to_list(100):
        if ignore_appt and c.get("ref_id") == ignore_appt: continue
        dias.add(c.get("date") or "")
    usados = sorted(x for x in dias if x and lo <= x <= hi and x != d.isoformat())
    if len(usados) < T.PLAN_DIAS_POR_SEMANA: return None
    br = lambda iso: f"{iso[8:10]}/{iso[5:7]}"
    prox = (fim + timedelta(days=1)).strftime("%d/%m")
    return (f"Cliente de plano: o plano vale para até {T.PLAN_DIAS_POR_SEMANA} dias por semana (de segunda a domingo). "
            f"Nesta semana já foi usado em {' e '.join(br(x) for x in usados)}. Pode voltar a partir de {prox} (segunda-feira).")


T.TOLERANCIA_CHEGADA_MIN = 15          # passou disso sem confirmar a chegada, o agendamento é cancelado
TOLERANCIA_DESDE = "2026-11-06"


def _appt_dt(a: dict):
    try: return datetime.fromisoformat(f"{a['date']}T{a.get('time') or '00:00'}").replace(tzinfo=_TZ)
    except Exception: return None


async def _cancelar_nao_compareceu() -> int:
    """Agendamento sem chegada confirmada até 15 min depois do horário é cancelado (o cliente só pela fila)."""
    agora = datetime.now(_TZ)
    n = 0
    for a in await db.appointments.find({"status": "confirmed", "date": {"$gte": TOLERANCIA_DESDE, "$lte": agora.date().isoformat()},
                                         "queue_id": {"$exists": False}, "comanda_id": {"$exists": False}},
                                        {"_id": 0}).to_list(500):
        dt = _appt_dt(a)
        if not dt or agora < dt + timedelta(minutes=T.TOLERANCIA_CHEGADA_MIN): continue
        r = await db.appointments.update_one(
            {"id": a["id"], "status": "confirmed", "queue_id": {"$exists": False}, "comanda_id": {"$exists": False}},
            {"$set": {"status": "cancelled", "cancel_reason": "nao_compareceu", "cancelled_at": now_iso()}})
        if r.modified_count:
            n += 1
            await audit(None, "agendamento_cancelado_atraso", {
                "target": a.get("user_name"), "agendamento": a["id"], "horario": f"{a.get('date')} {a.get('time')}",
                "barbeiro": a.get("barber_name"), "pago_online": bool(a.get("paid") and float(a.get("service_price") or 0) > 0)})
            await _avisar_agendamento(a, "cancelado", f"seu agendamento foi cancelado porque a chegada não foi confirmada até "
                                                      f"{T.TOLERANCIA_CHEGADA_MIN} minutos depois do horário. Você ainda pode ser atendido pela fila.")
    return n


async def _tolerancia_loop():
    import asyncio
    await asyncio.sleep(45)
    while True:
        await _for_each_shop(_cancelar_nao_compareceu, "tolerância de chegada")
        await _for_each_shop(_enviar_emails_presenca, "e-mail de confirmação de presença")
        await _for_each_shop(_wa_lembretes, "lembrete no WhatsApp")
        await _for_each_shop(_limpar_fila_orfa, "fila de agendamento alterado")
        await asyncio.sleep(60)


# ---------------- Confirmação de presença pelo próprio cliente ----------------
# O cliente confirma pelo link (e-mail automático ou WhatsApp enviado pela equipe) ou em "Meus agendamentos".
# O link abre PRESENCA_ABRE_MIN antes do horário (para ninguém entrar na fila horas antes e passar na frente)
# e fecha no fim da tolerância; sem confirmação, o agendamento é cancelado como antes.
PRESENCA_ABRE_MIN = 30


async def _presenca_token(appt: dict) -> str:
    tok = appt.get("presenca_token")
    if not tok:
        await db.appointments.update_one({"id": appt["id"], "presenca_token": {"$exists": False}},
                                         {"$set": {"presenca_token": secrets.token_urlsafe(16)}})
        tok = ((await db.appointments.find_one({"id": appt["id"]}, {"_id": 0, "presenca_token": 1})) or {}).get("presenca_token")
        appt["presenca_token"] = tok
    return tok


def _presenca_estado(appt: dict, agora: Optional[datetime] = None) -> dict:
    """aberta (pode confirmar) · cedo · confirmada · em_atendimento · passou · cancelada · concluida"""
    dt = _appt_dt(appt)
    abre = dt - timedelta(minutes=PRESENCA_ABRE_MIN) if dt else None
    fecha = dt + timedelta(minutes=T.TOLERANCIA_CHEGADA_MIN) if dt else None
    st = appt.get("status")
    if st == "completed": e = "concluida"
    elif st != "confirmed": e = "passou" if appt.get("cancel_reason") == "nao_compareceu" else "cancelada"
    elif appt.get("comanda_id"): e = "em_atendimento"
    elif appt.get("queue_id") or appt.get("checked_in_at"): e = "confirmada"
    elif not dt: e = "cancelada"
    else:
        agora = agora or datetime.now(_TZ)
        e = "cedo" if agora < abre else ("passou" if agora > fecha else "aberta")
    return {"estado": e, "abre_as": abre.strftime("%H:%M") if abre else None, "abre_em": abre.isoformat() if abre else None,
            "fecha_as": fecha.strftime("%H:%M") if fecha else None, "abre_min": PRESENCA_ABRE_MIN, "tolerancia_min": T.TOLERANCIA_CHEGADA_MIN}


def _presenca_link(token: str, origin: Optional[str] = None) -> str:
    return f"{_reset_origin(origin) if origin else T.SITE_URL}/presenca/{token}"


def _presenca_publica(appt: dict) -> dict:
    unit = T.UNIT_INDEX.get(appt.get("unit_id"))
    return {"nome": first_name(appt.get("user_name") or ""), "servico": appt.get("service_name"),
            "barbeiro": appt.get("barber_name"), "unidade": appt.get("unit_name") or (unit.name if unit else ""),
            "endereco": getattr(unit, "address", None) if unit else None,
            "data": appt.get("date"), "horario": appt.get("time"), **_presenca_estado(appt)}


async def _presenca_confirmar(appt: dict, via: str) -> dict:
    est = _presenca_estado(appt)
    e = est["estado"]
    if e in ("confirmada", "em_atendimento"): return {"ok": True, **_presenca_publica(appt)}
    if e == "cedo":
        raise HTTPException(400, f"A confirmação abre às {est['abre_as']} ({PRESENCA_ABRE_MIN} minutos antes do horário). "
                                 "Volte um pouco mais perto da hora.")
    if e == "passou":
        raise HTTPException(400, f"Passou o prazo para confirmar ({T.TOLERANCIA_CHEGADA_MIN} minutos depois do horário). "
                                 "Você ainda pode ser atendido pela fila.")
    if e != "aberta": raise HTTPException(400, "Este agendamento não está mais ativo.")
    await _checkin_core(appt, None, None, via)
    novo = await db.appointments.find_one({"id": appt["id"]}, {"_id": 0}) or appt
    return {"ok": True, **_presenca_publica(novo)}


async def _appt_por_token(token: str) -> dict:
    appt = await db.appointments.find_one({"presenca_token": token}, {"_id": 0}) if len(token or "") >= 16 else None
    if not appt: raise HTTPException(404, "Link de confirmação inválido. Peça um novo link à barbearia.")
    return appt


@api.get("/presenca/{token}")
async def presenca_ver(token: str):
    return _presenca_publica(await _appt_por_token(token))


@api.post("/presenca/{token}")
async def presenca_confirmar_link(token: str):
    """Público (link do e-mail/WhatsApp): o próprio cliente confirma a presença e entra na fila."""
    return await _presenca_confirmar(await _appt_por_token(token), "link")


@api.post("/appointments/{aid}/confirmar-presenca")
async def presenca_confirmar_site(aid: str, user: dict = Depends(get_current_user)):
    """Cliente logado confirma a presença em Meus agendamentos."""
    appt = await db.appointments.find_one({"id": aid}, {"_id": 0})
    if not appt: raise HTTPException(404, "Agendamento não encontrado")
    if appt.get("user_id") != user["id"]: raise HTTPException(403, "Só o próprio cliente confirma a presença")
    return await _presenca_confirmar(appt, "site")


PRESENCA_WA_TEXTO = ("Olá, {nome}! Seu horário na {marca} é {quando} às {hora}{barbeiro}, unidade {unidade}.\n\n"
                     "Quando estiver chegando, confirme sua presença por este link (ele abre {abre} minutos antes do horário):\n"
                     "{link}\n\nAo confirmar, você entra na fila com prioridade de agendamento. "
                     "Sem confirmação até {tol} minutos depois do horário, o agendamento é cancelado.")


@api.get("/appointments/{aid}/presenca-link")
async def presenca_link_equipe(aid: str, origin: Optional[str] = None, user: dict = Depends(require_staff)):
    """Equipe: mensagem pronta (com o link de confirmação) para enviar ao cliente pelo WhatsApp."""
    appt = await db.appointments.find_one({"id": aid}, {"_id": 0})
    if not appt: raise HTTPException(404, "Agendamento não encontrado")
    check_unit(user, appt.get("unit_id"))
    if user.get("role") == "barbeiro":
        meu = await db.barbers.find_one({"user_id": user["id"]}, {"_id": 0, "id": 1})
        if not meu or (appt.get("barber_id") and appt.get("barber_id") != meu["id"]):
            raise HTTPException(403, "Este agendamento é de outro barbeiro")
    if appt.get("status") != "confirmed": raise HTTPException(400, "Este agendamento não está ativo")
    link = _presenca_link(await _presenca_token(appt), origin)
    hoje = today_local()
    d = appt.get("date") or ""
    quando = ("hoje" if d == hoje.isoformat() else "amanhã" if d == (hoje + timedelta(days=1)).isoformat()
              else f"no dia {d[8:10]}/{d[5:7]}")
    msg = PRESENCA_WA_TEXTO.format(nome=first_name(appt.get("user_name") or ""), marca=T.EMAIL_FROM_NAME, quando=quando,
                                   hora=appt.get("time"), barbeiro=f" com {appt['barber_name']}" if appt.get("barber_name") else "",
                                   unidade=appt.get("unit_name") or "", abre=PRESENCA_ABRE_MIN, tol=T.TOLERANCIA_CHEGADA_MIN, link=link)
    phone = appt.get("user_phone") or ((await db.users.find_one({"id": appt.get("user_id")}, {"_id": 0, "phone": 1})) or {}).get("phone")
    num = _wa_number(phone)
    await db.appointments.update_one({"id": aid}, {"$set": {"presenca_wa_at": now_iso()}, "$inc": {"presenca_wa_count": 1}})
    return {"link": link, "message": msg, "phone": phone, "wa_url": f"https://wa.me/{num}?text={quote(msg)}" if num else None,
            **_presenca_estado(appt)}


async def _enviar_emails_presenca() -> int:
    """E-mail automático: quando a confirmação abre, o cliente recebe o botão para confirmar a presença (uma vez)."""
    agora = datetime.now(_TZ)
    n = 0
    for a in await db.appointments.find({"status": "confirmed", "date": agora.date().isoformat(),
                                         "queue_id": {"$exists": False}, "comanda_id": {"$exists": False},
                                         "presenca_email_at": {"$exists": False}}, {"_id": 0}).to_list(500):
        if _presenca_estado(a, agora)["estado"] != "aberta": continue
        r = await db.appointments.update_one({"id": a["id"], "presenca_email_at": {"$exists": False}},
                                             {"$set": {"presenca_email_at": now_iso()}})
        if not r.modified_count or not _email_real(a.get("user_email")): continue
        try:
            link = _presenca_link(await _presenca_token(a))
            html = _email_aviso_html(
                "Confirme sua presença",
                f"seu horário é hoje às {a.get('time')}. Quando estiver chegando, confirme sua presença pelo botão abaixo: "
                "você entra na fila com prioridade de agendamento.", a, botao=("Confirmar presença", link),
                rodape=f"Sem confirmação até {T.TOLERANCIA_CHEGADA_MIN} minutos depois do horário, o agendamento é cancelado.")
            await send_email(to=a["user_email"], subject=f"Confirme sua presença: hoje às {a.get('time')}", html=html,
                             kind="presenca")
            n += 1
        except Exception as e:
            logger.warning(f"email presença: {e}")
    return n


async def _limpar_fila_orfa() -> int:
    """Quem está aguardando na fila por um agendamento que foi cancelado ou remarcado sai da fila (sem duplicar)."""
    n = 0
    for x in await db.queue.find({"status": "waiting", "appointment_id": {"$nin": [None, ""]}}, {"_id": 0}).to_list(500):
        a = await db.appointments.find_one({"id": x["appointment_id"]}, {"_id": 0, "status": 1, "date": 1, "queue_id": 1,
                                                                          "reagendando": 1})
        if a and a.get("reagendando"): continue
        orfa = (not a or a.get("status") == "cancelled" or (x.get("date") and a.get("date") != x.get("date"))
                or (a.get("queue_id") and a.get("queue_id") != x["id"]))
        if not orfa: continue
        r = await db.queue.update_one({"id": x["id"], "status": "waiting"},
                                      {"$set": {"status": "left", "done_at": now_iso(), "saiu_por": "agendamento_alterado"}})
        if not r.modified_count: continue
        await _liberar_senha(x)
        if a and a.get("queue_id") == x["id"]:
            await db.appointments.update_one({"id": x["appointment_id"]},
                                             {"$unset": {"queue_id": "", "checked_in_at": "", "checked_in_by": "", "presenca_via": ""}})
        await audit(None, "fila_agendamento_alterado", {"target": x.get("user_name"), "senha": x.get("senha"),
                                                        "agendamento": x["appointment_id"]})
        n += 1
    return n


async def _sair_da_fila_do_agendamento(aid: str) -> None:
    """Remarcou ou cancelou depois de confirmar a presença: sai da fila e o número do dia é liberado."""
    for x in await db.queue.find({"appointment_id": aid, "status": "waiting"}, {"_id": 0}).to_list(10):
        r = await db.queue.update_one({"id": x["id"], "status": "waiting"},
                                      {"$set": {"status": "left", "done_at": now_iso(), "saiu_por": "agendamento_alterado"}})
        if r.modified_count: await _liberar_senha(x)


async def _agendamento_em_atendimento(aid: str) -> bool:
    return bool(await db.queue.find_one({"appointment_id": aid, "status": "in_service"}, {"_id": 1}))


class CheckinIn(BaseModel):
    barber_id: Optional[str] = None   # obrigatório quando o cliente agendou com "qualquer barbeiro"


@api.post("/appointments/{aid}/checkin")
async def appointment_checkin(aid: str, data: Optional[CheckinIn] = None, user: dict = Depends(require_staff)):
    """Recepção: 'Confirmar presença'. O cliente agendado vai direto para a cadeira do barbeiro
    (fila, como aguardando atendimento). O barbeiro chama/adianta e abre a Comanda Agendamento."""
    appt = await db.appointments.find_one({"id": aid}, {"_id": 0})
    if not appt: raise HTTPException(404, "Agendamento não encontrado")
    check_unit(user, appt.get("unit_id"))
    meu = None
    if user.get("role") == "barbeiro":   # barbeiro confirma a presença de quem agendou com ele (ou com "qualquer barbeiro")
        meu = await db.barbers.find_one({"user_id": user["id"]}, {"_id": 0})
        if not meu or (appt.get("barber_id") and appt.get("barber_id") != meu["id"]):
            raise HTTPException(403, "Este agendamento é de outro barbeiro")
    return await _checkin_core(appt, user, data.barber_id if data else None, "equipe", meu)


async def _checkin_core(appt: dict, user: Optional[dict], barber_id: Optional[str], via: str, meu: Optional[dict] = None) -> dict:
    """Coloca o agendado na fila com a tag de agendamento: pela equipe ou pelo próprio cliente (link/site)."""
    aid = appt["id"]
    if appt.get("status") != "confirmed": raise HTTPException(400, "Este agendamento não está confirmado")
    dt = _appt_dt(appt)
    if (dt and not appt.get("queue_id") and (appt.get("date") or "") >= TOLERANCIA_DESDE
            and datetime.now(_TZ) > dt + timedelta(minutes=T.TOLERANCIA_CHEGADA_MIN)):
        await db.appointments.update_one({"id": aid, "status": "confirmed"}, {"$set": {
            "status": "cancelled", "cancel_reason": "nao_compareceu", "cancelled_at": now_iso()}})
        await _avisar_agendamento(appt, "cancelado", f"seu agendamento foi cancelado porque a chegada não foi confirmada até "
                                                     f"{T.TOLERANCIA_CHEGADA_MIN} minutos depois do horário. Você ainda pode ser atendido pela fila.")
        raise HTTPException(400, f"Passou a tolerância de {T.TOLERANCIA_CHEGADA_MIN} minutos do horário ({appt.get('time')}): "
                                 "o agendamento foi cancelado. O cliente pode entrar na fila.")
    if appt.get("comanda_id"): raise HTTPException(400, "Este cliente já está em atendimento")
    today = today_local().isoformat()
    if appt.get("date") != today: raise HTTPException(400, "A presença só pode ser confirmada no dia do agendamento")
    if appt.get("queue_id"):
        q = await db.queue.find_one({"id": appt["queue_id"], "status": {"$in": ["waiting", "in_service"]}}, {"_id": 0})
        if q: return q
    exists = await db.queue.find_one({"user_id": appt["user_id"], "status": {"$in": ["waiting", "in_service"]}}, {"_id": 0})
    if exists: raise HTTPException(409, f"{appt.get('user_name')} já está na fila ({exists.get('unit_name')})")
    # agendou com "qualquer barbeiro": a equipe escolhe agora; o cliente confirmando pelo link entra sem barbeiro
    # (quem chamar na fila atende)
    if not appt.get("barber_id") and (via == "equipe" or barber_id):
        escolhido = meu if meu else (await db.barbers.find_one({"id": barber_id or "-"}, {"_id": 0}))
        if not escolhido: raise HTTPException(400, "Este cliente agendou sem barbeiro: escolha quem vai atender")
        if escolhido.get("unit_id") != appt.get("unit_id"): raise HTTPException(400, "Este barbeiro é de outra unidade")
        await db.appointments.update_one({"id": aid}, {"$set": {"barber_id": escolhido["id"], "barber_name": escolhido["name"]}})
        appt.update({"barber_id": escolhido["id"], "barber_name": escolhido["name"]})
    unit = T.UNIT_INDEX.get(appt.get("unit_id"))
    items = appt.get("items") or [{"id": appt.get("service_id"), "name": appt.get("service_name"),
                                   "price": float(appt.get("service_price") or 0),
                                   "list_price": float(appt.get("service_price") or 0), "included": False}]
    entry = QueueEntry(
        unit_id=appt["unit_id"], unit_name=unit.name if unit else (appt.get("unit_name") or ""),
        user_id=appt["user_id"], user_name=appt.get("user_name") or "", user_phone=appt.get("user_phone"),
        service_id=appt.get("service_id") or "", service_name=appt.get("service_name") or "",
        service_duration=int(appt.get("service_duration") or 30), items=items,
        barber_id=appt.get("barber_id"), barber_name=appt.get("barber_name")).model_dump()
    entry.update({"source": "agendamento", "appointment_id": aid, "appt_time": appt.get("time"), "date": today,
                  "presenca_via": via})
    await db.queue.insert_one(entry); entry.pop("_id", None)
    await db.appointments.update_one({"id": aid}, {"$set": {"checked_in_at": now_iso(), "queue_id": entry["id"],
                                                            "checked_in_by": (user or {}).get("id") or "cliente",
                                                            "presenca_via": via}})
    await audit(user, "confirmar_presenca", {"target": appt.get("user_name"), "agendamento": aid, "via": via,
                                             "horario": appt.get("time"), "barbeiro": appt.get("barber_name")})
    await _avisar_agendamento(appt, "confirmado", "sua chegada foi confirmada! Você já está na fila e será chamado em instantes.")
    return entry


@api.post("/queue/{qid}/recall")
async def queue_recall(qid: str, user: dict = Depends(require_staff)):
    """'Chamar de novo': a TV da unidade repete o alerta e o nome do cliente."""
    e = await db.queue.find_one({"id": qid}, {"_id": 0})
    if not e: raise HTTPException(404, "Entrada não encontrada")
    check_unit(user, e.get("unit_id"))
    if e.get("status") != "in_service":
        raise HTTPException(400, "Só dá para chamar de novo quem já foi chamado (em atendimento)")
    await db.queue.update_one({"id": qid}, {"$set": {"recalled_at": now_iso()}})
    return {"ok": True}


@api.post("/queue/{qid}/advance")
async def queue_advance(qid: str, user: dict = Depends(require_staff)):
    """Adiantar: passa o cliente para o primeiro lugar de quem aguarda na unidade."""
    entry = await db.queue.find_one({"id": qid}, {"_id": 0})
    if not entry: raise HTTPException(404, "Entrada não encontrada")
    check_unit(user, entry.get("unit_id"))
    if entry.get("status") != "waiting": raise HTTPException(400, "Este cliente não está aguardando")
    if not entry.get("appointment_id"):  # só quem veio de agendamento; quem entrou na fila segue a ordem
        raise HTTPException(400, "Só dá para adiantar cliente que veio de agendamento")
    first = await db.queue.find_one({"unit_id": entry["unit_id"], "status": "waiting"}, {"_id": 0}, sort=[("joined_at", 1)])
    if first and first["id"] != entry["id"]:
        try:
            ft = datetime.fromisoformat(first["joined_at"])
            new_at = (ft - timedelta(seconds=1)).isoformat()
        except Exception:
            new_at = "0000"
        await db.queue.update_one({"id": qid}, {"$set": {"joined_at": new_at, "advanced": True,
                                                         "arrived_at": entry.get("arrived_at") or entry.get("joined_at")}})
    return {"ok": True}


@api.post("/queue/join")
async def queue_join(data: QueueJoinIn, user: dict = Depends(get_current_user)):
    await ensure_not_overdue(user)
    unit = T.UNIT_INDEX.get(data.unit_id)
    service = await db.services.find_one({"id": data.service_id}, {"_id": 0})
    if not unit or not service: raise HTTPException(404, "Unidade/serviço inválido")
    barber = None
    if data.barber_id:
        barber = await db.barbers.find_one({"id": data.barber_id, "unit_id": unit.id}, {"_id": 0})
        if not barber: raise HTTPException(400, "Barbeiro inválido para a unidade")
        fora = await _barbeiro_fora_hoje(barber)
        if fora: raise HTTPException(400, fora)
    # Prevent duplicate active entries
    exists = await db.queue.find_one({"user_id": user["id"], "unit_id": unit.id,
                                      "status": {"$in": ["waiting", "in_service"]}})
    if exists: raise HTTPException(409, "Você já está na fila")
    block = await _plan_interval_block(user["id"], today_local().isoformat())
    if block: raise HTTPException(400, block)
    items, sname, sdur = await _queue_items(user, service, data.extra_ids)
    entry = QueueEntry(
        unit_id=unit.id, unit_name=unit.name, user_id=user["id"], user_name=user["name"],
        user_phone=user.get("phone"), service_id=service["id"], service_name=sname,
        service_duration=sdur, items=items,
        barber_id=barber["id"] if barber else None,
        barber_name=barber["name"] if barber else None).model_dump()
    await db.queue.insert_one(entry); entry.pop("_id", None)
    return entry


class QueueWalkinIn(BaseModel):
    name: str
    cpf: Optional[str] = ""
    sem_cpf: bool = False   # cliente sem CPF (ex.: menor de idade): identifica por nome + telefone
    service_id: str
    extra_ids: List[str] = []
    barber_id: Optional[str] = None
    unit_id: Optional[str] = None
    phone: Optional[str] = None


def _cpf_fmt(cpf: str) -> str:
    d = re.sub(r"\D", "", cpf or "")
    return f"{d[:3]}.{d[3:6]}.{d[6:9]}-{d[9:]}"


@api.post("/queue/walkin")
async def queue_walkin(data: QueueWalkinIn, user: dict = Depends(require_staff)):
    """Lançamento avulso na fila (balcão): só nome e CPF. Barbeiro lança para si; recepção escolhe o barbeiro."""
    role = user.get("role")
    if role == "barbeiro":
        barber = await _my_barber(user)
        unit_id = barber["unit_id"]
    else:
        unit_id = user.get("unit_id") if role == "recepcionista" else data.unit_id
        if not unit_id: raise HTTPException(400, "Escolha a unidade")
        barber = None
        if data.barber_id:
            barber = await db.barbers.find_one({"id": data.barber_id, "unit_id": unit_id}, {"_id": 0})
            if not barber: raise HTTPException(400, "Barbeiro inválido para a unidade")
            fora = await _barbeiro_fora_hoje(barber)
            if fora: raise HTTPException(400, fora)
    unit = T.UNIT_INDEX.get(unit_id)
    service = await db.services.find_one({"id": data.service_id}, {"_id": 0})
    if not unit or not service: raise HTTPException(404, "Unidade/serviço inválido")
    name = nome_proprio(data.name)
    if len(name) < 2: raise HTTPException(400, "Informe o nome do cliente")
    d = re.sub(r"\D", "", data.cpf or "")
    sem_cpf = bool(data.sem_cpf and not d)
    if not sem_cpf and not cpf_valido(data.cpf): raise HTTPException(400, "CPF inválido (se o cliente não tiver CPF, marque \"Não possui CPF\")")
    ph = re.sub(r"\D", "", data.phone or "")
    if ph.startswith("55") and len(ph) > 11: ph = ph[2:]
    if len(ph) not in (10, 11): raise HTTPException(400, "Informe o telefone (WhatsApp) com DDD")
    phone_fmt = f"({ph[:2]}) {ph[2:-4]}-{ph[-4:]}"
    data.phone = phone_fmt
    if sem_cpf:
        cpf_fmt = None
        client = await db.users.find_one({"sem_cpf": True, "phone": phone_fmt, "name": name, "role": "cliente"}, {"_id": 0})
    else:
        cpf_fmt = _cpf_fmt(d)
        client = await db.users.find_one({"cpf": {"$in": [cpf_fmt, d]}}, {"_id": 0})
    novo = False
    if client and not client.get("phone"):
        await db.users.update_one({"id": client["id"]}, {"$set": {"phone": phone_fmt}}); client["phone"] = phone_fmt
    if not client:
        uid = str(uuid.uuid4())
        fic = await _novo_cpf_ficticio() if sem_cpf else None
        client = {"id": uid, "email": f"avulso.{(fic or d).lower()}@{CLIENT_EMAIL_DOMAIN}", "role": "cliente", "name": name,
                  "cpf": cpf_fmt, "phone": (data.phone or "").strip() or None,
                  "password_hash": hash_password(secrets.token_urlsafe(12)), "must_change_password": True,
                  "registered_at": today_local().isoformat(), "created_at": now_iso(), "source": "avulso"}
        if sem_cpf: client.update({"sem_cpf": True, "cpf_ficticio": fic})
        await db.users.insert_one(client); client.pop("_id", None); novo = True
    exists = await db.queue.find_one({"user_id": client["id"], "status": {"$in": ["waiting", "in_service"]}}, {"_id": 0})
    if exists: raise HTTPException(409, f"{client['name']} já está na fila ({exists.get('unit_name')})")
    if not novo:
        block = await _plan_interval_block(client["id"], today_local().isoformat())
        if block: raise HTTPException(400, f"{client['name']}: {block}")
    items, sname, sdur = await _queue_items(client, service, data.extra_ids)
    entry = QueueEntry(
        unit_id=unit.id, unit_name=unit.name, user_id=client["id"], user_name=client["name"],
        user_phone=phone_fmt, service_id=service["id"], service_name=sname,
        service_duration=sdur, items=items,
        barber_id=barber["id"] if barber else None,
        barber_name=barber["name"] if barber else None).model_dump()
    entry["source"] = "avulso"
    await db.queue.insert_one(entry); entry.pop("_id", None)
    await audit(user, "fila_avulso", {"target": client["name"], "cpf": cpf_fmt or client.get("cpf_ficticio"), "unidade": unit.name,
                                      "barbeiro": entry.get("barber_name"), "cliente_novo": novo})
    return {**entry, "cliente_novo": novo, "plan": await _plan_info(client["id"])}


@api.get("/queue/dia")
async def queue_do_dia(date: Optional[str] = None, unit_id: Optional[str] = None, user: dict = Depends(require_front)):
    """Todas as entradas da fila num dia (inclusive quem saiu), para conferência da numeração."""
    try:
        d = datetime.strptime(date, "%Y-%m-%d").date() if date else today_local()
    except ValueError:
        raise HTTPException(400, "Data inválida")
    ini = datetime.combine(d, time(0, 0), tzinfo=_TZ).astimezone(timezone.utc).isoformat()
    fim = datetime.combine(d + timedelta(days=1), time(0, 0), tzinfo=_TZ).astimezone(timezone.utc).isoformat()
    q = {"joined_at": {"$gte": ini, "$lt": fim}}
    u = unit_scope(user, unit_id)
    if u: q["unit_id"] = u
    return await db.queue.find(q, {"_id": 0}).sort("joined_at", 1).to_list(2000)


@api.get("/queue")
async def queue_list(unit_id: Optional[str] = None):
    """Fila pública: só o necessário para a tela (primeiro nome + inicial). Telefone, nome completo e valores
    ficam só em /queue/staff, para a equipe."""
    q = {"status": {"$in": ["waiting", "in_service"]}}
    if unit_id: q["unit_id"] = unit_id
    items = _fila_ordenada(await db.queue.find(q, {"_id": 0}).sort("joined_at", 1).to_list(500))
    def curto(n):
        p = (n or "").split()
        return f"{p[0]} {p[-1][0]}." if len(p) > 1 else (p[0] if p else "Cliente")
    return [{"id": x["id"], "unit_id": x.get("unit_id"), "status": x.get("status"), "senha": x.get("senha"),
             "user_name": curto(x.get("user_name")), "service_name": x.get("service_name"),
             "service_duration": x.get("service_duration"), "barber_id": x.get("barber_id"),
             "barber_name": x.get("barber_name"), "joined_at": x.get("joined_at"), "called_at": x.get("called_at"),
             "appointment_id": "1" if x.get("appointment_id") else None, "appt_time": x.get("appt_time"),
             "source": x.get("source")} for x in items]


# Ordem da fila: 0) quem a equipe adiantou; 1) agendados cujo horário chegou (ou está a até 30 min), do horário
# mais cedo para o mais tarde; 2) os demais por ordem de chegada (agendado confirmado muito antes entra pelo horário).
FILA_AGENDADO_PRIORIDADE_MIN = 30


def _fila_horario_utc(x: dict) -> Optional[str]:
    if not (x.get("appointment_id") and x.get("appt_time")): return None
    d = x.get("date") or (x.get("joined_at") or "")[:10]
    try:
        return datetime.fromisoformat(f"{d}T{x['appt_time']}").replace(tzinfo=_TZ).astimezone(timezone.utc).isoformat()
    except Exception:
        return None


def _fila_chave(x: dict, limite: str) -> tuple:
    if x.get("advanced"): return (0, x.get("joined_at") or "", 0)
    h = _fila_horario_utc(x)
    if h and h <= limite: return (1, h, x.get("senha") or 0)
    return (2, h or x.get("joined_at") or "", x.get("senha") or 0)


def _fila_ordenada(items: list) -> list:
    limite = (datetime.now(timezone.utc) + timedelta(minutes=FILA_AGENDADO_PRIORIDADE_MIN)).isoformat()
    return sorted(items, key=lambda x: _fila_chave(x, limite))


def _inicio_do_dia_utc() -> str:
    return datetime.combine(today_local(), time(0, 0), tzinfo=_TZ).astimezone(timezone.utc).isoformat()


async def _liberar_senha(entry: dict) -> None:
    """Cliente excluído da fila: o número dele sai e os seguintes descem (sem buraco). Ex.: excluiu o 1 e o 2,
    o próximo a entrar é o 1."""
    n = (entry or {}).get("senha")
    if not n or (entry.get("joined_at") or "") < _inicio_do_dia_utc(): return
    u = entry["unit_id"]
    r = await db.queue.update_one({"id": entry["id"], "senha": n}, {"$set": {"senha": None, "senha_liberada": n}})
    if not r.modified_count: return
    await db.queue.update_many({"unit_id": u, "joined_at": {"$gte": _inicio_do_dia_utc()}, "senha": {"$gt": n}},
                               {"$inc": {"senha": -1}})
    await db.counters.update_one({"id": f"fila:{u}:{today_local().isoformat()}", "n": {"$gt": 0}}, {"$inc": {"n": -1}})


async def _liberar_senhas_excluidas_hoje():
    """Ajusta a numeração de hoje: quem já foi excluído da fila devolve o número (uma vez por dia, ao publicar)."""
    hoje = today_local().isoformat()
    if not await _claim(f"senhas_excluidas_{hoje}"): return
    for x in await db.queue.find({"joined_at": {"$gte": _inicio_do_dia_utc()}, "status": "left", "senha": {"$gt": 0}},
                                 {"_id": 0}).sort("senha", -1).to_list(1000):
        await _liberar_senha(x)


async def _garantir_senhas(unit_id: str) -> None:
    """Número do dia na fila de cada unidade (1, 2, 3… na ordem de chegada). Não recomeça durante o dia:
    se 30 já foram atendidos, o próximo que chegar é o 31."""
    ini = _inicio_do_dia_utc()
    sem = await db.queue.find({"unit_id": unit_id, "joined_at": {"$gte": ini}, "senha": {"$exists": False},
                               "status": {"$ne": "left"}},
                              {"_id": 0, "id": 1, "joined_at": 1, "arrived_at": 1}).to_list(1000)
    if not sem: return
    sem.sort(key=lambda x: x.get("arrived_at") or x.get("joined_at") or "")
    chave = f"fila:{unit_id}:{today_local().isoformat()}"
    for x in sem:
        # reserva a entrada antes de pegar o número: duas telas ao mesmo tempo não "gastam" número (sem buraco)
        r = await db.queue.update_one({"id": x["id"], "senha": {"$exists": False}}, {"$set": {"senha": None}})
        if not r.modified_count: continue
        doc = await db.counters.find_one_and_update({"id": chave}, {"$inc": {"n": 1}}, upsert=True, return_document=True)
        await db.queue.update_one({"id": x["id"]}, {"$set": {"senha": int(doc["n"])}})


async def _fechar_buracos_senhas_hoje():
    """Corrige a numeração de hoje que pulou número (duas telas numerando ao mesmo tempo): 1, 2, 3… sem buraco."""
    hoje = today_local().isoformat()
    if not await _claim(f"senhas_sem_buraco_{hoje}"): return
    ini = _inicio_do_dia_utc()
    for unit_id in T.UNIT_INDEX:
        itens = await db.queue.find({"unit_id": unit_id, "joined_at": {"$gte": ini}, "senha": {"$exists": True}},
                                    {"_id": 0, "id": 1, "senha": 1, "joined_at": 1}).to_list(1000)
        itens.sort(key=lambda x: (x.get("senha") is None, x.get("senha") or 0, x.get("joined_at") or ""))
        for k, x in enumerate(itens, start=1):
            if x.get("senha") != k: await db.queue.update_one({"id": x["id"]}, {"$set": {"senha": k}})
        await db.counters.update_one({"id": f"fila:{unit_id}:{hoje}"}, {"$set": {"n": len(itens)}}, upsert=True)


# ----- Acesso TV (chamador da fila, um por unidade) -----
TV_SENHA_PADRAO = "66d96968f872571972cd8c4b0c6fbff3$abc11851b7f0c23311c0ad99609dd2bbd6c37f96916a2b69903edd7b971e47cb"


def _tv_hash(senha: str) -> str:
    salt = secrets.token_hex(16)
    return salt + "$" + _hashlib.pbkdf2_hmac("sha256", senha.encode(), salt.encode(), 200000).hex()


async def _tv_cfg() -> dict:
    return await db.settings.find_one({"id": "tv_acesso"}, {"_id": 0}) or {}


async def _tv_senha_ok(senha: str) -> bool:
    salt, _, dig = ((await _tv_cfg()).get("hash") or TV_SENHA_PADRAO).partition("$")
    calc = _hashlib.pbkdf2_hmac("sha256", (senha or "").encode(), salt.encode(), 200000).hex()
    return secrets.compare_digest(calc, dig)


class TvLoginIn(BaseModel):
    unit_id: str
    password: str


@api.post("/tv/login")
async def tv_login(data: TvLoginIn, request: Request):
    """Login da TV da unidade (senha única dos acessos TV). Devolve um acesso de 1 ano só para ver a fila."""
    import asyncio
    if data.unit_id not in T.UNIT_INDEX: raise HTTPException(400, "Unidade inválida")
    ip = _client_ip(request)
    _rl_check(f"tv:ip:{ip}", 10, 900, "Muitas tentativas de senha da TV. Aguarde 15 minutos.")
    if not await _tv_senha_ok(data.password):
        _rl_add(f"tv:ip:{ip}")
        await asyncio.sleep(1)
        raise HTTPException(401, "Senha incorreta")
    ver = int((await _tv_cfg()).get("ver") or 0)
    tok = jwt.encode({"tv": True, "unit_id": data.unit_id, "ver": ver,
                      "exp": datetime.now(timezone.utc) + timedelta(days=365)}, T.JWT_KEY, algorithm=JWT_ALGORITHM)
    return {"token": tok, "unit_id": data.unit_id, "unit_name": T.UNIT_INDEX[data.unit_id].name}


_PARTICULAS = {"da", "de", "do", "das", "dos", "e", "d'", "di", "del"}


def _nome_sobrenome(n: Optional[str]) -> str:
    """Primeiro e segundo nome (ex.: "Ítallo Vinícius Maciel" -> "Ítallo Vinícius"; "José da Silva" -> "José Silva")."""
    p = (n or "").split()
    if not p: return ""
    seg = next((x for x in p[1:] if x.lower() not in _PARTICULAS), None)
    return f"{p[0]} {seg}" if seg else p[0]


def _tv_nome(n: Optional[str]) -> str:
    p = (n or "").split()
    if not p: return ""
    return p[0] + (f" {p[-1][0]}." if len(p) > 1 else "")


async def _tv_unidade(request: Request) -> str:
    auth = request.headers.get("authorization") or ""
    tok = auth[7:] if auth.lower().startswith("bearer ") else ""
    try:
        p = jwt.decode(tok, T.JWT_KEY, algorithms=[JWT_ALGORITHM])
    except Exception:
        raise HTTPException(401, "Acesso da TV expirado: entre de novo")
    if not p.get("tv") or p.get("unit_id") not in T.UNIT_INDEX or int(p.get("ver") or 0) != int((await _tv_cfg()).get("ver") or 0):
        raise HTTPException(401, "Acesso da TV inválido: entre de novo")
    return p["unit_id"]


TV_VOZ = os.environ.get("TV_VOZ", "pt-BR-AntonioNeural")   # voz masculina em português (Microsoft Edge); feminina: pt-BR-FranciscaNeural
_VOZ_CACHE: dict = {}


class TvVozIn(BaseModel):
    texto: str


@api.post("/tv/voz")
async def tv_voz(data: TvVozIn, request: Request):
    """Gera o áudio (mp3) da chamada em português, para TVs cujo navegador não tem voz em português."""
    await _tv_unidade(request)
    texto = " ".join((data.texto or "").split())[:300]
    if not texto: raise HTTPException(400, "Texto vazio")
    audio = _VOZ_CACHE.get(texto)
    if audio is None:
        try:
            import edge_tts
            com = edge_tts.Communicate(texto, TV_VOZ, rate=os.environ.get("TV_VOZ_RITMO", "+0%"))
            buf = bytearray()
            async for ch in com.stream():
                if ch.get("type") == "audio": buf += ch["data"]
            audio = bytes(buf)
        except Exception as e:
            logger.warning(f"voz da TV: {e}")
            raise HTTPException(503, "Voz indisponível no momento")
        if not audio: raise HTTPException(503, "Voz indisponível no momento")
        if len(_VOZ_CACHE) > 300: _VOZ_CACHE.clear()
        _VOZ_CACHE[texto] = audio
    return Response(audio, media_type="audio/mpeg", headers={"Cache-Control": "no-store"})


@api.get("/tv/fila")
async def tv_fila(request: Request):
    """Fila do dia da unidade para a TV: só primeiro nome + inicial, barbeiro e número do dia."""
    auth = request.headers.get("authorization") or ""
    tok = auth[7:] if auth.lower().startswith("bearer ") else ""
    try:
        p = jwt.decode(tok, T.JWT_KEY, algorithms=[JWT_ALGORITHM])
    except Exception:
        raise HTTPException(401, "Acesso da TV expirado: entre de novo")
    if not p.get("tv") or p.get("unit_id") not in T.UNIT_INDEX or int(p.get("ver") or 0) != int((await _tv_cfg()).get("ver") or 0):
        raise HTTPException(401, "Acesso da TV inválido: entre de novo")
    u = p["unit_id"]
    await _garantir_senhas(u)
    itens = await db.queue.find({"unit_id": u, "joined_at": {"$gte": _inicio_do_dia_utc()}}, {"_id": 0}).to_list(1000)
    # horário agendado: guardado na fila ao confirmar a presença; os antigos buscam no agendamento
    falta = [x["appointment_id"] for x in itens if x.get("appointment_id") and not x.get("appt_time")]
    horas = {a["id"]: a.get("time") for a in await db.appointments.find({"id": {"$in": falta}}, {"_id": 0, "id": 1, "time": 1}).to_list(1000)} if falta else {}
    vis = lambda x: {"horario": (x.get("appt_time") or horas.get(x.get("appointment_id"))) if x.get("appointment_id") else None,
                     "id": x["id"], "senha": x.get("senha"), "nome": _nome_sobrenome(x.get("user_name")),
                     "origem": "Agendamento" if x.get("appointment_id") else "Fila", "status": x.get("status"),
                     "primeiro_nome": (x.get("user_name") or "").split(" ")[0], "barbeiro": x.get("barber_name") or "",
                     "nome_falado": _nome_sobrenome(x.get("user_name")), "barbeiro_falado": _nome_sobrenome(x.get("barber_name")),
                     "called_at": x.get("called_at"), "recalled_at": x.get("recalled_at"), "agendado": bool(x.get("appointment_id"))}
    em = sorted([x for x in itens if x.get("status") == "in_service"], key=lambda x: x.get("called_at") or "", reverse=True)
    ag = _fila_ordenada([x for x in itens if x.get("status") == "waiting"])
    return {"unit_id": u, "unit_name": T.UNIT_INDEX[u].name, "agora": now_iso(),
            "em_atendimento": [vis(x) for x in em], "aguardando": [vis(x) for x in ag],
            "atendidos": await db.comandas.count_documents({"unit_id": u, "date": today_local().isoformat(),
                                                            "status": {"$in": ["awaiting_payment", "paid"]}}),
            "senhas_concluidas": sum(1 for x in itens if x.get("status") in ("done", "closed")),
            "historico": [vis(x) for x in sorted([x for x in itens if x.get("called_at") and x.get("status") in ("in_service", "done", "closed")],
                                                 key=lambda x: x.get("recalled_at") or x.get("called_at") or "", reverse=True)[:20]]}


class TvSenhaIn(BaseModel):
    password: str


@api.post("/admin/tv/senha")
async def tv_trocar_senha(data: TvSenhaIn, master: dict = Depends(require_master)):
    """Troca a senha dos acessos TV. As TVs já conectadas precisam entrar de novo."""
    if len(data.password or "") < 6: raise HTTPException(400, "A senha precisa ter pelo menos 6 caracteres")
    ver = int((await _tv_cfg()).get("ver") or 0) + 1
    await db.settings.update_one({"id": "tv_acesso"}, {"$set": {"hash": _tv_hash(data.password), "ver": ver,
                                                                "updated_at": now_iso()}}, upsert=True)
    await audit(master, "trocar_senha_tv", {"target": "acessos TV"})
    return {"ok": True}


@api.get("/queue/staff")
async def queue_staff(unit_id: Optional[str] = None, user: dict = Depends(require_staff)):
    """Fila para a equipe: com o plano de cada cliente (popup 'Cliente optante de plano')."""
    if user.get("role") in ("recepcionista", "barbeiro"):
        unit_id = await _user_unit(user)
        if not unit_id: raise HTTPException(400, "Seu login não está ligado a uma unidade. Fale com o master.")
    for un in ([unit_id] if unit_id else list(T.UNIT_INDEX)):
        try: await _garantir_senhas(un)
        except Exception as e: logger.warning(f"senhas da fila: {e}")
    q = {"status": {"$in": ["waiting", "in_service"]}}
    if unit_id: q["unit_id"] = unit_id
    items = _fila_ordenada(await db.queue.find(q, {"_id": 0}).sort("joined_at", 1).to_list(500))
    return await _with_plan(items)


@api.get("/clients/lookup")
async def client_lookup(cpf: str, user: dict = Depends(require_staff)):
    """Busca rápida por CPF no lançamento avulso: nome, telefone, plano e serviços sem custo."""
    d = re.sub(r"\D", "", cpf or "")
    if len(d) != 11: raise HTTPException(400, "CPF incompleto")
    u = await db.users.find_one({"cpf": {"$in": [_cpf_fmt(d), d]}}, {"_id": 0, "password_hash": 0})
    if not u: return {"found": False}
    return {"found": True, "name": u.get("name"), "phone": u.get("phone"), "plan": await _plan_info(u["id"]),
            "services": _no_money(await _services_for(u), user)}


@api.get("/clients/{uid}/services")
async def client_services(uid: str, user: dict = Depends(require_staff)):
    """Leque de serviços do cliente: os do plano aparecem como 'sem custo'."""
    u = await db.users.find_one({"id": uid}, {"_id": 0, "password_hash": 0})
    if not u: raise HTTPException(404, "Cliente não encontrado")
    return {"plan": await _plan_info(uid), "services": _no_money(await _services_for(u), user)}


@api.get("/queue/mine")
async def queue_mine(user: dict = Depends(get_current_user)):
    item = await db.queue.find_one(
        {"user_id": user["id"], "status": {"$in": ["waiting", "in_service"]}},
        {"_id": 0})
    if not item: return {"in_queue": False}
    # compute position in own unit
    fila = _fila_ordenada(await db.queue.find({"unit_id": item["unit_id"], "status": "waiting"}, {"_id": 0}).to_list(500))
    ids = [x["id"] for x in fila]
    ahead = ids.index(item["id"]) if item["id"] in ids else 0
    position = ahead + (0 if item["status"] == "waiting" else 0) + 1
    eta_min = ahead * 25  # rough estimate per person
    return {"in_queue": True, "entry": item, "position": position, "eta_min": eta_min}


@api.post("/queue/{qid}/call")
async def queue_call(qid: str, data: Optional[QueueCallIn] = None, user: dict = Depends(require_staff)):
    """Marca o cliente como 'em atendimento' (com o barbeiro que vai atender)."""
    entry = await db.queue.find_one({"id": qid}, {"_id": 0})
    if not entry: raise HTTPException(404, "Entrada não encontrada")
    check_unit(user, entry.get("unit_id"))
    await _start_service(entry, data.barber_id if data else None, user)
    return {"ok": True}


async def _queue_price(entry: dict) -> tuple:
    """Total da fila (todos os serviços pedidos) e se tudo é do plano."""
    client = await db.users.find_one({"id": entry["user_id"]}, {"_id": 0}) or {}
    ids = [i["id"] for i in entry.get("items") or []] or [entry.get("service_id")]
    total, all_inc = 0.0, True
    for sid in ids:
        svc = await db.services.find_one({"id": sid}, {"_id": 0})
        if not svc: continue
        p, inc = await price_for(client, svc)
        total += p; all_inc = all_inc and inc
    return round(total, 2), all_inc


@api.post("/queue/{qid}/done")
async def queue_done(qid: str, data: Optional[ChargePayIn] = None, user: dict = Depends(require_staff)):
    """Encerra o atendimento da fila. Pagamento: pix/dinheiro/cartao agora, ou 'later' (fica pendente)."""
    entry = await db.queue.find_one({"id": qid}, {"_id": 0})
    if not entry: raise HTTPException(404, "Entrada não encontrada")
    check_unit(user, entry.get("unit_id"))
    if entry.get("comanda_id"):
        raise HTTPException(400, "Este atendimento está numa comanda: o barbeiro finaliza e a recepção recebe em Comandas.")
    if entry.get("appointment_id"):
        raise HTTPException(400, "Cliente de agendamento: o barbeiro inicia o atendimento (Comanda Agendamento) e a recepção recebe em Comandas.")
    price, included = await _queue_price(entry)
    method = (data.method if data else None) or "later"
    paid = price <= 0 or method != "later"
    upd = {"status": "done", "done_at": now_iso(), "date": today_local().isoformat(),
           "service_price": price, "included": included, "paid": paid,
           "payment_method": None if method == "later" else method,
           "payment_status": "free" if price <= 0 else ("paid" if paid else "pending")}
    await db.queue.update_one({"id": qid}, {"$set": upd})
    if paid and price > 0:
        await _book_charge_income("queue", {**entry, **upd})
    return {"ok": True, "price": price, "paid": paid}


@api.get("/queue/{qid}/price")
async def queue_price(qid: str, user: dict = Depends(require_staff)):
    """Valor a cobrar ao encerrar (serviço incluso no plano = 0)."""
    entry = await db.queue.find_one({"id": qid}, {"_id": 0})
    if not entry: raise HTTPException(404, "Entrada não encontrada")
    check_unit(user, entry.get("unit_id"))
    price, included = await _queue_price(entry)
    return {"price": price, "included": included, "service_name": entry.get("service_name"),
            "user_name": entry.get("user_name")}


@api.delete("/queue/{qid}")
async def queue_leave(qid: str, user: dict = Depends(get_current_user)):
    entry = await db.queue.find_one({"id": qid}, {"_id": 0})
    if not entry: raise HTTPException(404, "Entrada não encontrada")
    if entry["user_id"] != user["id"]:
        if user.get("role") not in ("admin", "master", "recepcionista", "barbeiro"):
            raise HTTPException(403, "Não autorizado")
        check_unit(user, entry.get("unit_id"))
    if entry.get("comanda_id"): raise HTTPException(400, "Este cliente já está em atendimento (comanda aberta)")
    await db.queue.update_one({"id": qid}, {"$set": {"status": "left"}})
    await _liberar_senha(entry)
    if entry.get("appointment_id"):
        await db.appointments.update_one({"id": entry["appointment_id"]},
                                         {"$unset": {"queue_id": "", "checked_in_at": "", "checked_in_by": ""}})
    return {"ok": True}


# ---------------- Payments / Plans ----------------
PLANS_CATALOG = [
    {"lookup_key": "plan_essencial_monthly", "name": "Essencial",
     "price_cents": 9900, "currency": "brl", "features":
     ["2 cortes por mês", "10% off em produtos", "Agendamento preferencial"]},
    {"lookup_key": "plan_premium_monthly", "name": "Premium",
     "price_cents": 16900, "currency": "brl", "features":
     ["4 cortes + 1 barba por mês", "15% off em produtos", "Prioridade na fila"]},
    {"lookup_key": "plan_vip_monthly", "name": "VIP",
     "price_cents": 26900, "currency": "brl", "features":
     ["Cortes & barbas ilimitados", "20% off em produtos", "Prioridade máxima na fila", "Reserva antecipada"]},
]


@api.post("/payments/checkout")
async def create_checkout(data: CheckoutIn, user: dict = Depends(get_current_user)):
    try:
        prices = stripe.Price.list(lookup_keys=[data.lookup_key], active=True, limit=1).data
    except Exception as e:
        logger.error(f"Stripe list price error: {e}")
        raise HTTPException(400, "Falha ao conectar ao provedor de pagamento")
    if not prices: raise HTTPException(404, f"Preço não encontrado: {data.lookup_key}")
    price = prices[0]
    try:
        session = stripe.checkout.Session.create(
            line_items=[{"price": price.id, "quantity": data.quantity}],
            mode="subscription" if price.recurring else "payment",
            success_url=f"{data.origin_url}/payment/success?session_id={{CHECKOUT_SESSION_ID}}",
            cancel_url=f"{data.origin_url}/payment/cancel",
            metadata={"user_id": user["id"], "lookup_key": data.lookup_key,
                      "appointment_id": data.appointment_id or ""},
            customer_email=user["email"],
        )
    except Exception as e:
        logger.error(f"Stripe create session: {e}")
        raise HTTPException(400, "Falha ao criar sessão de pagamento")
    await db.payment_transactions.insert_one({
        "session_id": session.id, "user_id": user["id"], "user_email": user["email"],
        "lookup_key": data.lookup_key,
        "appointment_id": data.appointment_id,
        "amount": (price.unit_amount or 0) * data.quantity / 100.0,
        "currency": price.currency, "mode": "subscription" if price.recurring else "payment",
        "status": "initiated", "payment_status": "pending",
        "created_at": now_iso(), "updated_at": now_iso(),
    })
    return {"checkout_url": session.url, "session_id": session.id}


@api.get("/payments/status/{session_id}")
async def payment_status(session_id: str):
    record = await db.payment_transactions.find_one({"session_id": session_id}, {"_id": 0})
    if not record: raise HTTPException(404, "Transação não encontrada")
    if record.get("payment_status") != "paid":
        try:
            s = stripe.checkout.Session.retrieve(session_id)
            if s.payment_status == "paid" or s.status == "complete":
                await db.payment_transactions.update_one(
                    {"session_id": session_id, "payment_status": {"$ne": "paid"}},
                    {"$set": {"status": "completed", "payment_status": "paid",
                              "stripe_subscription_id": s.subscription,
                              "stripe_payment_intent_id": s.payment_intent,
                              "updated_at": now_iso()}})
                await _on_payment_paid(session_id)
                record = await db.payment_transactions.find_one({"session_id": session_id}, {"_id": 0})
        except Exception:
            pass
    return {"session_id": record["session_id"], "status": record["status"],
            "payment_status": record["payment_status"], "amount": record.get("amount"),
            "lookup_key": record.get("lookup_key"), "mode": record.get("mode")}


async def _on_payment_paid(session_id: str):
    """Idempotent: mark related appointment paid, bump finance if not yet, upgrade user if plan."""
    rec = await db.payment_transactions.find_one({"session_id": session_id}, {"_id": 0})
    if not rec: return
    # Avoid double-processing
    if rec.get("finance_booked"): return
    appt_id = rec.get("appointment_id")
    if appt_id:
        await db.appointments.update_one({"id": appt_id}, {"$set": {"paid": True}})
    lk = rec.get("lookup_key") or ""
    category = "Assinatura" if "plan_" in lk else "Serviço (online)"
    fe = FinanceEntry(
        kind="income", category=category,
        description=f"Pagamento Stripe · {lk}",
        amount=float(rec.get("amount") or 0.0), unit_id=None, unit_name=None,
        date=datetime.now(timezone.utc).date().isoformat(), source="stripe").model_dump()
    await db.finance.insert_one(fe)
    # Upgrade user if subscription
    if lk.startswith("plan_"):
        plan_name = {"plan_essencial_monthly": "essencial", "plan_premium_monthly": "premium",
                     "plan_vip_monthly": "vip"}.get(lk)
        if plan_name and rec.get("user_id"):
            await db.users.update_one({"id": rec["user_id"]},
                                      {"$set": {"subscription_plan": plan_name,
                                                "subscription_since": now_iso()}})
    await db.payment_transactions.update_one({"session_id": session_id},
                                             {"$set": {"finance_booked": True}})


@api.post("/stripe/webhook")
async def stripe_webhook(request: Request):
    payload = await request.body()
    sig = request.headers.get("stripe-signature", "")
    try:
        event = stripe.Webhook.construct_event(payload, sig, STRIPE_WEBHOOK_SECRET)
    except Exception:
        raise HTTPException(400, "Invalid signature")
    obj, t = event["data"]["object"], event["type"]
    if t == "checkout.session.completed":
        await db.payment_transactions.update_one(
            {"session_id": obj["id"], "payment_status": {"$ne": "paid"}},
            {"$set": {"status": "completed", "payment_status": obj.get("payment_status", "paid"),
                      "stripe_subscription_id": obj.get("subscription"),
                      "stripe_payment_intent_id": obj.get("payment_intent"),
                      "updated_at": now_iso()}})
        await _on_payment_paid(obj["id"])
    elif t == "checkout.session.async_payment_succeeded":
        await db.payment_transactions.update_one({"session_id": obj["id"]},
            {"$set": {"payment_status": "paid", "updated_at": now_iso()}})
        await _on_payment_paid(obj["id"])
    elif t == "checkout.session.expired":
        await db.payment_transactions.update_one({"session_id": obj["id"]},
            {"$set": {"status": "expired", "payment_status": "expired", "updated_at": now_iso()}})
    return {"status": "ok"}


# ---------------- Finance ----------------
INCOME_CATEGORIES = ["Atendimento", "Atendimento (fila)", "Assinatura", "Venda de Produto", "Outros"]
VALE_CATEGORY = "Vale / Adiantamento"
EXPENSE_CATEGORIES = [VALE_CATEGORY, "Insumos", "Salários", "Aluguel", "Marketing", "Energia/Água", "Manutenção", "Outros"]


@api.get("/finance/categories")
async def finance_categories():
    return {"income": INCOME_CATEGORIES, "expense": EXPENSE_CATEGORIES}


@api.get("/finance")
async def finance_list(unit_id: Optional[str] = None, kind: Optional[str] = None,
                      admin: dict = Depends(require_front)):
    unit_id = unit_scope(admin, unit_id)
    q = {}
    if unit_id: q["unit_id"] = unit_id
    if kind: q["kind"] = kind
    return await db.finance.find(q, {"_id": 0}).sort([("date", -1), ("created_at", -1)]).to_list(2000)


@api.post("/finance")
async def finance_create(data: FinanceIn, admin: dict = Depends(require_front)):
    if data.kind not in ("income", "expense"):
        raise HTTPException(400, "kind inválido")
    if admin.get("role") == "recepcionista":
        data.unit_id = admin["unit_id"]
    if float(data.amount or 0) <= 0: raise HTTPException(400, "Informe um valor maior que zero")
    barber = None
    if data.kind == "expense" and data.category == VALE_CATEGORY:
        if not data.barber_id: raise HTTPException(400, "Escolha o barbeiro que recebeu o vale")
        barber = await db.barbers.find_one({"id": data.barber_id}, {"_id": 0})
        if not barber: raise HTTPException(404, "Barbeiro não encontrado")
        check_unit(admin, barber.get("unit_id"))
        data.unit_id = data.unit_id or barber.get("unit_id")
    unit = T.UNIT_INDEX.get(data.unit_id) if data.unit_id else None
    desc = (data.description or "").strip()
    hora = None
    if barber:
        if not desc: raise HTTPException(400, "Informe o motivo do adiantamento")
        hora = (data.time or "").strip() or datetime.now(_TZ).strftime("%H:%M")
        if not re.fullmatch(r"([01]\d|2[0-3]):[0-5]\d", hora): raise HTTPException(400, "Hora inválida (use HH:MM)")
    fe = FinanceEntry(
        kind=data.kind, category=data.category, description=desc or data.category,
        amount=float(data.amount),
        unit_id=unit.id if unit else None, unit_name=unit.name if unit else None,
        method=data.method,
        date=data.date or today_local().isoformat(),
        source="manual",
        barber_id=barber["id"] if barber else None,
        barber_name=barber["name"] if barber else None,
        time=hora, created_by=admin.get("name") if barber else None).model_dump()
    await db.finance.insert_one(fe); fe.pop("_id", None)
    if barber: await audit(admin, "vale_barbeiro", {"target": barber["name"], "valor": fe["amount"], "data": fe["date"]})
    return fe


def _hora_do_lancamento(e: dict) -> str:
    """Hora do adiantamento; nos antigos (sem hora) usa a hora em que foi lançado."""
    if e.get("time"): return e["time"]
    try: return datetime.fromisoformat(e["created_at"]).astimezone(_TZ).strftime("%H:%M")
    except Exception: return ""


@api.get("/adiantamentos")
async def adiantamentos_list(barber_id: Optional[str] = None, inicio: Optional[str] = None, fim: Optional[str] = None,
                             unit_id: Optional[str] = None, user: dict = Depends(require_staff)):
    """Adiantamentos (vales) dos barbeiros: valor, data, hora e motivo.
    O barbeiro vê só os dele; master e recepção veem todos (recepção, só da unidade)."""
    q = {"kind": "expense", "category": VALE_CATEGORY}
    if user.get("role") == "barbeiro":
        meu = await db.barbers.find_one({"user_id": user["id"]}, {"_id": 0, "id": 1})
        if not meu: return {"itens": [], "total": 0, "por_barbeiro": []}
        q["barber_id"] = meu["id"]
    else:
        if user.get("role") == "recepcionista" and not user.get("unit_id"):
            raise HTTPException(403, "Recepcionista sem unidade definida. Fale com o master.")
        u = unit_scope(user, unit_id)
        if u: q["unit_id"] = u
        if barber_id: q["barber_id"] = barber_id
    if inicio or fim:
        q["date"] = {k: v for k, v in (("$gte", inicio), ("$lte", fim)) if v}
    rows = await db.finance.find(q, {"_id": 0}).sort([("date", -1), ("created_at", -1)]).to_list(3000)
    itens, por = [], {}
    for e in rows:
        it = {"id": e["id"], "valor": round(float(e.get("amount") or 0), 2), "data": e.get("date"),
              "hora": _hora_do_lancamento(e), "motivo": e.get("description") or "",
              "barber_id": e.get("barber_id"), "barber_name": e.get("barber_name") or "",
              "unidade": e.get("unit_name") or "", "lancado_por": e.get("created_by") or ""}
        if it["motivo"].startswith("Vale / adiantamento ·"): it["motivo"] = ""   # antigos sem motivo
        itens.append(it)
        p = por.setdefault(it["barber_id"], {"barber_id": it["barber_id"], "barber_name": it["barber_name"], "total": 0.0, "qtd": 0})
        p["total"] = round(p["total"] + it["valor"], 2); p["qtd"] += 1
    return {"itens": itens, "total": round(sum(i["valor"] for i in itens), 2),
            "por_barbeiro": sorted(por.values(), key=lambda x: -x["total"])}


@api.delete("/finance/{fid}")
async def finance_delete(fid: str, admin: dict = Depends(require_master)):
    old = await db.finance.find_one({"id": fid}, {"_id": 0})
    await audit(admin, "excluir_lancamento", {"target": fid, "snapshot": old})
    await db.finance.delete_one({"id": fid}); return {"ok": True}


# ---------------- Inventory ----------------
INVENTORY_CATEGORIES = ["uso", "revenda", "geral"]
T.PLAN_PRODUCT_DISCOUNT = 0.05   # cliente de plano (qualquer plano, em dia): 5% nos produtos
T.PRODUCT_COMMISSION_PCT = 10.0  # comissão de quem vende (barbeiro ou recepção) em todos os produtos


INV_ROLES = ("master", "admin", "recepcionista", "barbeiro")
INV_EDIT_ROLES = ("master", "admin", "recepcionista")
_INV_PRICE_KEYS = ("unit_cost", "sale_price", "commission_pct")


async def _inv_user(user: dict = Depends(get_current_user)) -> dict:
    if user.get("role") not in INV_ROLES: raise HTTPException(403, "Acesso restrito")
    return user


async def _inv_unit(user: dict, requested: Optional[str]) -> Optional[str]:
    """Unidade do estoque: recepção e barbeiro só a própria; master escolhe (ou todas)."""
    role = user.get("role")
    if role == "recepcionista":
        if requested and requested != user.get("unit_id"): raise HTTPException(403, "Você só tem acesso à sua unidade")
        return user.get("unit_id")
    if role == "barbeiro":
        b = await db.barbers.find_one({"user_id": user["id"]}, {"_id": 0, "unit_id": 1})
        u = (b or {}).get("unit_id") or user.get("unit_id")
        if not u: raise HTTPException(400, "Seu login não está ligado a um perfil de barbeiro")
        if requested and requested != u: raise HTTPException(403, "Você só tem acesso à sua unidade")
        return u
    if requested and requested not in T.UNIT_INDEX: raise HTTPException(400, "Unidade inválida")
    return requested


def _inv_view(item: dict, unit_id: Optional[str], user: dict) -> dict:
    stock = {u: int((item.get("stock") or {}).get(u, 0)) for u in T.UNIT_INDEX}
    out = {**item, "stock": stock, "total": sum(stock.values())}
    out["quantity"] = stock.get(unit_id, 0) if unit_id else out["total"]
    if user.get("role") == "barbeiro":
        for k in _INV_PRICE_KEYS: out.pop(k, None)
    return out


async def _inv_move(item_id: str, unit_id: str, delta: int, reason: str, user: dict) -> int:
    """Altera o estoque de UMA unidade (nunca fica negativo) e registra a movimentação."""
    item = await db.inventory.find_one({"id": item_id}, {"_id": 0})
    if not item: raise HTTPException(404, "Produto não encontrado")
    cur = int((item.get("stock") or {}).get(unit_id, 0))
    if cur + delta < 0: raise HTTPException(400, f"Estoque insuficiente de {item['name']} nesta unidade ({cur})")
    new = cur + delta
    stock = {**(item.get("stock") or {}), unit_id: new}
    await db.inventory.update_one({"id": item_id}, {"$set": {"stock": stock, "quantity": sum(int(v) for v in stock.values()),
                                                            "updated_at": now_iso()}})
    await db.inventory_moves.insert_one({"id": str(uuid.uuid4()), "item_id": item_id, "item_name": item["name"],
                                         "unit_id": unit_id, "delta": delta, "after": new, "reason": reason,
                                         "user_id": user.get("id"), "user_name": user.get("name"), "at": now_iso()})
    return new


@api.get("/inventory")
async def inv_list(unit_id: Optional[str] = None, user: dict = Depends(_inv_user)):
    u = await _inv_unit(user, unit_id)
    items = await db.inventory.find({}, {"_id": 0}).sort("name", 1).to_list(1000)
    return [_inv_view(i, u, user) for i in items]


def _inv_foto(v: Optional[str]) -> Optional[str]:
    """Foto do produto: link https ou imagem enviada (print colado, galeria ou câmera, já reduzida no aparelho)."""
    v = (v or "").strip()
    if not v: return None
    if v.startswith(("data:image/jpeg;base64,", "data:image/png;base64,", "data:image/webp;base64,")):
        if len(v) > 700_000: raise HTTPException(400, "Foto muito grande: envie de novo (o sistema reduz sozinho)")
        return v
    if v.startswith("https://"): return v[:1000]
    raise HTTPException(400, "A foto precisa ser uma imagem (JPG/PNG) ou um link https://")


@api.post("/inventory")
async def inv_create(data: InventoryIn, user: dict = Depends(_inv_user)):
    if user.get("role") not in INV_EDIT_ROLES: raise HTTPException(403, "Só o master e a recepção cadastram produtos")
    if data.category not in INVENTORY_CATEGORIES: raise HTTPException(400, "Categoria inválida")
    u = await _inv_unit(user, data.unit_id)
    if data.quantity and not u: raise HTTPException(400, "Escolha a unidade da quantidade inicial")
    data.photo = _inv_foto(data.photo)
    code = await _barcode_livre(data.barcode)
    base = data.model_dump(exclude={"unit_id", "quantity", "photo", "barcode"})
    item = {**InventoryItem(**base, quantity=0).model_dump(), "photo": data.photo or None, "barcode": code,
            "stock": {x: 0 for x in T.UNIT_INDEX}, "created_by": user.get("name")}
    await db.inventory.insert_one(item); item.pop("_id", None)
    await _catalogo_compartilhar(item)
    if data.quantity and u:
        await _inv_move(item["id"], u, int(data.quantity), "cadastro", user)
    return _inv_view(await db.inventory.find_one({"id": item["id"]}, {"_id": 0}), u, user)


def _num(v) -> Optional[float]:
    """'R$ 35,00' / '35.5' / 35 -> float (vazio = None)."""
    if v is None: return None
    if isinstance(v, (int, float)): return float(v)
    t = re.sub(r"[^\d,.\-]", "", str(v))
    if not t: return None
    if "," in t: t = t.replace(".", "").replace(",", ".")
    try: return float(t)
    except Exception: return None


_IMP_COLS = {
    "name": ("nome", "produto", "nome do produto", "item"),
    "category": ("categoria", "tipo"),
    "description": ("descricao", "descrição", "detalhes"),
    "sale_price": ("preco de venda", "preço de venda", "venda", "preco", "preço", "valor", "valor de venda"),
    "unit_cost": ("custo", "preco de custo", "preço de custo", "valor de custo"),
    "min_qty": ("estoque minimo", "estoque mínimo", "minimo", "mínimo"),
    "commission_pct": ("comissao", "comissão", "comissao %", "comissão %", "% comissao", "% comissão"),
    "quantity": ("quantidade", "qtd", "estoque"),
}


def _imp_rows(raw: bytes, filename: str) -> List[dict]:
    """Lê a planilha (.xlsx ou .csv) e devolve as linhas como dicionários com os cabeçalhos normalizados."""
    rows: List[list] = []
    if filename.lower().endswith((".xlsx", ".xlsm")):
        try:
            import io, openpyxl
        except ImportError:
            raise HTTPException(400, "Para importar .xlsx o servidor precisa do pacote openpyxl. Salve a planilha como CSV e tente de novo.")
        wb = openpyxl.load_workbook(io.BytesIO(raw), data_only=True, read_only=True)
        rows = [list(r) for r in wb.worksheets[0].iter_rows(values_only=True)]
    else:
        import csv, io
        text = raw.decode("utf-8-sig", errors="replace")
        sep = ";" if text.count(";") > text.count(",") else ","
        rows = list(csv.reader(io.StringIO(text), delimiter=sep))
    rows = [r for r in rows if any(str(x or "").strip() for x in r)]
    if not rows: raise HTTPException(400, "Planilha vazia")
    head = [_norm(str(h or "")) for h in rows[0]]
    return [{head[i]: r[i] for i in range(min(len(head), len(r)))} for r in rows[1:]]


@api.post("/inventory/import")
async def inv_import(request: Request, filename: str = "produtos.csv", unit_id: Optional[str] = None,
                     simular: bool = True, user: dict = Depends(_inv_user)):
    """Importa produtos de uma planilha. Produto com o mesmo nome é atualizado; os novos são cadastrados.
    Quantidade: coluna 'Quantidade' (vai para a unidade escolhida) ou uma coluna por unidade (nome da unidade)."""
    if user.get("role") not in INV_EDIT_ROLES: raise HTTPException(403, "Só o master e a recepção importam produtos")
    u = await _inv_unit(user, unit_id)
    raw = await request.body()
    if not raw: raise HTTPException(400, "Envie a planilha")
    if len(raw) > 5_000_000: raise HTTPException(400, "Planilha muito grande (máx. 5 MB)")
    rows = _imp_rows(raw, filename)
    unit_cols = {_norm(x.name): x.id for x in T.UNITS} | {x.id: x.id for x in T.UNITS}
    if user.get("role") == "recepcionista": unit_cols = {k: v for k, v in unit_cols.items() if v == u}
    existing = {_norm(i["name"]): i for i in await db.inventory.find({}, {"_id": 0}).to_list(2000)}

    def col(r, key):
        for k in _IMP_COLS[key]:
            if _norm(k) in r and str(r[_norm(k)] or "").strip() != "": return r[_norm(k)]
        return None

    report, novos, atualizados, erros = [], 0, 0, 0
    for n, r in enumerate(rows, start=2):
        name = " ".join(str(col(r, "name") or "").split())
        if not name:
            erros += 1; report.append({"linha": n, "produto": "", "resultado": "erro", "motivo": "sem nome"}); continue
        cat_raw = _norm(str(col(r, "category") or ""))
        cat = "uso" if cat_raw.startswith("uso") or "consumo" in cat_raw or "interno" in cat_raw else \
              "geral" if cat_raw.startswith("geral") else "revenda"
        fields = {"name": name, "category": cat}
        if col(r, "description") is not None: fields["description"] = str(col(r, "description")).strip()
        for k in ("sale_price", "unit_cost", "commission_pct"):
            v = _num(col(r, k))
            if v is not None:
                if k == "commission_pct" and 0 < v <= 1: v = v * 100   # 0,2 -> 20%
                fields[k] = round(v, 2)
        mq = _num(col(r, "min_qty"))
        if mq is not None: fields["min_qty"] = int(mq)
        qtys = {}
        for k, uid_ in unit_cols.items():
            if k in r:
                q = _num(r[k])
                if q: qtys[uid_] = int(q)
        q_all = _num(col(r, "quantity"))
        if q_all and u and u not in qtys: qtys[u] = int(q_all)
        elif q_all and not u and not qtys:
            erros += 1; report.append({"linha": n, "produto": name, "resultado": "erro",
                                       "motivo": "tem quantidade mas nenhuma unidade escolhida"}); continue
        old = existing.get(_norm(name))
        if old:
            atualizados += 1; acao = "atualizado"
        else:
            novos += 1; acao = "novo"
        report.append({"linha": n, "produto": name, "resultado": acao, "categoria": cat,
                       "preco": fields.get("sale_price", (old or {}).get("sale_price")),
                       "entrada": {T.UNIT_INDEX[k].name: v for k, v in qtys.items()}})
        if simular: continue
        if old:
            await db.inventory.update_one({"id": old["id"]}, {"$set": {**fields, "updated_at": now_iso()}})
            iid = old["id"]
        else:
            base = {"description": None, "min_qty": 3, "unit_cost": 0.0, "sale_price": 0.0,
                    "commission_pct": T.PRODUCT_COMMISSION_PCT if cat == "revenda" else 0.0, **fields}
            item = {**InventoryItem(**base, quantity=0).model_dump(), "photo": None,
                    "stock": {x: 0 for x in T.UNIT_INDEX}, "created_by": f"importação · {user.get('name')}"}
            await db.inventory.insert_one(item); iid = item["id"]
            existing[_norm(name)] = item
        for uid_, q in qtys.items():
            if q > 0: await _inv_move(iid, uid_, q, "importação de planilha", user)
    if not simular:
        await audit(user, "importar_produtos", {"novos": novos, "atualizados": atualizados, "erros": erros})
    return {"simulacao": simular, "novos": novos, "atualizados": atualizados, "erros": erros, "linhas": report}


@api.put("/inventory/{iid}")
async def inv_edit(iid: str, data: InventoryEditIn, user: dict = Depends(_inv_user)):
    if user.get("role") not in INV_EDIT_ROLES: raise HTTPException(403, "Só o master e a recepção editam produtos")
    upd = {k: v for k, v in data.model_dump().items() if v is not None}
    if "category" in upd and upd["category"] not in INVENTORY_CATEGORIES: raise HTTPException(400, "Categoria inválida")
    if upd.get("photo"): upd["photo"] = _inv_foto(upd["photo"])
    if data.photo == "": upd["photo"] = None
    if data.barcode is not None: upd["barcode"] = await _barcode_livre(data.barcode, iid)
    r = await db.inventory.update_one({"id": iid}, {"$set": {**upd, "updated_at": now_iso()}})
    if not r.matched_count: raise HTTPException(404, "Produto não encontrado")
    await _catalogo_compartilhar(await db.inventory.find_one({"id": iid}, {"_id": 0}))
    return {"ok": True}


@api.patch("/inventory/{iid}")
async def inv_adjust(iid: str, data: InventoryAdjustIn, user: dict = Depends(_inv_user)):
    """Entrada (+) ou baixa (-) no estoque de uma unidade. Barbeiro só dá baixa."""
    u = await _inv_unit(user, data.unit_id)
    if not u: raise HTTPException(400, "Escolha a unidade")
    if user.get("role") == "barbeiro" and data.delta > 0: raise HTTPException(403, "Barbeiro só pode dar baixa")
    if data.delta == 0: raise HTTPException(400, "Quantidade inválida")
    new = await _inv_move(iid, u, int(data.delta), data.reason or ("entrada" if data.delta > 0 else "baixa"), user)
    return {"ok": True, "quantity": new}


class InventorySetIn(BaseModel):
    quantity: int
    unit_id: Optional[str] = None


@api.post("/inventory/{iid}/set")
async def inv_set(iid: str, data: InventorySetIn, user: dict = Depends(_inv_user)):
    """Contagem manual: define a quantidade exata do produto na unidade (pode zerar)."""
    if user.get("role") not in INV_EDIT_ROLES: raise HTTPException(403, "Só o master e a recepção ajustam o estoque")
    u = await _inv_unit(user, data.unit_id)
    if not u: raise HTTPException(400, "Escolha a unidade")
    if int(data.quantity) < 0: raise HTTPException(400, "A quantidade não pode ser negativa")
    item = await db.inventory.find_one({"id": iid}, {"_id": 0})
    if not item: raise HTTPException(404, "Produto não encontrado")
    atual = int((item.get("stock") or {}).get(u, 0))
    delta = int(data.quantity) - atual
    if delta:
        await _inv_move(iid, u, delta, f"contagem manual: {atual} → {int(data.quantity)}", user)
    return {"ok": True, "quantity": int(data.quantity)}


@api.get("/inventory/moves")
async def inv_moves(unit_id: Optional[str] = None, user: dict = Depends(_inv_user)):
    u = await _inv_unit(user, unit_id)
    q = {"unit_id": u} if u else {}
    if user.get("role") == "barbeiro": q["user_id"] = user["id"]
    return await db.inventory_moves.find(q, {"_id": 0}).sort("at", -1).to_list(100)


# ---------------- Código de barras (pistola) ----------------
COSMOS_TOKEN = os.environ.get("COSMOS_TOKEN", "")   # opcional: base brasileira de GTIN (cosmos.bluesoft.com.br)


def _barcode_limpo(code: Optional[str]) -> str:
    return re.sub(r"\D", "", code or "")


async def _barcode_livre(code: Optional[str], iid: Optional[str] = None) -> Optional[str]:
    """Valida o código e garante que nenhum outro produto já usa ele."""
    c = _barcode_limpo(code)
    if not c: return None
    if not 6 <= len(c) <= 14: raise HTTPException(400, "Código de barras inválido (use de 6 a 14 números)")
    outro = await db.inventory.find_one({"barcode": c, **({"id": {"$ne": iid}} if iid else {})}, {"_id": 0, "name": 1})
    if outro: raise HTTPException(409, f"Este código de barras já está no produto {outro['name']}")
    return c


async def _catalogo_compartilhar(item: Optional[dict]):
    """Catálogo da plataforma: código + nome/descrição/foto (nunca preço nem estoque) para as outras barbearias."""
    try:
        if not item or not item.get("barcode") or not (item.get("name") or "").strip(): return
        await platform_db.barcode_catalog.update_one({"code": item["barcode"]}, {"$set": {
            "code": item["barcode"], "name": item["name"].strip(), "description": (item.get("description") or "").strip()[:300],
            "photo": item.get("photo"), "updated_at": now_iso()}}, upsert=True)
    except Exception as e:
        logger.warning(f"catalogo barcode: {e}")


def _https(url: Optional[str]) -> Optional[str]:
    if not url: return None
    url = str(url).strip()
    if url.startswith("http://"): url = "https://" + url[7:]
    return url if url.startswith("https://") else None


async def _buscar_barcode_web(code: str, falhas: Optional[list] = None) -> Optional[dict]:
    """Procura o produto pelo código de barras em bases públicas. Devolve nome, marca, descrição e foto."""
    falhas = falhas if falhas is not None else []
    headers = {"User-Agent": "BarbeariaEstoque/1.0 (+https://github.com)"}
    async with httpx.AsyncClient(timeout=7, headers=headers, follow_redirects=True) as cli:
        if COSMOS_TOKEN:   # melhor cobertura para produtos vendidos no Brasil
            try:
                r = await cli.get(f"https://api.cosmos.bluesoft.com.br/gtins/{code}.json", headers={"X-Cosmos-Token": COSMOS_TOKEN})
                if r.status_code == 200:
                    j = r.json(); nome = (j.get("description") or "").strip()
                    if nome:
                        return {"name": nome, "brand": ((j.get("brand") or {}).get("name") or "").strip(),
                                "description": "", "photo": _https(j.get("thumbnail")), "source": "Cosmos"}
            except Exception as e:
                logger.warning(f"cosmos {code}: {e}"); falhas.append(str(e))
        for host, fonte in (("world.openbeautyfacts.org", "Open Beauty Facts"), ("world.openfoodfacts.org", "Open Food Facts"),
                            ("world.openproductsfacts.org", "Open Products Facts")):
            try:
                r = await cli.get(f"https://{host}/api/v2/product/{code}.json",
                                  params={"fields": "product_name,product_name_pt,generic_name_pt,generic_name,brands,quantity,image_front_url,image_url"})
                if r.status_code != 200:
                    if r.status_code != 404: falhas.append(f"{host} {r.status_code}")
                    continue
                j = r.json()
                if j.get("status") != 1: continue
                pr = j.get("product") or {}
                nome = (pr.get("product_name_pt") or pr.get("product_name") or "").strip()
                if not nome: continue
                qtd = (pr.get("quantity") or "").strip()
                desc = (pr.get("generic_name_pt") or pr.get("generic_name") or "").strip()
                return {"name": nome + (f" {qtd}" if qtd and qtd.lower() not in nome.lower() else ""),
                        "brand": (pr.get("brands") or "").split(",")[0].strip(), "description": desc,
                        "photo": _https(pr.get("image_front_url") or pr.get("image_url")), "source": fonte}
            except Exception as e:
                logger.warning(f"{host} {code}: {e}"); falhas.append(str(e))
        try:   # base internacional (limite gratuito diário)
            r = await cli.get("https://api.upcitemdb.com/prod/trial/lookup", params={"upc": code})
            if r.status_code == 200:
                it = ((r.json() or {}).get("items") or [None])[0]
                if it and (it.get("title") or "").strip():
                    fotos = [x for x in (_https(u) for u in it.get("images") or []) if x]
                    return {"name": it["title"].strip(), "brand": (it.get("brand") or "").strip(),
                            "description": (it.get("description") or "").strip()[:300], "photo": fotos[0] if fotos else None,
                            "source": "UPCitemdb"}
        except Exception as e:
            logger.warning(f"upcitemdb {code}: {e}"); falhas.append(str(e))
    return None


@api.get("/inventory/barcode/{code}")
async def inv_barcode(code: str, unit_id: Optional[str] = None, user: dict = Depends(_inv_user)):
    """Pistola: código já cadastrado devolve o produto; senão busca os dados na internet para preencher o cadastro."""
    c = _barcode_limpo(code)
    if not 6 <= len(c) <= 14: raise HTTPException(400, "Código de barras inválido")
    item = await db.inventory.find_one({"barcode": c}, {"_id": 0})
    if item:
        return {"barcode": c, "local": _inv_view(item, await _inv_unit(user, unit_id), user), "online": None}
    comp = await platform_db.barcode_catalog.find_one({"code": c}, {"_id": 0})
    if comp and comp.get("name"):   # outra barbearia da plataforma já cadastrou este código
        return {"barcode": c, "local": None, "online": {"name": comp["name"], "brand": "", "description": comp.get("description") or "",
                                                        "photo": comp.get("photo"), "source": "catálogo GestorBarber"}}
    cache = await db.barcode_cache.find_one({"code": c}, {"_id": 0})
    if cache and (cache.get("data") or cache.get("at", "") >= (datetime.now(timezone.utc) - timedelta(hours=12)).isoformat()):
        online = cache.get("data")
    else:
        falhas: list = []
        online = await _buscar_barcode_web(c, falhas)
        if online or not falhas:   # só guarda "não encontrado" quando todas as bases responderam de verdade
            await db.barcode_cache.update_one({"code": c}, {"$set": {"code": c, "data": online, "at": now_iso()}}, upsert=True)
    return {"barcode": c, "local": None, "online": online}


@api.delete("/inventory/{iid}")
async def inv_delete(iid: str, admin: dict = Depends(require_admin)):
    await db.inventory.delete_one({"id": iid}); return {"ok": True}


# ---------------- Dashboard ----------------
@api.get("/dashboard/summary")
async def dashboard_summary(unit_id: Optional[str] = None, admin: dict = Depends(require_front)):
    unit_id = unit_scope(admin, unit_id)
    U = {"unit_id": unit_id} if unit_id else {}
    today = datetime.now(timezone.utc).date().isoformat()
    month_prefix = today[:7]
    # Totals
    appts_total = await db.appointments.count_documents({**U})
    appts_month = await db.appointments.count_documents({**U, "date": {"$regex": f"^{month_prefix}"}})
    appts_today = await db.appointments.count_documents({**U, "date": today})
    queue_waiting = await db.queue.count_documents({**U, "status": "waiting"})
    # Finance month
    income_month = await db.finance.aggregate([
        {"$match": {**U, "kind": "income", "date": {"$regex": f"^{month_prefix}"}}},
        {"$group": {"_id": None, "sum": {"$sum": "$amount"}}}
    ]).to_list(1)
    expense_month = await db.finance.aggregate([
        {"$match": {**U, "kind": "expense", "date": {"$regex": f"^{month_prefix}"}}},
        {"$group": {"_id": None, "sum": {"$sum": "$amount"}}}
    ]).to_list(1)
    # Low stock
    low_stock = []
    for it in await db.inventory.find({}, {"_id": 0}).to_list(1000):
        for u, q in (it.get("stock") or {}).items():
            if (unit_id and u != unit_id) or u not in T.UNIT_INDEX: continue
            if int(q) <= int(it.get("min_qty") or 0):
                low_stock.append({**{k: it.get(k) for k in ("id", "name", "min_qty", "category")},
                                  "quantity": int(q), "unit_name": T.UNIT_INDEX[u].name})
    # By unit (appointments)
    by_unit = await db.appointments.aggregate([
        {"$match": U},
        {"$group": {"_id": {"unit_id": "$unit_id", "unit_name": "$unit_name"},
                    "count": {"$sum": 1},
                    "revenue": {"$sum": {"$cond": [{"$eq": ["$status", "completed"]}, "$service_price", 0]}}}},
        {"$sort": {"count": -1}}
    ]).to_list(50)
    by_barber = await db.appointments.aggregate([
        {"$match": U},
        {"$group": {"_id": {"barber_id": "$barber_id", "barber_name": "$barber_name"},
                    "count": {"$sum": 1},
                    "revenue": {"$sum": {"$cond": [{"$eq": ["$status", "completed"]}, "$service_price", 0]}}}},
        {"$sort": {"count": -1}}
    ]).to_list(50)
    top_clients = await db.appointments.aggregate([
        {"$match": U},
        {"$group": {"_id": {"user_id": "$user_id", "user_name": "$user_name", "user_email": "$user_email"},
                    "count": {"$sum": 1},
                    "spend": {"$sum": {"$cond": [{"$eq": ["$status", "completed"]}, "$service_price", 0]}}}},
        {"$sort": {"count": -1}}, {"$limit": 10}
    ]).to_list(10)
    # Finance by category
    by_category = await db.finance.aggregate([
        {"$match": {**U, "date": {"$regex": f"^{month_prefix}"}}},
        {"$group": {"_id": {"kind": "$kind", "category": "$category"}, "sum": {"$sum": "$amount"}}},
        {"$sort": {"sum": -1}}
    ]).to_list(100)
    # Finance series (last 30 days)
    thirty = (datetime.now(timezone.utc).date() - timedelta(days=29)).isoformat()
    series = await db.finance.aggregate([
        {"$match": {**U, "date": {"$gte": thirty}}},
        {"$group": {"_id": {"date": "$date", "kind": "$kind"}, "sum": {"$sum": "$amount"}}},
        {"$sort": {"_id.date": 1}}
    ]).to_list(500)

    return {
        "today": today,
        "appointments": {"total": appts_total, "month": appts_month, "today": appts_today, "queue_waiting": queue_waiting},
        "finance_month": {
            "income": (income_month[0]["sum"] if income_month else 0.0),
            "expense": (expense_month[0]["sum"] if expense_month else 0.0),
            "net": (income_month[0]["sum"] if income_month else 0.0) - (expense_month[0]["sum"] if expense_month else 0.0),
        },
        "low_stock": low_stock,
        "by_unit": [{"unit_id": r["_id"].get("unit_id"), "unit_name": r["_id"].get("unit_name"),
                     "count": r["count"], "revenue": r["revenue"]} for r in by_unit],
        "by_barber": [{"barber_id": r["_id"].get("barber_id"), "barber_name": r["_id"].get("barber_name"),
                       "count": r["count"], "revenue": r["revenue"]} for r in by_barber],
        "top_clients": [{"user_id": r["_id"].get("user_id"), "user_name": r["_id"].get("user_name"),
                         "user_email": r["_id"].get("user_email"), "count": r["count"], "spend": r["spend"]} for r in top_clients],
        "by_category": [{"kind": r["_id"]["kind"], "category": r["_id"]["category"], "sum": r["sum"]} for r in by_category],
        "series": [{"date": r["_id"]["date"], "kind": r["_id"]["kind"], "sum": r["sum"]} for r in series],
    }


# ---------------- Painel moderno (Hoje / Crescimento) ----------------
def _hm(x: str) -> int:
    h, m = (x.strip() + ":0").split(":")[:2]
    return int(h) * 60 + int(m or 0)


@api.get("/dashboard/overview")
async def dashboard_overview(unit_id: Optional[str] = None, user: dict = Depends(require_front)):
    """Visão geral para o painel: saúde do negócio, ações do dia, equipe com fotos, fichas e oportunidades."""
    unit_id = unit_scope(user, unit_id)
    U = {"unit_id": unit_id} if unit_id else {}
    today = today_local(); t = today.isoformat(); month = t[:7]
    prev_month = (today.replace(day=1) - timedelta(days=1)).isoformat()[:7]

    async def income(prefix: str) -> float:
        tot = 0.0
        async for f in db.finance.find({**U, "kind": "income", "date": {"$regex": f"^{prefix}"}}, {"_id": 0, "amount": 1}):
            tot += float(f.get("amount") or 0)
        return round(tot, 2)
    fat_mes, fat_ant, fat_ano = await income(month), await income(prev_month), await income(t[:4])

    # Comandas do mês (ticket médio) e abertas agora
    pagas = await db.comandas.find({**U, "status": "paid", "date": {"$regex": f"^{month}"}}, {"_id": 0}).to_list(5000)
    receita_cmd = sum(float(c.get("total") or 0) for c in pagas)
    pagantes = [c for c in pagas if float(c.get("total") or 0) > 0]
    ticket = round(receita_cmd / len(pagantes), 2) if pagantes else 0.0
    abertas = await db.comandas.count_documents({**U, "status": {"$in": ["open", "awaiting_payment"]}})
    aguardando = await db.comandas.find({**U, "status": "awaiting_payment"}, {"_id": 0}).sort("finished_at", -1).to_list(50)

    # Equipe de hoje (com foto): atendimentos, em atendimento agora e ocupação
    barbers = await db.barbers.find(U, {"_id": 0}).to_list(200)
    wd = str(today.weekday())
    appts_today = await db.appointments.find({**U, "date": t, "status": {"$ne": "cancelled"}}, {"_id": 0}).to_list(2000)
    queue_today = await db.queue.find({**U, "$or": [{"status": {"$in": ["waiting", "in_service"]}}, {"status": "done", "date": t}]},
                                      {"_id": 0}).to_list(2000)
    cmd_today = await db.comandas.find({**U, "date": t, "status": {"$ne": "cancelled"}}, {"_id": 0}).to_list(2000)
    disp = ocup = 0
    equipe = []
    for b in barbers:
        mins = _minutos_trabalho(b, wd)
        a_b = [a for a in appts_today if a.get("barber_id") == b["id"]]
        q_b = [q for q in queue_today if q.get("barber_id") == b["id"] and q.get("status") in ("in_service", "done")]
        used = sum(int(a.get("duration_min") or a.get("service_duration") or 30) for a in a_b) + \
               sum(int(q.get("service_duration") or 30) for q in q_b if not q.get("appointment_id"))
        disp += mins; ocup += min(used, mins) if mins else 0
        feitos = sum(1 for c in cmd_today if c.get("barber_id") == b["id"] and c.get("status") in ("awaiting_payment", "paid"))
        agora = next((c.get("user_name") for c in cmd_today if c.get("barber_id") == b["id"] and c.get("status") == "open"), None)
        equipe.append({"id": b["id"], "name": b["name"], "photo": b.get("photo"),
                       "unit_name": T.UNIT_INDEX[b["unit_id"]].name if b.get("unit_id") in T.UNIT_INDEX else None,
                       "trabalha_hoje": mins > 0, "atendimentos_hoje": feitos, "atendendo": agora,
                       "agendados_hoje": sum(1 for a in a_b if a.get("status") == "confirmed"),
                       "ocupacao": round(min(used, mins) / mins * 100, 1) if mins else 0.0})
    fila_agora = sum(1 for q in queue_today if q.get("status") == "waiting")

    # Planos
    ativos = await db.subscriptions.count_documents({"status": "regular"})
    vendidos = await db.subscriptions.count_documents({"created_at": {"$regex": f"^{month}"}, "status": {"$ne": "cancelado"}})
    cancelados = await db.subscriptions.count_documents({"status": "cancelado", "updated_at": {"$regex": f"^{month}"}})
    plans = {p["id"]: p.get("name") for p in await db.plans.find({}, {"_id": 0, "id": 1, "name": 1}).to_list(50)}
    inad = []
    for sub in await db.subscriptions.find({"status": {"$in": ["regular", "atrasado"]}}, {"_id": 0}).to_list(5000):
        if not (sub.get("status") == "atrasado" or is_overdue(sub)): continue
        u = await db.users.find_one({"id": sub["user_id"]}, {"_id": 0, "name": 1, "phone": 1})
        if not u: continue
        inad.append({"user_id": sub["user_id"], "name": u.get("name"), "phone": u.get("phone"),
                     "last_email": sub.get("last_charge_email_at"), "last_wa": sub.get("last_charge_wa_at"),
                     "plan_name": plans.get(sub["plan_id"], sub["plan_id"]), "due_date": sub.get("due_date"),
                     "price": float(sub.get("price") or 0)})
    inad.sort(key=lambda x: x.get("due_date") or "")

    # Estoque mínimo
    low = []
    for it in await db.inventory.find({}, {"_id": 0}).to_list(2000):
        for u_id, q in (it.get("stock") or {}).items():
            if (unit_id and u_id != unit_id) or u_id not in T.UNIT_INDEX: continue
            if int(q) <= int(it.get("min_qty") or 0):
                low.append({"id": it["id"], "name": it["name"], "photo": it.get("photo"), "quantity": int(q),
                            "min_qty": int(it.get("min_qty") or 0), "unit_name": T.UNIT_INDEX[u_id].name})
    low.sort(key=lambda x: x["quantity"] - x["min_qty"])

    # ---- Crescimento ----
    d30 = (today - timedelta(days=30)).isoformat()
    origem = {"Site (agendamento)": await db.appointments.count_documents({**U, "date": {"$gte": d30}, "status": {"$ne": "cancelled"}}),
              "Fila pelo site": await db.queue.count_documents({**U, "joined_at": {"$gte": d30}, "source": {"$ne": "avulso"}}),
              "Recepção / balcão": await db.queue.count_documents({**U, "joined_at": {"$gte": d30}, "source": "avulso"})}

    gasto = {}
    for c in pagas:
        if float(c.get("total") or 0) <= 0: continue
        r = gasto.setdefault(c["user_id"], {"name": c.get("user_name"), "total": 0.0, "visitas": 0})
        r["total"] += float(c["total"]); r["visitas"] += 1
    async for sub in db.subscriptions.find({"last_paid_at": {"$regex": f"^{month}"}}, {"_id": 0}):
        u = await db.users.find_one({"id": sub["user_id"]}, {"_id": 0, "name": 1})
        r = gasto.setdefault(sub["user_id"], {"name": (u or {}).get("name"), "total": 0.0, "visitas": 0})
        r["total"] += float(sub.get("price") or 0); r["plano"] = plans.get(sub["plan_id"], sub["plan_id"])
    top = sorted(({"user_id": k, **v, "total": round(v["total"], 2)} for k, v in gasto.items() if v.get("name")),
                 key=lambda x: -x["total"])[:10]

    # Recompra: último atendimento entre 30 e 90 dias atrás
    ultimo = {}
    d90 = (today - timedelta(days=90)).isoformat()
    async for c in db.comandas.find({"status": {"$in": ["awaiting_payment", "paid"]}, "date": {"$gte": d90}}, {"_id": 0, "user_id": 1, "date": 1, "user_name": 1, "user_phone": 1}):
        if c["date"] > ultimo.get(c["user_id"], {}).get("date", ""): ultimo[c["user_id"]] = c
    async for a in db.appointments.find({"status": "completed", "date": {"$gte": d90}}, {"_id": 0, "user_id": 1, "date": 1, "user_name": 1}):
        if a["date"] > ultimo.get(a["user_id"], {}).get("date", ""): ultimo[a["user_id"]] = a
    recompra = []
    for uid, c in ultimo.items():
        if c["date"] > d30: continue
        u = await db.users.find_one({"id": uid}, {"_id": 0, "name": 1, "phone": 1, "role": 1})
        if not u or u.get("role") not in (None, "cliente"): continue
        recompra.append({"user_id": uid, "name": u.get("name"), "phone": u.get("phone"), "last": c["date"],
                         "dias": (today - date_cls.fromisoformat(c["date"])).days})
    recompra.sort(key=lambda x: x["dias"])

    # Aniversariantes da semana (seg a dom)
    ini = today - timedelta(days=today.weekday())
    semana = {(ini + timedelta(days=i)).strftime("%m-%d"): (ini + timedelta(days=i)) for i in range(7)}
    aniv = []
    async for u in db.users.find({"role": "cliente", "birth_date": {"$exists": True}}, {"_id": 0, "id": 1, "name": 1, "phone": 1, "birth_date": 1}):
        bd = (u.get("birth_date") or "")[5:10]
        if bd in semana:
            aniv.append({"user_id": u["id"], "name": u.get("name"), "phone": u.get("phone"), "dia": semana[bd].isoformat(),
                         "hoje": semana[bd] == today})
    aniv.sort(key=lambda x: x["dia"])

    # Fichas (recompensa do repasse) da quinzena atual
    q = 1 if today.day <= 15 else 2
    try:
        rf = await repasse_fichas(month, q, user)
    except Exception:
        rf = {"barbeiros": [], "total_fichas": 0, "valor_ficha": 0, "fundo": 0}
    fotos = {b["id"]: b.get("photo") for b in await db.barbers.find({}, {"_id": 0, "id": 1, "photo": 1}).to_list(200)}
    master = user.get("role") in ("master", "admin")
    fichas = [{"barber_id": x["barber_id"], "barber_name": x["barber_name"], "photo": fotos.get(x["barber_id"]),
               "unit_name": x.get("unit_name"), "fichas": x["fichas"], "percentual": x.get("percentual"),
               **({"repasse": x.get("repasse")} if master else {})}
              for x in rf.get("barbeiros", []) if not unit_id or x.get("unit_name") == (T.UNIT_INDEX[unit_id].name if unit_id in T.UNIT_INDEX else None)]

    # Fluxo dos últimos 30 dias
    serie = {}
    async for f in db.finance.find({**U, "date": {"$gte": d30}}, {"_id": 0, "date": 1, "kind": 1, "amount": 1}):
        r = serie.setdefault(f["date"], {"date": f["date"], "income": 0.0, "expense": 0.0})
        r["income" if f["kind"] == "income" else "expense"] += float(f.get("amount") or 0)

    return {
        "today": t, "quinzena": q, "unit_id": unit_id,
        "faturamento": {"mes": fat_mes, "mes_anterior": fat_ant, "ano": fat_ano,
                        "variacao": round((fat_mes - fat_ant) / fat_ant * 100, 1) if fat_ant else None},
        "ocupacao": {"pct": round(ocup / disp * 100, 1) if disp else 0.0, "meta": 65},
        "planos": {"ativos": ativos, "vendidos_mes": vendidos, "cancelados_mes": cancelados},
        "ticket": {"valor": ticket, "comandas": len(pagantes)},
        "comandas": {"abertas": abertas, "aguardando": [{k: c.get(k) for k in ("id", "number", "user_name", "barber_name", "total", "kind_label", "source")} for c in aguardando[:10]]},
        "fila_agora": fila_agora,
        "equipe": sorted(equipe, key=lambda x: (not x["trabalha_hoje"], -x["atendimentos_hoje"], x["name"])),
        "inadimplentes": inad, "estoque_minimo": low,
        "origem": origem, "top_clientes": top, "recompra": recompra[:100], "aniversariantes": aniv,
        "fichas": {"quinzena": q, "total": rf.get("total_fichas", 0),
                   **({"valor_ficha": rf.get("valor_ficha"), "fundo": rf.get("fundo")} if master else {}),
                   "barbeiros": fichas},
        "serie": sorted(serie.values(), key=lambda x: x["date"]),
    }


# ---------------- Painel: desempenho por período (comparativos) ----------------
_METODOS = {"pix": "Pix", "dinheiro": "Dinheiro", "credito": "Crédito", "debito": "Débito", "cartao": "Cartão"}
_MESES = ["jan", "fev", "mar", "abr", "mai", "jun", "jul", "ago", "set", "out", "nov", "dez"]


@api.get("/dashboard/analytics")
async def dashboard_analytics(dias: int = 30, unit_id: Optional[str] = None, user: dict = Depends(require_front)):
    """Período atual x período anterior do mesmo tamanho: receita, atendimentos, equipe, serviços, horários e pagamentos."""
    dias = dias if dias in (7, 30, 90, 365) else 30
    unit_id = unit_scope(user, unit_id)
    U = {"unit_id": unit_id} if unit_id else {}
    hoje = today_local()
    ini = hoje - timedelta(days=dias - 1)
    ini_ant = ini - timedelta(days=dias)
    passo = 1 if dias <= 31 else (7 if dias <= 120 else 31)
    n = -(-dias // passo)
    s_ini, s_ant = ini.isoformat(), ini_ant.isoformat()

    def balde(d: str):
        """(é do período atual?, índice do balde) ou None se a data está fora dos dois períodos."""
        try: dt = date_cls.fromisoformat(d[:10])
        except Exception: return None
        if ini <= dt <= hoje: return True, min(n - 1, (dt - ini).days // passo)
        if ini_ant <= dt < ini: return False, min(n - 1, (dt - ini_ant).days // passo)
        return None

    def rotulo(i: int) -> str:
        d0 = ini + timedelta(days=i * passo)
        if passo == 31: return f"{_MESES[d0.month - 1]}/{str(d0.year)[2:]}"
        return d0.strftime("%d/%m")

    serie = [{"label": rotulo(i), "receita": 0.0, "receita_ant": 0.0, "despesa": 0.0,
              "atendimentos": 0, "atendimentos_ant": 0} for i in range(n)]
    k = {"receita": [0.0, 0.0], "despesa": [0.0, 0.0], "atendimentos": [0, 0], "fat_cmd": [0.0, 0.0],
         "pagantes": [0, 0], "clientes": [set(), set()], "novos": [0, 0]}

    # Dinheiro: lançamentos do caixa (é o mesmo número do faturamento do painel)
    metodos, unidades = {}, {}
    async for f in db.finance.find({**U, "date": {"$gte": s_ant, "$lte": hoje.isoformat()}},
                                   {"_id": 0, "date": 1, "kind": 1, "amount": 1, "method": 1, "unit_id": 1}):
        b = balde(f.get("date") or "")
        if not b: continue
        atual, i = b; v = float(f.get("amount") or 0); j = 0 if atual else 1
        if f.get("kind") == "income":
            k["receita"][j] += v
            serie[i]["receita" if atual else "receita_ant"] += v
            if atual:
                m = (f.get("method") or "outros").lower()
                m = m if m in _METODOS else "outros"
                metodos[m] = metodos.get(m, 0.0) + v
            uid = f.get("unit_id")
            if uid in T.UNIT_INDEX:
                r = unidades.setdefault(uid, {"name": T.UNIT_INDEX[uid].name, "receita": 0.0, "receita_ant": 0.0})
                r["receita" if atual else "receita_ant"] += v
        else:
            k["despesa"][j] += v
            if atual: serie[i]["despesa"] += v

    # Atendimentos: comandas finalizadas (aguardando pagamento ou pagas)
    fotos = {b["id"]: (b.get("name"), b.get("photo")) for b in await db.barbers.find(U, {"_id": 0, "id": 1, "name": 1, "photo": 1}).to_list(300)}
    barb, serv = {}, {}
    calor = [[0] * 24 for _ in range(7)]
    async for c in db.comandas.find({**U, "status": {"$in": ["awaiting_payment", "paid"]}, "date": {"$gte": s_ant, "$lte": hoje.isoformat()}},
                                    {"_id": 0}):
        b = balde(c.get("date") or "")
        if not b: continue
        atual, i = b; j = 0 if atual else 1
        try: tot = float(_totals(c)["total"])
        except Exception: tot = float(c.get("total") or 0)
        k["atendimentos"][j] += 1
        serie[i]["atendimentos" if atual else "atendimentos_ant"] += 1
        if tot > 0: k["fat_cmd"][j] += tot; k["pagantes"][j] += 1
        if c.get("user_id"): k["clientes"][j].add(c["user_id"])
        bid = c.get("barber_id")
        if bid:
            nome, foto = fotos.get(bid, (c.get("barber_name"), None))
            r = barb.setdefault(bid, {"id": bid, "name": nome or c.get("barber_name") or "Barbeiro", "photo": foto,
                                      "receita": 0.0, "receita_ant": 0.0, "atendimentos": 0, "atendimentos_ant": 0})
            r["receita" if atual else "receita_ant"] += tot
            r["atendimentos" if atual else "atendimentos_ant"] += 1
        for it in c.get("items") or []:
            if it.get("kind") != "service": continue
            s = serv.setdefault(it.get("name") or "Serviço", {"name": it.get("name") or "Serviço", "qtd": 0, "qtd_ant": 0, "receita": 0.0})
            q = int(it.get("qty") or 1)
            if atual:
                s["qtd"] += q; s["receita"] += float(it.get("price") or 0) * q
            else:
                s["qtd_ant"] += q
        if atual and c.get("created_at"):
            try:
                dt = datetime.fromisoformat(str(c["created_at"]).replace("Z", "+00:00"))
                if dt.tzinfo is None: dt = dt.replace(tzinfo=timezone.utc)
                dt = dt.astimezone(_TZ)
                calor[dt.weekday()][dt.hour] += 1
            except Exception:
                pass

    # Clientes novos: cadastros no período
    async for u in db.users.find({"role": "cliente", "created_at": {"$gte": s_ant}}, {"_id": 0, "created_at": 1}):
        b = balde(str(u.get("created_at") or "")[:10])
        if b: k["novos"][0 if b[0] else 1] += 1

    def par(a, b, casas=2):
        return {"atual": round(a, casas), "anterior": round(b, casas),
                "variacao": round((a - b) / b * 100, 1) if b else None}

    ticket = [k["fat_cmd"][j] / k["pagantes"][j] if k["pagantes"][j] else 0.0 for j in (0, 1)]
    horas = [h for h in range(24) if any(calor[d][h] for d in range(7))]
    for r in serie:
        for x in ("receita", "receita_ant", "despesa"): r[x] = round(r[x], 2)
    return {
        "periodo": {"dias": dias, "passo": passo, "inicio": s_ini, "fim": hoje.isoformat(),
                    "ant_inicio": s_ant, "ant_fim": (ini - timedelta(days=1)).isoformat()},
        "kpis": {"receita": par(*k["receita"]), "despesa": par(*k["despesa"]),
                 "lucro": par(k["receita"][0] - k["despesa"][0], k["receita"][1] - k["despesa"][1]),
                 "atendimentos": par(*k["atendimentos"], 0), "ticket": par(*ticket),
                 "clientes": par(len(k["clientes"][0]), len(k["clientes"][1]), 0), "novos": par(*k["novos"], 0)},
        "serie": serie,
        "barbeiros": sorted(({**r, "receita": round(r["receita"], 2), "receita_ant": round(r["receita_ant"], 2)} for r in barb.values()),
                            key=lambda x: -x["receita"]),
        "servicos": sorted(({**s, "receita": round(s["receita"], 2)} for s in serv.values()), key=lambda x: -x["qtd"])[:8],
        "pagamentos": sorted(({"metodo": m, "label": _METODOS.get(m, "Outros"), "valor": round(v, 2)} for m, v in metodos.items() if v > 0),
                             key=lambda x: -x["valor"]),
        "unidades": sorted(({**r, "receita": round(r["receita"], 2), "receita_ant": round(r["receita_ant"], 2)} for r in unidades.values()),
                           key=lambda x: -x["receita"]) if not unit_id and len(T.UNITS) > 1 else [],
        "calor": {"horas": list(range(min(horas), max(horas) + 1)) if horas else [], "dias": calor},
    }


# ---------------- Weekly units comparison ----------------
@api.get("/dashboard/weekly-units")
async def weekly_units(weeks: int = 4, master: dict = Depends(require_master)):
    weeks = max(1, min(12, weeks))
    today = datetime.now(timezone.utc).date()
    # Build week buckets (Mon-Sun) going back `weeks` weeks
    start_of_this_week = today - timedelta(days=today.weekday())
    buckets = []
    for i in range(weeks - 1, -1, -1):
        wstart = start_of_this_week - timedelta(days=7 * i)
        wend = wstart + timedelta(days=6)
        buckets.append({"start": wstart.isoformat(), "end": wend.isoformat(),
                        "label": f"{wstart.strftime('%d/%m')}–{wend.strftime('%d/%m')}"})
    oldest = buckets[0]["start"]
    # Pull all data at once
    appts = await db.appointments.find({"date": {"$gte": oldest}, "status": {"$ne": "cancelled"}},
                                       {"_id": 0, "date": 1, "unit_id": 1, "unit_name": 1,
                                        "service_price": 1, "status": 1}).to_list(10000)
    fin = await db.finance.find({"date": {"$gte": oldest}, "kind": "income"},
                                {"_id": 0, "date": 1, "unit_id": 1, "amount": 1}).to_list(10000)
    units = [u.model_dump() for u in T.UNITS]
    out = []
    for u in units:
        row = {"unit_id": u["id"], "unit_name": u["name"], "weeks": []}
        for b in buckets:
            start, end = b["start"], b["end"]
            a_in = [a for a in appts if a["unit_id"] == u["id"] and start <= a["date"] <= end]
            f_in = [x for x in fin if x.get("unit_id") == u["id"] and start <= x["date"] <= end]
            row["weeks"].append({
                "label": b["label"], "start": start, "end": end,
                "appointments": len(a_in),
                "completed": sum(1 for a in a_in if a["status"] == "completed"),
                "revenue": round(sum(x["amount"] for x in f_in), 2),
            })
        out.append(row)
    totals = []
    for i, b in enumerate(buckets):
        totals.append({
            "label": b["label"],
            "appointments": sum(r["weeks"][i]["appointments"] for r in out),
            "revenue": round(sum(r["weeks"][i]["revenue"] for r in out), 2),
        })
    return {"buckets": buckets, "units": out, "totals": totals}


# ---------------- Cron legado ----------------
# Os lembretes de WhatsApp foram removidos. O endpoint fica respondendo 200
# para o agendador da Emergent (webhook-crond) não acusar erro.
@app.post("/api/cron/reminders")
async def cron_reminders():
    return {"status": "disabled"}


# ---------------- Users / Roles ----------------
VALID_ROLES = ("cliente", "barbeiro", "recepcionista", "master")


@api.get("/users")
async def list_users(master: dict = Depends(require_front)):
    """Master: todos. Recepção: só os clientes (aba Clientes)."""
    q = {} if master.get("role") in ("master", "admin") else {"role": "cliente"}
    if master.get("trial"):
        q = {"trial": {"$exists": False}, "email": {"$nin": list(T.MASTER_EMAILS)}, **q}
    elif not gb_is_super(master) and T.GB_DEMO:
        q = {"trial": {"$exists": False}, **q}
    users = await db.users.find(q, {"_id": 0, "password_hash": 0}).sort("created_at", -1).to_list(5000)
    return users


@api.patch("/users/{uid}/role")
async def update_user_role(uid: str, data: RoleUpdateIn, master: dict = Depends(require_master)):
    role = data.role
    _prev = await db.users.find_one({"id": uid}, {"_id": 0, "email": 1, "role": 1, "unit_id": 1})
    await audit(master, "mudar_papel", {"target": (_prev or {}).get("email"), "de": (_prev or {}).get("role"),
                                        "para": role, "unit_id": data.unit_id, "barber_id": data.barber_id})
    if role not in VALID_ROLES: raise HTTPException(400, "Papel inválido")
    user = await db.users.find_one({"id": uid}, {"_id": 0})
    if not user: raise HTTPException(404, "Usuário não encontrado")
    if user["email"] in T.MASTER_EMAILS and role != "master":
        raise HTTPException(400, "Masters padrão não podem ser rebaixados")
    upd = {"role": role}
    if role == "recepcionista":
        if data.unit_id not in T.UNIT_INDEX: raise HTTPException(400, "Escolha a unidade da recepcionista")
        upd["unit_id"] = data.unit_id
    await db.users.update_one({"id": uid}, {"$set": upd})
    # Login de barbeiro ligado ao perfil (agenda, comandas e comissão dele)
    await db.barbers.update_many({"user_id": uid}, {"$set": {"user_id": None}})
    if role == "barbeiro" and data.barber_id:
        b = await db.barbers.find_one({"id": data.barber_id}, {"_id": 0})
        if not b: raise HTTPException(400, "Perfil de barbeiro inválido")
        await db.barbers.update_one({"id": b["id"]}, {"$set": {"user_id": uid}})
        await db.users.update_one({"id": uid}, {"$set": {"unit_id": b["unit_id"], "barber_id": b["id"]}})
    return {"ok": True}


# ---------------- Pay existing appointment ----------------
@api.post("/appointments/{aid}/pay")
async def pay_appointment(aid: str, request: Request, user: dict = Depends(get_current_user)):
    appt = await db.appointments.find_one({"id": aid}, {"_id": 0})
    if not appt: raise HTTPException(404, "Agendamento não encontrado")
    if appt["user_id"] != user["id"] and user["role"] not in ("master", "admin"):
        raise HTTPException(403, "Não autorizado")
    if appt.get("paid"): raise HTTPException(400, "Agendamento já quitado")
    service = await db.services.find_one({"id": appt["service_id"]}, {"_id": 0})
    if not service or not service.get("lookup_key"):
        raise HTTPException(400, "Serviço não possui preço online")
    body = await request.json()
    origin = body.get("origin_url") or ""
    try:
        prices = stripe.Price.list(lookup_keys=[service["lookup_key"]], active=True, limit=1).data
    except Exception as e:
        logger.error(f"Stripe list: {e}")
        raise HTTPException(400, "Falha no provedor de pagamento")
    if not prices: raise HTTPException(404, "Preço não encontrado no Stripe")
    price = prices[0]
    try:
        session = stripe.checkout.Session.create(
            line_items=[{"price": price.id, "quantity": 1}],
            mode="payment",
            success_url=f"{origin}/payment/success?session_id={{CHECKOUT_SESSION_ID}}",
            cancel_url=f"{origin}/payment/cancel",
            metadata={"user_id": user["id"], "lookup_key": service["lookup_key"], "appointment_id": aid},
            customer_email=user["email"],
        )
    except Exception as e:
        logger.error(f"Stripe create: {e}")
        raise HTTPException(400, "Falha ao criar sessão")
    await db.payment_transactions.insert_one({
        "session_id": session.id, "user_id": user["id"], "user_email": user["email"],
        "lookup_key": service["lookup_key"], "appointment_id": aid,
        "amount": (price.unit_amount or 0) / 100.0, "currency": price.currency,
        "mode": "payment", "status": "initiated", "payment_status": "pending",
        "created_at": now_iso(), "updated_at": now_iso(),
    })
    return {"checkout_url": session.url, "session_id": session.id}


# ---------------- Cash closing ----------------
@api.get("/cash-closing")
async def list_closings(month: Optional[str] = None, unit_id: Optional[str] = None,
                        master: dict = Depends(require_front)):
    unit_id = unit_scope(master, unit_id)
    q = {}
    if month: q["date"] = {"$regex": f"^{month}"}
    if unit_id: q["unit_id"] = unit_id
    return await db.cash_closings.find(q, {"_id": 0}).sort([("date", -1)]).to_list(500)


@api.get("/cash-closing/day")
async def closing_day(date: str, unit_id: str, master: dict = Depends(require_front)):
    check_unit(master, unit_id)
    unit = T.UNIT_INDEX.get(unit_id)
    if not unit: raise HTTPException(404, "Unidade inválida")
    # Registered income + expense for that day and unit
    agg = await db.finance.aggregate([
        {"$match": {"date": date, "unit_id": unit_id}},
        {"$group": {"_id": {"kind": "$kind", "method": "$method"}, "sum": {"$sum": "$amount"}}}
    ]).to_list(50)
    by_method = {"pix": 0.0, "dinheiro": 0.0, "credito": 0.0, "debito": 0.0, "cartao": 0.0, "outros": 0.0}
    income_total = 0.0; expense_total = 0.0
    for r in agg:
        kind = r["_id"]["kind"]; m = (r["_id"].get("method") or "outros")
        if kind == "income":
            income_total += r["sum"]
            key = m if m in by_method else "outros"
            by_method[key] = by_method.get(key, 0) + r["sum"]
        else:
            expense_total += r["sum"]
    existing = await db.cash_closings.find_one({"date": date, "unit_id": unit_id}, {"_id": 0})
    # Cada lançamento do dia (entradas e saídas) e cada atendimento, para acompanhar ao longo do dia
    fin_keys = {"_id": 0, "id": 1, "kind": 1, "category": 1, "description": 1, "amount": 1, "method": 1,
                "created_at": 1, "source": 1, "barber_name": 1}
    lanc = await db.finance.find({"date": date, "unit_id": unit_id}, fin_keys).sort("created_at", 1).to_list(2000)
    atend = []
    for c in await db.comandas.find({"date": date, "unit_id": unit_id, "status": {"$ne": "cancelled"}},
                                    {"_id": 0}).sort("created_at", 1).to_list(500):
        t = _totals(c)
        atend.append({"id": c["id"], "number": c.get("number"), "kind_label": c.get("kind_label"),
                      "status": c.get("status"), "user_name": c.get("user_name"), "barber_name": c.get("barber_name"),
                      "items": " + ".join(f"{i.get('qty', 1)}x {i['name']}" if i.get("kind") == "product" else i["name"]
                                          for i in c.get("items") or []),
                      "plano": any(i.get("included") for i in c.get("items") or []),
                      "total": t.get("total", 0), "due": t.get("due", 0), "method": c.get("payment_method"),
                      "created_at": c.get("created_at"), "paid_at": c.get("paid_at")})
    sem_unidade = []
    if master.get("role") in ("master", "admin"):
        sem_unidade = await db.finance.find({"date": date, "unit_id": None}, fin_keys).sort("created_at", 1).to_list(500)
    return {"date": date, "unit_id": unit_id, "unit_name": unit.name,
            "registered_income": income_total, "registered_by_method": by_method,
            "registered_expense": expense_total,
            "lancamentos": lanc, "atendimentos": atend, "sem_unidade": sem_unidade,
            "existing": existing}


class FinanceUnitIn(BaseModel):
    unit_id: str


@api.post("/finance/{fid}/unit")
async def finance_set_unit(fid: str, data: FinanceUnitIn, master: dict = Depends(require_master)):
    """Master: diz em qual unidade entrou um lançamento que ficou sem unidade (ex.: plano pago no painel)."""
    u = T.UNIT_INDEX.get(data.unit_id)
    if not u: raise HTTPException(400, "Unidade inválida")
    r = await db.finance.update_one({"id": fid}, {"$set": {"unit_id": u.id, "unit_name": u.name}})
    if not r.matched_count: raise HTTPException(404, "Lançamento não encontrado")
    await audit(master, "lancamento_unidade", {"target": fid, "unidade": u.name})
    return {"ok": True}


@api.post("/cash-closing")
async def create_closing(data: CashClosingIn, master: dict = Depends(require_front)):
    check_unit(master, data.unit_id)
    unit = T.UNIT_INDEX.get(data.unit_id)
    if not unit: raise HTTPException(404, "Unidade inválida")
    agg = await db.finance.aggregate([
        {"$match": {"date": data.date, "unit_id": data.unit_id, "kind": "income"}},
        {"$group": {"_id": None, "sum": {"$sum": "$amount"}}}
    ]).to_list(1)
    registered = agg[0]["sum"] if agg else 0.0
    counted = data.counted_pix + data.counted_cash + data.counted_card
    diff = counted - registered
    doc = {
        "id": str(uuid.uuid4()), "date": data.date, "unit_id": data.unit_id, "unit_name": unit.name,
        "counted_pix": data.counted_pix, "counted_cash": data.counted_cash, "counted_card": data.counted_card,
        "counted_total": counted, "registered_total": registered, "diff": diff,
        "notes": data.notes, "closed_by": master["name"], "closed_at": now_iso(),
    }
    await db.cash_closings.update_one(
        {"date": data.date, "unit_id": data.unit_id}, {"$set": doc}, upsert=True)
    doc.pop("_id", None); return doc


# ---------------- Commission report ----------------
async def _commission_rows(month: Optional[str] = None, ini: Optional[str] = None, fim: Optional[str] = None,
                           unit_ids: Optional[list] = None) -> list:
    """Comissão = % do barbeiro sobre serviços (agenda + fila) + % de cada produto vendido.
    Período: o mês inteiro (month) ou de ini a fim. unit_ids: só essas unidades (None = todas)."""
    dq = {"$gte": ini, "$lte": fim} if ini and fim else {"$regex": f"^{month}"}
    uq = {"unit_id": {"$in": list(unit_ids)}} if unit_ids else {}
    barbers = {b["id"]: b for b in await db.barbers.find({}, {"_id": 0}).to_list(500)}
    acc = {}

    def row(bid, name):
        if bid not in acc:
            acc[bid] = {"barber_id": bid, "barber_name": (barbers.get(bid) or {}).get("name") or name, "atendimentos": 0, "receita": 0.0,
                        "produtos_qtd": 0, "produtos_receita": 0.0, "comissao_produtos": 0.0}
        return acc[bid]

    pipe = [{"$match": {"date": dq, "status": "completed", **uq}},
            {"$group": {"_id": {"barber_id": "$barber_id", "barber_name": "$barber_name"},
                        "n": {"$sum": 1}, "v": {"$sum": "$service_price"}}}]
    for r in await db.appointments.aggregate(pipe).to_list(500):
        x = row(r["_id"].get("barber_id"), r["_id"].get("barber_name"))
        x["atendimentos"] += r["n"]; x["receita"] += float(r["v"] or 0)
    pipe = [{"$match": {"date": dq, "status": "done", "barber_id": {"$ne": None}, **uq}},
            {"$group": {"_id": {"barber_id": "$barber_id", "barber_name": "$barber_name"},
                        "n": {"$sum": 1}, "v": {"$sum": "$service_price"}}}]
    for r in await db.queue.aggregate(pipe).to_list(500):
        x = row(r["_id"].get("barber_id"), r["_id"].get("barber_name"))
        x["atendimentos"] += r["n"]; x["receita"] += float(r["v"] or 0)
    async for sale in db.product_sales.find({"date": dq, **uq}, {"_id": 0}):
        if sale.get("barber_id"):
            x = row(sale["barber_id"], sale.get("barber_name"))
        elif sale.get("seller_id"):   # venda no balcão pela recepção: comissão de quem vendeu
            x = row(f"vendedor:{sale['seller_id']}", f"{sale.get('seller_name') or 'Recepção'} (vendas)")
            x.setdefault("unit_id", sale.get("unit_id"))
        else:
            continue
        x["produtos_qtd"] += int(sale.get("quantity") or 0)
        x["produtos_receita"] += float(sale.get("total") or 0)
        x["comissao_produtos"] += float(sale.get("commission") or 0)

    # Serviços do plano (sem custo): contam como atendimento, NÃO geram comissão (só ficha no repasse)
    plano = {}
    async for c in db.comandas.find({"status": {"$in": ["awaiting_payment", "paid"]}, "date": dq, **uq}, {"_id": 0}):
        n = sum(1 for i in c.get("items") or [] if i.get("kind") == "service" and i.get("included"))
        if n and c.get("barber_id"):
            plano[c["barber_id"]] = plano.get(c["barber_id"], 0) + n
            row(c["barber_id"], c.get("barber_name"))
    async for x in db.queue.find({"status": "done", "included": True, "comanda_id": {"$exists": False},
                                  "date": dq, "barber_id": {"$ne": None}, **uq}, {"_id": 0}):
        plano[x["barber_id"]] = plano.get(x["barber_id"], 0) + 1
    async for a in db.appointments.find({"status": "completed", "comanda_id": {"$exists": False},
                                         "date": dq, **uq}, {"_id": 0}):
        n = sum(1 for i in a.get("items") or [] if i.get("included"))
        if n and a.get("barber_id"): plano[a["barber_id"]] = plano.get(a["barber_id"], 0) + n

    vales = {}
    async for v in db.finance.find({"date": dq, "kind": "expense",
                                    "category": VALE_CATEGORY, "barber_id": {"$ne": None}, **uq}, {"_id": 0}):
        vales[v["barber_id"]] = vales.get(v["barber_id"], 0.0) + float(v.get("amount") or 0)
        row(v["barber_id"], v.get("barber_name") or (barbers.get(v["barber_id"]) or {}).get("name"))

    out = []
    for bid, x in acc.items():
        bprof = barbers.get(bid) or {}
        pct = float(bprof.get("commission_pct", 40.0)) if bprof else 0.0
        uid_ = bprof.get("unit_id") or x.pop("unit_id", None)
        unit = T.UNIT_INDEX.get(uid_) if uid_ else None
        com_serv = round(x["receita"] * pct / 100.0, 2)
        out.append({**x, "receita": round(x["receita"], 2), "produtos_receita": round(x["produtos_receita"], 2),
                    "comissao_produtos": round(x["comissao_produtos"], 2),
                    "unit_name": unit.name if unit else None, "commission_pct": pct, "photo": bprof.get("photo"),
                    "comissao_servicos": com_serv,
                    "comissao": round(com_serv + x["comissao_produtos"], 2),
                    "vales": round(vales.get(bid, 0.0), 2),
                    "atend_plano": plano.get(bid, 0),
                    "a_receber": round(com_serv + x["comissao_produtos"] - vales.get(bid, 0.0), 2)})
    out.sort(key=lambda r: -r["comissao"])
    return out


@api.get("/dashboard/commission")
async def commission_report(month: Optional[str] = None, master: dict = Depends(require_master)):
    month = month or datetime.now(timezone.utc).date().isoformat()[:7]
    rows = await _commission_rows(month)
    total_receita = sum(r["receita"] + r["produtos_receita"] for r in rows)
    total_comissao = sum(r["comissao"] for r in rows)
    total_vales = round(sum(r.get("vales", 0) for r in rows), 2)
    return {"month": month, "rows": rows,
            "totals": {"receita": total_receita, "comissao": total_comissao, "vales": total_vales,
                       "a_receber": round(total_comissao - total_vales, 2)}}




# ---------------- Health ----------------
@api.get("/")
async def root():
    return {"message": "GestorBarber API", "ok": True}


# =====================================================================
# ---------------- Planos, assinaturas, PIX e cobrança ----------------
# =====================================================================
try:
    from zoneinfo import ZoneInfo
    _TZ = ZoneInfo("America/Recife")
except Exception:  # pragma: no cover
    _TZ = timezone(timedelta(hours=-3))

T.PIX_KEY = os.environ.get("PIX_KEY", "")
T.PIX_MERCHANT = os.environ.get("PIX_MERCHANT_NAME", "") or T.EMAIL_FROM_NAME
T.PIX_CITY = os.environ.get("PIX_CITY", "")
T.REMINDER_DAYS_BEFORE = int(os.environ.get("REMINDER_DAYS_BEFORE", "3"))

DEFAULT_PLANS = [
    {"id": "essencial", "name": "Essencial", "price": 49.99, "order": 1,
     "benefits": ["Barba ilimitada", "5% off nos produtos", "Fila"]},
    {"id": "premium", "name": "Premium", "price": 69.99, "order": 2,
     "benefits": ["Cortes ilimitados", "5% off nos produtos", "Agendamento", "Fila"]},
    {"id": "vip", "name": "VIP", "price": 100.00, "order": 3,
     "benefits": ["Corte + barba", "5% off nos produtos", "Agendamento", "Fila"]},
]
# Serviços que cada plano cobre (sem custo para assinante em dia). Editável no painel.
DEFAULT_PLAN_INCLUDES = {
    "essencial": ["Barba"],
    "premium": ["Corte de Cabelo"],
    "vip": ["Corte de Cabelo", "Barba", "Corte de Cabelo + Barba"],
}
if VZ:   # planos de assinatura do ramo (psicologia e clínica começam sem planos)
    DEFAULT_PLANS, DEFAULT_PLAN_INCLUDES = planos_padrao(), plano_cobre_padrao()


def _norm(s: str) -> str:
    import unicodedata
    return unicodedata.normalize("NFKD", (s or "")).encode("ascii", "ignore").decode().lower().strip()


async def _uso_mes(user_id: str, servico: str) -> int:
    """Quantas vezes o serviço da cota já saiu pelo plano neste mês (comandas recebidas)."""
    alvo = _norm(servico); mes = today_local().isoformat()[:7]
    n = 0
    for c in await db.comandas.find({"user_id": user_id, "status": "paid", "date": {"$regex": f"^{mes}"}},
                                    {"_id": 0, "items": 1}).to_list(500):
        for i in c.get("items") or []:
            if i.get("kind") != "service" or float(i.get("price") or 0) > 0: continue
            if alvo in [_norm(x) for x in (i.get("name") or "").split("+")] or _norm(i.get("name")) == alvo:
                n += int(i.get("qty") or 1)
    return n


DIAS_SEMANA_CURTOS = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"]


def _dias_plano(plan: Optional[dict]) -> List[int]:
    """Dias da semana em que o plano pode ser usado (0 = segunda ... 6 = domingo). Vazio = todos os dias."""
    out = []
    for x in (plan or {}).get("dias_semana") or []:
        try: v = int(x)
        except Exception: continue
        if 0 <= v <= 6 and v not in out: out.append(v)
    return sorted(out)


def _limpar_dias(v) -> List[int]:
    dias = _dias_plano({"dias_semana": v or []})
    return [] if len(dias) == 7 else dias


def _plano_vale_no_dia(plan: Optional[dict], day_iso: Optional[str] = None) -> bool:
    dias = _dias_plano(plan)
    if not dias or len(dias) == 7: return True
    try: d = date_cls.fromisoformat((day_iso or "")[:10])
    except Exception: d = today_local()
    return d.weekday() in dias


def _dias_plano_texto(plan: Optional[dict]) -> str:
    dias = _dias_plano(plan)
    if not dias or len(dias) == 7: return "todos os dias"
    nomes = [DIAS_SEMANA_CURTOS[d] for d in dias]
    return nomes[0] if len(nomes) == 1 else ", ".join(nomes[:-1]) + " e " + nomes[-1]


async def _bloqueio_dia_plano(user_id: Optional[str], day_iso: Optional[str]) -> Optional[str]:
    """Plano em dia que não vale neste dia da semana: devolve a mensagem para o cliente."""
    if not user_id: return None
    sub = await db.subscriptions.find_one({"user_id": user_id, "status": "regular"}, {"_id": 0})
    if not sub or is_overdue(sub): return None
    plan = await db.plans.find_one({"id": sub["plan_id"]}, {"_id": 0}) or {}
    if _plano_vale_no_dia(plan, day_iso): return None
    return (f"Seu plano {plan.get('name') or ''} vale só {_dias_plano_texto(plan)}. Escolha um desses dias "
            "ou cancele e faça um novo agendamento pagando o serviço.")


async def price_for(user: dict, service: dict, day: Optional[str] = None) -> tuple:
    """(preço para este cliente, incluso no plano?). Assinante em dia não paga o que o plano cobre,
    nos dias da semana em que o plano vale (day = data do atendimento; sem data, hoje)."""
    price = float(service.get("price") or 0)
    # Vale para qualquer pessoa com plano (inclusive quem também é da equipe e assina o plano).
    if not user or not user.get("id"):
        return price, False
    sub = await db.subscriptions.find_one({"user_id": user["id"], "status": "regular"}, {"_id": 0})
    if not sub or is_overdue(sub):
        return price, False
    plan = await db.plans.find_one({"id": sub["plan_id"]}, {"_id": 0}) or {}
    if not _plano_vale_no_dia(plan, day):
        return price, False
    included = {_norm(x) for x in (plan.get("included_services") or DEFAULT_PLAN_INCLUDES.get(sub["plan_id"], []))}
    extras = dict(plan.get("quota") or {})
    extras.update((plan.get("cpf_extras") or {}).get(re.sub(r"\D", "", user.get("cpf") or ""), {}))
    for nome, limite in extras.items():   # ex.: 3 pigmentações por mês (por CPF no plano exclusivo)
        if await _uso_mes(user["id"], nome) < int(limite or 0): included.add(_norm(nome))
    if _norm(service.get("name")) in included:
        return 0.0, True
    # Combo (ex.: "Corte de Cabelo + Barba"): o que o plano cobre sai sem custo, cobra só o resto
    partes = [p.strip() for p in (service.get("name") or "").split("+") if p.strip()]
    if len(partes) > 1 and any(_norm(p) in included for p in partes):
        cobrar = incluso = 0.0
        achou_todos = True
        for p in partes:
            s2 = await db.services.find_one({"name": {"$regex": f"^\\s*{re.escape(p)}\\s*$", "$options": "i"}},
                                            {"_id": 0, "price": 1})
            if not s2:
                achou_todos = False
                continue
            if _norm(p) in included: incluso += float(s2.get("price") or 0)
            else: cobrar += float(s2.get("price") or 0)
        valor = cobrar if achou_todos else max(price - incluso, 0.0)
        return round(min(valor, price), 2), False
    return price, False


async def _plan_info(user_id: Optional[str]) -> Optional[dict]:
    """Plano do cliente para a equipe: nome, situação e serviços sem custo."""
    if not user_id: return None
    sub = await db.subscriptions.find_one({"user_id": user_id, "status": {"$in": ["regular", "atrasado"]}}, {"_id": 0})
    if not sub: return None
    plan = await db.plans.find_one({"id": sub["plan_id"]}, {"_id": 0}) or {}
    overdue = sub.get("status") == "atrasado" or is_overdue(sub)
    u = await db.users.find_one({"id": user_id}, {"_id": 0, "cpf": 1}) or {}
    ex = dict(plan.get("quota") or {})
    ex.update((plan.get("cpf_extras") or {}).get(re.sub(r"\D", "", u.get("cpf") or ""), {}))
    extras = [{"service": k, "limite": int(v), "usados": await _uso_mes(user_id, k)} for k, v in ex.items()]
    return {"plan_id": sub["plan_id"], "plan_name": plan.get("name") or sub["plan_id"], "extras": extras,
            "status": "atrasado" if overdue else "regular", "due_date": sub.get("due_date"),
            "benefits": plan.get("benefits") or [],
            "dias_semana": _dias_plano(plan), "dias_texto": _dias_plano_texto(plan), "vale_hoje": _plano_vale_no_dia(plan),
            "included_services": [] if (overdue or not _plano_vale_no_dia(plan)) else list(plan.get("included_services") or DEFAULT_PLAN_INCLUDES.get(sub["plan_id"], []))}


async def _with_plan(items: list) -> list:
    cache = {}
    for x in items:
        uid = x.get("user_id")
        if uid not in cache: cache[uid] = await _plan_info(uid)
        x["plan"] = cache[uid]
    return items


async def _services_for(client: dict) -> list:
    """Todos os serviços com o preço para este cliente e se é sem custo (incluso no plano)."""
    order = {"principal": 0, "extra": 1}
    out = []
    for svc in await db.services.find({}, {"_id": 0}).to_list(200):
        price, included = await price_for(client, svc)
        out.append({"id": svc["id"], "name": svc["name"], "category": svc.get("category") or "principal",
                    "duration_min": svc.get("duration_min"), "price": price, "included": included,
                    "order": svc.get("order", 99)})
    out.sort(key=lambda x: (order.get(x["category"], 0), x["order"], x["name"]))
    return out


PAY_METHODS = ("pix", "dinheiro", "credito", "debito", "cartao")
METHOD_LABEL = {"pix": "PIX", "dinheiro": "Dinheiro", "credito": "Crédito", "debito": "Débito", "cartao": "Cartão"}


async def _book_charge_income(coll: str, doc: dict, date: Optional[str] = None, source: str = "manual"):
    """Lança no caixa um atendimento recebido (uma única vez), na data do recebimento."""
    amount = float(doc.get("service_price") or 0)
    if amount <= 0: return
    r = await db[coll].update_one({"id": doc["id"], "finance_booked": {"$ne": True}}, {"$set": {"finance_booked": True}})
    if not r.modified_count: return
    fe = FinanceEntry(kind="income", category="Atendimento" if coll == "appointments" else "Atendimento (fila)",
                      description=f"{doc.get('service_name')} · {doc.get('user_name')}",
                      amount=amount, unit_id=doc.get("unit_id"), unit_name=doc.get("unit_name"),
                      method=doc.get("payment_method"), date=date or today_local().isoformat(), source=source).model_dump()
    await db.finance.insert_one(fe)


async def pending_charges(user_id: str) -> list:
    """Atendimentos com valor ainda não pago (agenda e fila)."""
    out = []
    for c in await db.comandas.find({"user_id": user_id, "status": "awaiting_payment"}, {"_id": 0}).to_list(100):
        t = _totals(c)
        if t["due"] <= 0: continue
        out.append({"kind": "comanda", "id": c["id"], "description": f"Comanda #{c.get('number')} · " +
                    " + ".join(f"{i['name']}" for i in c["items"]) + f" · {c['barber_name']}", "date": c.get("date"),
                    "time": None, "unit_id": c.get("unit_id"), "unit_name": c.get("unit_name"),
                    "amount": t["due"], "status": "awaiting_payment", "payment_status": "pending"})
    for a in await db.appointments.find({"user_id": user_id, "paid": {"$ne": True}, "service_price": {"$gt": 0},
                                         "comanda_id": {"$exists": False},
                                         "status": {"$in": ["confirmed", "completed"]}}, {"_id": 0}).to_list(200):
        out.append({"kind": "appointment", "id": a["id"], "description": a["service_name"], "date": a["date"],
                    "time": a.get("time"), "unit_id": a.get("unit_id"), "unit_name": a.get("unit_name"),
                    "amount": a["service_price"], "status": a["status"],
                    "payment_status": a.get("payment_status") or "pending"})
    for q in await db.queue.find({"user_id": user_id, "status": "done", "paid": False, "service_price": {"$gt": 0},
                                  "comanda_id": {"$exists": False}},
                                 {"_id": 0}).to_list(200):
        out.append({"kind": "queue", "id": q["id"], "description": f"{q['service_name']} (fila)", "date": q.get("date"),
                    "time": None, "unit_id": q.get("unit_id"), "unit_name": q.get("unit_name"),
                    "amount": q["service_price"], "status": "done", "payment_status": "pending"})
    out.sort(key=lambda x: (x.get("date") or ""), reverse=True)
    return out
SUB_STATUSES = ("regular", "atrasado", "pendente", "cancelado")
BILLING_TYPES = ("Manual", "Site-Pix", "Site-Crédito")
ONLINE_SOURCES = ("infinitepay", "pagarme", "site")


def _norm_billing(v: Optional[str]) -> str:
    """Cobrança do plano: Manual, Site-Pix ou Site-Crédito (nomes antigos são convertidos)."""
    if v in BILLING_TYPES: return v
    t = (v or "").strip().lower().replace("é", "e").replace("ã", "a")
    if "pix" in t: return "Site-Pix"
    if any(k in t for k in ("cashpag", "cartao", "credito", "card")): return "Site-Crédito"
    return "Manual"


def _billing_from_payment(source: str, method: Optional[str]) -> str:
    """Por onde o cliente pagou: no site (Pix ou crédito) ou manual (recepção / painel)."""
    if source in ONLINE_SOURCES:
        return "Site-Pix" if (method or "").lower() == "pix" else "Site-Crédito"
    return "Manual"


def today_local() -> "datetime.date":
    return datetime.now(_TZ).date()


def add_month(d):
    """Mesmo dia no mês seguinte (31/01 → 28/02 ou 29/02)."""
    y, m = (d.year + 1, 1) if d.month == 12 else (d.year, d.month + 1)
    import calendar
    return d.replace(year=y, month=m, day=min(d.day, calendar.monthrange(y, m)[1]))


def _ascii_upper(s: str, n: int) -> str:
    import unicodedata
    s = unicodedata.normalize("NFKD", s).encode("ascii", "ignore").decode()
    return re.sub(r"[^A-Za-z0-9 ]", "", s).upper()[:n] or "X"


def _crc16(payload: str) -> str:
    crc = 0xFFFF
    for b in payload.encode("utf-8"):
        crc ^= b << 8
        for _ in range(8):
            crc = ((crc << 1) ^ 0x1021) if crc & 0x8000 else crc << 1
            crc &= 0xFFFF
    return f"{crc:04X}"


def pix_payload(amount: Optional[float] = None, txid: str = "***") -> str:
    """BR Code PIX estático (copia e cola) padrão Banco Central."""
    def f(i, v): return f"{i}{len(v):02d}{v}"
    mai = f("00", "br.gov.bcb.pix") + f("01", T.PIX_KEY)
    txid = re.sub(r"[^A-Za-z0-9]", "", txid or "")[:25] or "***"
    p = (f("00", "01") + f("26", mai) + f("52", "0000") + f("53", "986")
         + (f("54", f"{float(amount):.2f}") if amount else "")
         + f("58", "BR") + f("59", _ascii_upper(T.PIX_MERCHANT, 25)) + f("60", _ascii_upper(T.PIX_CITY, 15))
         + f("62", f("05", txid)) + "6304")
    return p + _crc16(p)


def pix_qr_data_uri(payload: str) -> Optional[str]:
    try:
        import segno  # pip install segno
        return segno.make(payload, error="m").svg_data_uri(scale=6, border=2, dark="#000000", light="#FFFFFF")
    except Exception as e:
        logger.warning(f"QR PIX indisponível (instale 'segno'): {e}")
        return None


def _brl(v) -> str:
    return f"R$ {float(v):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


def _date_br(iso: str) -> str:
    return f"{iso[8:10]}/{iso[5:7]}/{iso[0:4]}" if iso and len(iso) >= 10 else (iso or "-")


async def get_plan(pid: str) -> Optional[dict]:
    return await db.plans.find_one({"id": pid}, {"_id": 0})


async def get_subscription(user_id: str) -> Optional[dict]:
    return await db.subscriptions.find_one(
        {"user_id": user_id, "status": {"$ne": "cancelado"}}, {"_id": 0})


async def ensure_not_overdue(user: dict):
    """Cliente com plano atrasado não agenda nem entra na fila."""
    if user.get("role") in ("master", "admin", "barbeiro", "recepcionista"):
        return
    sub = await get_subscription(user["id"])
    if sub and is_overdue(sub):
        raise HTTPException(403, "Seu plano está em atraso. Regularize o pagamento para agendar ou entrar na fila.")


def is_overdue(sub: dict) -> bool:
    """Atrasado = vencimento já passou e não foi pago. No próprio dia do vencimento ainda está em dia."""
    if sub.get("status") in ("pendente", "cancelado"):
        return False
    return bool(sub.get("due_date")) and sub["due_date"] < today_local().isoformat()


def _sub_view(sub: Optional[dict], plan: Optional[dict]) -> Optional[dict]:
    if not sub: return None
    out = {**sub, "plan_name": plan["name"] if plan else sub.get("plan_id"),
           "benefits": plan.get("benefits", []) if plan else []}
    out.pop("card_setup_session", None)
    return out


class PlanUpdateIn(BaseModel):
    name: Optional[str] = None
    price: Optional[float] = None
    benefits: Optional[List[str]] = None
    included_services: Optional[List[str]] = None
    active: Optional[bool] = None
    exclusivo_cpfs: Optional[List[str]] = None   # plano exclusivo: só esses CPFs enxergam
    quota: Optional[Dict[str, int]] = None       # ex.: {"Pigmentação de Barba": 3} por mês
    cpf_extras: Optional[Dict[str, Dict[str, int]]] = None   # por CPF: até 3 serviços adicionais {serviço: qtd/mês}
    acrescimo_adicional: Optional[float] = None   # +R$ por serviço adicional além do 1º
    dias_semana: Optional[List[int]] = None       # dias em que o plano vale (0 = seg ... 6 = dom); vazio = todos


class SubscriptionIn(BaseModel):
    plan_id: str
    price: Optional[float] = None
    due_date: Optional[str] = None  # YYYY-MM-DD
    billing_type: Optional[str] = None
    status: Optional[str] = None


class ClientUpdateIn(BaseModel):
    name: Optional[str] = None
    email: Optional[str] = None
    phone: Optional[str] = None
    cpf: Optional[str] = None
    sem_cpf: bool = False
    birth_date: Optional[str] = None
    address: Optional[dict] = None


class PayIn(BaseModel):
    method: str = "pix"  # pix | dinheiro | cartao | stripe
    amount: Optional[float] = None
    unit_id: Optional[str] = None   # unidade onde o dinheiro entrou (aparece no Caixa do Dia dela)


class CardSetupIn(BaseModel):
    origin_url: str


class SellIn(BaseModel):
    unit_id: Optional[str] = None
    quantity: int = 1
    barber_id: Optional[str] = None
    method: Optional[str] = None
    subscriber_discount: bool = False


def _valid_iso(d: Optional[str]) -> bool:
    try: datetime.strptime(d or "", "%Y-%m-%d"); return True
    except Exception: return False


# ----- Planos -----
async def _usuario_opcional(request: Request) -> Optional[dict]:
    try:
        return await get_current_user(request)
    except HTTPException:
        return None


def _ve_plano(user: Optional[dict], plan: dict) -> bool:
    """Plano exclusivo: só o cliente dono (pelo CPF) e a equipe enxergam."""
    cpfs = plan.get("exclusivo_cpfs")
    if not cpfs: return True
    if not user: return False
    if user.get("role") in ("recepcionista", "master", "admin", "barbeiro"): return True
    return re.sub(r"\D", "", user.get("cpf") or "") in cpfs


# ---------------- Histórico de utilização (rastreio do cliente) ----------------
def _uso_de_comanda(c: dict) -> dict:
    serv = [i["name"] + (" (plano)" if i.get("included") else "") for i in c.get("items") or [] if i.get("kind") == "service"]
    prod = [f"{int(i.get('qty') or 1)}x {i['name']}" for i in c.get("items") or [] if i.get("kind") == "product"]
    pays = c.get("payments") or []
    return {"id": c["id"], "tipo": "Atendimento" if serv else "Compra", "origem": "Agendamento" if c.get("source") == "appointment" else "Fila",
            "date": c.get("date"), "at": c.get("paid_at") or c.get("finished_at") or c.get("created_at"),
            "unidade": c.get("unit_name"), "barbeiro": c.get("barber_name"), "numero": c.get("number"),
            "servicos": serv, "produtos": prod, "valor": float(c.get("total") or 0),
            "pagamento": "+".join(p.get("method", "") for p in pays) if len(pays) > 1 else c.get("payment_method")}


async def _usos(user_ids: Optional[list] = None, date_from: Optional[str] = None, date_to: Optional[str] = None) -> dict:
    """Utilizações por cliente: comandas recebidas + compras avulsas de produto."""
    per = {}
    dq = {**({"$gte": date_from} if date_from else {}), **({"$lte": date_to} if date_to else {})}
    qc = {"status": "paid", "user_id": {"$in": user_ids} if user_ids is not None else {"$ne": None}}
    if dq: qc["date"] = dq
    for c in await db.comandas.find(qc, {"_id": 0}).to_list(20000):
        per.setdefault(c["user_id"], []).append(_uso_de_comanda(c))
    qs = {"comanda_id": {"$exists": False}, "client_id": {"$in": user_ids} if user_ids is not None else {"$ne": None}}
    if dq: qs["date"] = dq
    vendas = {}
    for v in await db.product_sales.find(qs, {"_id": 0}).to_list(20000):
        k = v.get("venda_id") or v["id"]
        g = vendas.setdefault(k, {"id": k, "tipo": "Compra", "origem": "Venda avulsa", "date": v.get("date"), "at": v.get("created_at"),
                                  "unidade": T.UNIT_INDEX[v["unit_id"]].name if v.get("unit_id") in T.UNIT_INDEX else None,
                                  "barbeiro": v.get("barber_name") or v.get("seller_name"), "numero": None,
                                  "servicos": [], "produtos": [], "valor": 0.0, "pagamento": v.get("method"), "_uid": v["client_id"]})
        g["produtos"].append(f"{int(v.get('quantity') or 1)}x {v.get('item_name')}")
        g["valor"] = round(g["valor"] + float(v.get("total") or 0), 2)
    for g in vendas.values():
        per.setdefault(g.pop("_uid"), []).append(g)
    for lst in per.values():
        lst.sort(key=lambda x: (x.get("at") or x.get("date") or ""), reverse=True)
    return per


def _resumo_usos(lst: list) -> dict:
    ult = max((x.get("date") or "" for x in lst), default="") or None
    dias = (today_local() - datetime.strptime(ult, "%Y-%m-%d").date()).days if ult else None
    situ = "sem_uso" if dias is None else "ativo" if dias <= 30 else "pouco_ativo" if dias <= 60 else "inativo"
    return {"usos": len(lst), "atendimentos": sum(1 for x in lst if x["tipo"] == "Atendimento"),
            "compras": sum(1 for x in lst if x["tipo"] == "Compra"), "total_gasto": round(sum(x["valor"] for x in lst), 2),
            "ultima": ult, "dias_sem_vir": dias, "situacao": situ}


@api.get("/me/historico")
async def my_history(user: dict = Depends(get_current_user)):
    lst = (await _usos([user["id"]])).get(user["id"], [])
    return {**_resumo_usos(lst), "itens": lst}


@api.get("/historico/clientes")
async def clients_history(date_from: Optional[str] = None, date_to: Optional[str] = None,
                          user: dict = Depends(require_front)):
    per = await _usos(None, date_from, date_to)
    ativos = {s["user_id"]: s for s in await db.subscriptions.find({"status": {"$in": ["regular", "atrasado", "pendente"]}},
                                                                   {"_id": 0}).to_list(5000)}
    ids = set(per) | set(ativos)
    plans = {p["id"]: p.get("name") for p in await db.plans.find({}, {"_id": 0, "id": 1, "name": 1}).to_list(50)}
    users = {u["id"]: u for u in await db.users.find({"id": {"$in": list(ids)}, "role": "cliente"},
                                                     {"_id": 0, "id": 1, "name": 1, "phone": 1, "email": 1}).to_list(20000)}
    out = []
    for uid in ids:
        u = users.get(uid)
        if not u: continue
        sub = ativos.get(uid)
        out.append({"user_id": uid, "name": u.get("name"), "phone": u.get("phone"), "email": u.get("email"),
                    "plano": plans.get(sub["plan_id"], sub["plan_id"]) if sub else None, **_resumo_usos(per.get(uid, []))})
    out.sort(key=lambda x: (-x["usos"], x.get("name") or ""))
    return out


@api.get("/historico/clientes/{uid}")
async def client_history(uid: str, date_from: Optional[str] = None, date_to: Optional[str] = None,
                         user: dict = Depends(require_front)):
    lst = (await _usos([uid], date_from, date_to)).get(uid, [])
    return {**_resumo_usos(lst), "itens": lst}


@api.get("/plans")
async def list_plans(request: Request):
    user = await _usuario_opcional(request)
    todos = bool(user) and user.get("role") in ("master", "admin") and request.query_params.get("todos") == "1"
    plans = await db.plans.find({} if todos else {"active": {"$ne": False}}, {"_id": 0}).sort("order", 1).to_list(100)
    for p in plans: p["dias_texto"] = _dias_plano_texto(p)
    plans = [p for p in plans if _ve_plano(user, p)]
    equipe = bool(user) and user.get("role") in ("recepcionista", "master", "admin", "barbeiro")
    for p in plans:
        if not p.get("exclusivo_cpfs"): continue
        if not equipe:   # o cliente não vê a lista de CPFs; vê o preço do próprio CPF
            p["price"] = _preco_cpf(p, user.get("cpf"))
            p.pop("exclusivo_cpfs", None); p.pop("cpf_extras", None); continue
        p["precos_cpf"] = {d: _preco_cpf(p, d) for d in p["exclusivo_cpfs"]}
        nomes = {}
        for u in await db.users.find({"cpf": {"$in": p["exclusivo_cpfs"] + [f"{d[:3]}.{d[3:6]}.{d[6:9]}-{d[9:]}" for d in p["exclusivo_cpfs"]]}},
                                     {"_id": 0, "cpf": 1, "name": 1}).to_list(200):
            nomes[re.sub(r"\D", "", u.get("cpf") or "")] = u.get("name")
        p["exclusivo_nomes"] = nomes
    return plans


@api.put("/plans/{pid}")
async def update_plan(pid: str, data: PlanUpdateIn, master: dict = Depends(require_master)):
    upd = {k: v for k, v in data.model_dump().items() if v is not None}
    if "price" in upd and upd["price"] < 0: raise HTTPException(400, "Preço inválido")
    if "dias_semana" in upd: upd["dias_semana"] = _limpar_dias(upd["dias_semana"])
    if "exclusivo_cpfs" in upd:
        cpfs = []
        for c in upd["exclusivo_cpfs"]:
            d = re.sub(r"\D", "", c or "")
            if not d: continue
            if not cpf_valido(d): raise HTTPException(400, f"CPF inválido: {c}")
            if d not in cpfs: cpfs.append(d)
        plano = await get_plan(pid) or {}
        if not cpfs and plano.get("exclusivo"): raise HTTPException(400, "Informe ao menos um CPF para o plano exclusivo")
        upd["exclusivo_cpfs"] = cpfs
    if "cpf_extras" in upd:
        ex = {}
        for c, svs in upd["cpf_extras"].items():
            d = re.sub(r"\D", "", c or "")
            if not d: continue
            svs = {k: max(int(v or 0), 0) for k, v in (svs or {}).items() if k and int(v or 0) > 0}
            if len(svs) > 3: raise HTTPException(400, f"Máximo de 3 serviços adicionais por CPF ({c})")
            for k in svs:
                if not await db.services.find_one({"name": k}, {"_id": 0, "id": 1}):
                    raise HTTPException(400, f"Serviço não encontrado: {k}")
            ex[d] = svs
        if "exclusivo_cpfs" in upd: ex = {d: v for d, v in ex.items() if d in upd["exclusivo_cpfs"]}
        upd["cpf_extras"] = ex
    if "quota" in upd:
        upd["quota"] = {k: max(int(v or 0), 0) for k, v in upd["quota"].items() if k}
    if "acrescimo_adicional" in upd and upd["acrescimo_adicional"] < 0: raise HTTPException(400, "Acréscimo inválido")
    r = await db.plans.update_one({"id": pid}, {"$set": upd})
    if r.matched_count == 0: raise HTTPException(404, "Plano não encontrado")
    plano = await get_plan(pid)
    if plano and plano.get("exclusivo_cpfs"):
        await _sincronizar_precos_exclusivo(plano)
    return plano


class PlanCreateIn(BaseModel):
    name: str
    price: float
    benefits: List[str] = []
    included_services: List[str] = []
    dias_semana: List[int] = []              # dias em que o plano vale (0 = seg ... 6 = dom); vazio = todos
    quota: Optional[Dict[str, int]] = None   # ex.: {"Pigmentação de Barba": 2} por mês
    exclusivo_cpfs: List[str] = []           # vazio = plano aberto a todos


@api.post("/plans")
async def create_plan(data: PlanCreateIn, master: dict = Depends(require_master)):
    """Novo plano de assinatura da barbearia (ex.: Black, Família, Universitário)."""
    name = " ".join((data.name or "").split())
    if len(name) < 2: raise HTTPException(400, "Informe o nome do plano")
    if data.price < 0: raise HTTPException(400, "Preço inválido")
    if await db.plans.find_one({"name": {"$regex": f"^{re.escape(name)}$", "$options": "i"}}, {"_id": 0, "id": 1}):
        raise HTTPException(400, "Já existe um plano com esse nome")
    inc = []
    for n in data.included_services:
        sv = await db.services.find_one({"name": n}, {"_id": 0, "name": 1})
        if not sv: raise HTTPException(400, f"Serviço não encontrado: {n}")
        inc.append(sv["name"])
    cpfs = []
    for c in data.exclusivo_cpfs:
        d = re.sub(r"\D", "", c or "")
        if not d: continue
        if not cpf_valido(d): raise HTTPException(400, f"CPF inválido: {c}")
        if d not in cpfs: cpfs.append(d)
    pid, base, n = _slug(name), _slug(name), 2
    while await db.plans.find_one({"id": pid}, {"_id": 0, "id": 1}): pid = f"{base}-{n}"; n += 1
    last = await db.plans.find_one({}, {"_id": 0, "order": 1}, sort=[("order", -1)])
    doc = {"id": pid, "name": name, "price": round(float(data.price), 2), "order": int((last or {}).get("order") or 0) + 1,
           "benefits": [" ".join(b.split()) for b in data.benefits if b and b.strip()][:12], "included_services": inc,
           "quota": {k: max(int(v or 0), 0) for k, v in (data.quota or {}).items() if k and int(v or 0) > 0},
           "dias_semana": _limpar_dias(data.dias_semana), "active": True, "created_at": now_iso()}
    if cpfs: doc.update({"exclusivo_cpfs": cpfs, "exclusivo": True})
    await db.plans.insert_one(doc); doc.pop("_id", None)
    await audit(master, "criar_plano", {"target": name, "preco": doc["price"]})
    return doc


@api.delete("/plans/{pid}")
async def delete_plan(pid: str, master: dict = Depends(require_master)):
    """Exclui um plano sem assinantes. Com assinantes, desative (some do site) ou mova os clientes antes."""
    plano = await get_plan(pid)
    if not plano: raise HTTPException(404, "Plano não encontrado")
    n = await db.subscriptions.count_documents({"plan_id": pid, "status": {"$ne": "cancelado"}})
    if n: raise HTTPException(400, f"O plano {plano['name']} tem {n} assinante(s). Mova-os para outro plano ou desative o plano.")
    await db.plans.delete_one({"id": pid})
    await audit(master, "excluir_plano", {"target": plano["name"], "snapshot": plano})
    return {"ok": True}


# ----- Equipe: exportar/importar barbeiros (unidade, comissão, agenda) e acessos da equipe -----
TEAM_ROLES = ("barbeiro", "recepcionista")


@api.get("/admin/team/export")
async def team_export(master: dict = Depends(require_master)):
    from bson import json_util
    data = {"_meta": {"kind": "equipe", "exported_at": now_iso()},
            "barbers": await db.barbers.find({}, {"_id": 0}).to_list(1000),
            "users": await db.users.find({"role": {"$in": list(TEAM_ROLES)}}, {"_id": 0}).to_list(1000)}
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d_%H%M")
    return Response(content=json_util.dumps(data, ensure_ascii=False), media_type="application/json",
                    headers={"Content-Disposition": f'attachment; filename="equipe-barbearia-{stamp}.json"',
                             "Cache-Control": "no-store"})


class TeamImportIn(BaseModel):
    data: dict
    substituir: bool = True
    simular: bool = True


@api.post("/admin/team/import")
async def team_import(body: TeamImportIn, master: dict = Depends(require_master)):
    """Traz barbeiros (com unidade e comissão) e acessos da equipe de outro ambiente.
    Quem já existe (mesmo e-mail) mantém a senha. Com 'substituir', barbeiros fora do arquivo saem."""
    import json as _json
    from bson import json_util
    d = json_util.loads(_json.dumps(body.data or {}))  # converte datas no formato do export
    if (d.get("_meta") or {}).get("kind") != "equipe":
        raise HTTPException(400, "Arquivo inválido: use o arquivo gerado em 'Exportar equipe'.")
    barbers = [b for b in d.get("barbers") or [] if b.get("id") and b.get("name")]
    users = [u for u in d.get("users") or [] if u.get("email") and u.get("role") in TEAM_ROLES]
    bad_units = [b["name"] for b in barbers if b.get("unit_id") not in T.UNIT_INDEX]
    if bad_units:
        raise HTTPException(400, f"Unidade desconhecida para: {', '.join(bad_units)}")
    rep = {"barbeiros": len(barbers), "barbeiros_novos": 0, "barbeiros_atualizados": 0, "barbeiros_removidos": 0,
           "acessos_novos": 0, "acessos_atualizados": 0, "simulacao": body.simular,
           "lista": [{"nome": b["name"], "unidade": T.UNIT_INDEX[b["unit_id"]].name,
                      "comissao": b.get("commission_pct", 40.0)} for b in barbers]}
    idmap = {}
    for u in users:
        email = u["email"].strip().lower()
        cur = await db.users.find_one({"email": email}, {"_id": 0})
        if cur:
            idmap[u["id"]] = cur["id"]
            rep["acessos_atualizados"] += 1
            if not body.simular and cur["email"] not in T.MASTER_EMAILS and cur.get("role") not in ("master", "admin"):
                upd = {"role": u["role"], "name": u.get("name") or cur.get("name")}
                if u.get("unit_id"): upd["unit_id"] = u["unit_id"]
                if u.get("phone") and not cur.get("phone"): upd["phone"] = u["phone"]
                await db.users.update_one({"id": cur["id"]}, {"$set": upd})
        else:
            new_id = u["id"] if not await db.users.find_one({"id": u["id"]}) else str(uuid.uuid4())
            idmap[u["id"]] = new_id
            rep["acessos_novos"] += 1
            if not body.simular:
                doc = {**u, "id": new_id, "email": email}
                doc.pop("_id", None)
                if not doc.get("password_hash"):
                    doc["password_hash"] = bcrypt.hashpw(secrets.token_urlsafe(12).encode(), bcrypt.gensalt()).decode()
                    doc["must_change_password"] = True
                await db.users.insert_one(doc)
    keep_ids = set()
    for b in barbers:
        b = {k: v for k, v in b.items() if k != "_id"}
        if b.get("user_id"): b["user_id"] = idmap.get(b["user_id"], b["user_id"])
        b.setdefault("commission_pct", 40.0)
        keep_ids.add(b["id"])
        exists = await db.barbers.find_one({"id": b["id"]}, {"_id": 0, "id": 1})
        rep["barbeiros_atualizados" if exists else "barbeiros_novos"] += 1
        if not body.simular:
            await db.barbers.update_one({"id": b["id"]}, {"$set": b}, upsert=True)
    if not body.simular:
        await audit(master, "importar_equipe", {"substituir": body.substituir, "barbeiros": len(barbers),
                                                "snapshot_antes": await db.barbers.find({}, {"_id": 0}).to_list(500)})
    if body.substituir:
        others = await db.barbers.find({"id": {"$nin": list(keep_ids)}}, {"_id": 0, "id": 1, "name": 1}).to_list(1000)
        rep["barbeiros_removidos"] = len(others)
        rep["removidos_nomes"] = [o["name"] for o in others]
        if not body.simular and others:
            await db.barbers.delete_many({"id": {"$in": [o["id"] for o in others]}})
    return rep


# ----- Backup completo (para mudar de servidor) -----
@api.get("/admin/backup")
async def admin_backup(master: dict = Depends(require_master)):
    """Exporta todas as coleções em JSON (formato MongoDB Extended JSON). Só o master."""
    from bson import json_util
    data = {"_meta": {"exported_at": now_iso(), "db": _cur().DB_NAME, "by": master.get("email")}}
    for name in sorted(await db.list_collection_names()):
        if name.startswith("system."):
            continue
        data[name] = await db[name].find({}).to_list(None)
    body = json_util.dumps(data, ensure_ascii=False)
    stamp = datetime.now(timezone.utc).strftime("%Y-%m-%d_%H%M")
    return Response(content=body, media_type="application/json",
                    headers={"Content-Disposition": f'attachment; filename="backup-barbearia-{stamp}.json"',
                             "Cache-Control": "no-store"})


@api.post("/admin/restore")
async def admin_restore(request: Request, confirm: str = "", master: dict = Depends(require_master)):
    """Restaura o 'Backup completo' (JSON) neste banco. Usado na mudança de servidor.
    Substitui TODAS as coleções que estão no arquivo. Só o master, e com confirmação."""
    if (confirm or "").strip().upper() != "RESTAURAR":
        raise HTTPException(400, "Digite RESTAURAR para confirmar")
    from bson import json_util
    try:
        data = json_util.loads((await request.body()).decode("utf-8"))
    except Exception:
        raise HTTPException(400, "Arquivo inválido: use o JSON baixado em Equipe > Backup completo")
    if not isinstance(data, dict) or "users" not in data:
        raise HTTPException(400, "Este arquivo não parece um backup da barbearia")
    meta = data.pop("_meta", {}) or {}
    if not any(u.get("role") in ("master", "admin") for u in data.get("users") or []):
        raise HTTPException(400, "O backup não tem nenhuma conta master: restauração cancelada")
    res = {}
    for name, docs in data.items():
        if not isinstance(docs, list) or name.startswith("system."): continue
        await db[name].drop()
        for i in range(0, len(docs), 500):
            if docs[i:i + 500]: await db[name].insert_many(docs[i:i + 500], ordered=False)
        res[name] = len(docs)
    try:   # recria índices e roda as migrações que faltarem (todas são seguras de repetir)
        await seed(); await seed_plans()
    except Exception as e:
        logger.warning(f"restore/seed: {e}")
    logger.warning(f"Backup restaurado por {master.get('email')} (origem {meta.get('exported_at')}): {res}")
    return {"ok": True, "exportado_em": meta.get("exported_at"), "colecoes": res, "total": sum(res.values())}


# ----- PIX -----
@api.get("/pix")
async def pix(amount: Optional[float] = None, txid: Optional[str] = None,
              user: dict = Depends(get_current_user)):
    payload = pix_payload(amount, txid or "***")
    return {"key": T.PIX_KEY, "amount": amount, "payload": payload, "qr": pix_qr_data_uri(payload)}


# ----- Preços por cliente, pendências e recebimentos -----
@api.get("/me/service-prices")
async def my_service_prices(date: Optional[str] = None, user: dict = Depends(get_current_user)):
    """Preço de cada serviço para este cliente na data (sem data, hoje). Assinante em dia vê só o que o plano cobre
    (grátis) + extras; no dia da semana em que o plano não vale, vê e paga tudo normalmente."""
    sub = await db.subscriptions.find_one({"user_id": user["id"], "status": "regular"}, {"_id": 0})
    plan = (await db.plans.find_one({"id": sub["plan_id"]}, {"_id": 0}) or {}) if sub else {}
    em_dia = bool(sub) and not is_overdue(sub)
    fora_do_dia = em_dia and not _plano_vale_no_dia(plan, date)
    plan_member = em_dia and not fora_do_dia
    out = {}
    for svc in await db.services.find({}, {"_id": 0}).to_list(500):
        price, inc = await price_for(user, svc, date)
        cat = svc.get("category") or "principal"
        out[svc["id"]] = {"price": price, "included": inc,
                          "visible": (not plan_member) or inc or cat == "extra"}
    return {"plan_member": plan_member, "plan_id": sub["plan_id"] if sub else None, "prices": out,
            "plano_fora_do_dia": fora_do_dia, "plano_nome": plan.get("name"), "dias_plano": _dias_plano_texto(plan)}


@api.get("/me/pending")
async def my_pending(user: dict = Depends(get_current_user)):
    return await pending_charges(user["id"])


@api.post("/charges/{kind}/{cid}/pay")
async def charge_pay(kind: str, cid: str, data: ChargePayIn, user: dict = Depends(require_staff)):
    """Recebe um atendimento que ficou para pagar depois (agenda, fila ou comanda)."""
    if data.method not in PAY_METHODS: raise HTTPException(400, "Forma de pagamento inválida")
    if kind == "comanda":
        if user.get("role") == "barbeiro": raise HTTPException(403, "Quem recebe a comanda é a recepção")
        c = await db.comandas.find_one({"id": cid}, {"_id": 0})
        if not c: raise HTTPException(404, "Comanda não encontrada")
        check_unit(user, c.get("unit_id"))
        await _settle_comanda(c, data.method, METHOD_LABEL.get(data.method), user["id"])
        return {"ok": True}
    coll = {"appointment": "appointments", "queue": "queue"}.get(kind)
    if not coll: raise HTTPException(400, "Tipo inválido")
    doc = await db[coll].find_one({"id": cid}, {"_id": 0})
    if not doc: raise HTTPException(404, "Atendimento não encontrado")
    check_unit(user, doc.get("unit_id"))
    if doc.get("comanda_id"): raise HTTPException(400, "Este atendimento tem comanda. Receba pela tela Comandas.")
    if doc.get("paid"): return {"ok": True, "already": True}
    upd = {"paid": True, "payment_method": data.method, "payment_status": "paid", "paid_at": now_iso()}
    await db[coll].update_one({"id": cid}, {"$set": upd})
    await _book_charge_income(coll, {**doc, **upd})
    return {"ok": True}


# ----- Assinantes (painel) -----
@api.get("/subscriptions")
async def list_subscriptions(status: Optional[str] = None, master: dict = Depends(require_front)):
    q = {"status": status} if status else {"status": {"$ne": "cancelado"}}
    subs = await db.subscriptions.find(q, {"_id": 0}).sort("due_date", 1).to_list(5000)
    users = {u["id"]: u for u in await db.users.find(
        {"id": {"$in": [s["user_id"] for s in subs]}},
        {"_id": 0, "id": 1, "name": 1, "email": 1, "phone": 1}).to_list(5000)}
    plans = {p["id"]: p for p in await db.plans.find({}, {"_id": 0}).to_list(20)}
    out = []
    for s in subs:
        u = users.get(s["user_id"], {})
        v = _sub_view(s, plans.get(s.get("plan_id")))
        v.update({"user_name": u.get("name"), "user_email": u.get("email"), "user_phone": u.get("phone")})
        out.append(v)
    return out


async def _so_cliente(user: dict, uid: str) -> None:
    """Recepção mexe só em cadastro de cliente (não em barbeiro, recepção ou master)."""
    if user.get("role") in ("master", "admin"): return
    u = await db.users.find_one({"id": uid}, {"_id": 0, "role": 1})
    if u and u.get("role") != "cliente": raise HTTPException(403, "A recepção só altera cadastro de cliente")


@api.get("/clients/{uid}")
async def client_detail(uid: str, master: dict = Depends(require_front)):
    await _so_cliente(master, uid)
    u = await db.users.find_one({"id": uid}, {"_id": 0, "password_hash": 0})
    if not u: raise HTTPException(404, "Cliente não encontrado")
    sub = await get_subscription(uid)
    plan = await get_plan(sub["plan_id"]) if sub else None
    saiu = None
    if not sub:
        ult = await db.subscriptions.find_one({"user_id": uid, "status": "cancelado"}, {"_id": 0}, sort=[("updated_at", -1)])
        if ult:
            pl = await get_plan(ult.get("plan_id")) or {}
            saiu = {"plan_name": pl.get("name") or ult.get("plan_id"), "cancelled_at": ult.get("cancelled_at") or ult.get("updated_at"),
                    "cancelled_by": ult.get("cancelled_by"), "motivo": ult.get("cancel_reason")}
    return {"user": u, "subscription": _sub_view(sub, plan), "pending": await pending_charges(uid), "plano_anterior": saiu}


@api.put("/clients/{uid}")
async def client_update(uid: str, data: ClientUpdateIn, master: dict = Depends(require_front)):
    await _so_cliente(master, uid)
    upd = {k: v for k, v in data.model_dump().items() if v is not None}
    if upd.get("name"): upd["name"] = nome_proprio(upd["name"])
    if "email" in upd:   # trocar o e-mail (login) do cliente
        email = (upd["email"] or "").strip().lower()
        if not email: upd.pop("email")
        else:
            if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[^@\s]+", email): raise HTTPException(400, "E-mail inválido")
            if await db.users.find_one({"email": email, "id": {"$ne": uid}}, {"_id": 0, "id": 1}):
                raise HTTPException(400, "Este e-mail já está em uso por outro cadastro")
            upd["email"] = email
    if "cpf" in upd and not re.sub(r"\D", "", upd["cpf"] or ""): upd.pop("cpf")
    if data.sem_cpf and not re.sub(r"\D", "", data.cpf or ""):
        upd.pop("cpf", None)
        old = await db.users.find_one({"id": uid}, {"_id": 0, "cpf_ficticio": 1}) or {}
        upd.update({"cpf": None, "sem_cpf": True, "cpf_ficticio": old.get("cpf_ficticio") or await _novo_cpf_ficticio()})
    elif upd.get("cpf"):
        if not cpf_valido(upd["cpf"]): raise HTTPException(400, "CPF inválido")
        upd["cpf"] = _cpf_fmt(re.sub(r"\D", "", upd["cpf"])); upd["sem_cpf"] = False
    r = await db.users.update_one({"id": uid}, {"$set": upd})
    if r.matched_count == 0: raise HTTPException(404, "Cliente não encontrado")
    if upd.get("name"): await _sync_client_name(uid, upd["name"])
    if upd.get("email"):
        await db.appointments.update_many({"user_id": uid}, {"$set": {"user_email": upd["email"]}})
        await audit(master, "trocar_email_cliente", {"target": uid, "email": upd["email"]})
    return {"ok": True}


async def _sync_client_name(uid: str, name: str):
    """Nome do cliente igual em todo lugar (fila, agenda, comandas)."""
    for coll in ("queue", "appointments", "comandas"):
        await db[coll].update_many({"user_id": uid, "user_name": {"$ne": name}}, {"$set": {"user_name": name}})


class ClientCreateIn(BaseModel):
    name: str
    email: EmailStr
    phone: Optional[str] = None
    cpf: Optional[str] = None
    birth_date: Optional[str] = None
    address: Optional[dict] = None
    password: str  # senha provisória; o cliente troca no 1º acesso
    sem_cpf: bool = False
    plan_id: Optional[str] = None
    price: Optional[float] = None
    due_date: Optional[str] = None
    billing_type: Optional[str] = None


@api.post("/clients")
async def client_create(data: ClientCreateIn, master: dict = Depends(require_front)):
    email = data.email.lower().strip()
    if await db.users.find_one({"email": email}):
        raise HTTPException(400, "Já existe um cadastro com este e-mail")
    if len(data.password) < 8:
        raise HTTPException(400, "A senha provisória precisa ter pelo menos 8 caracteres")
    info = await validar_dados_cliente(data.name, data.cpf, data.phone, data.birth_date, data.address, sem_cpf=data.sem_cpf)
    uid = str(uuid.uuid4())
    await db.users.insert_one({
        "id": uid, "email": email, "role": "cliente", **info, "password_hash": hash_password(data.password),
        "must_change_password": True, "registered_at": today_local().isoformat(),
        "created_at": now_iso(), "source": "painel"})
    if data.plan_id:
        plan = await get_plan(data.plan_id)
        if not plan: raise HTTPException(400, "Plano inválido")
        due = data.due_date if _valid_iso(data.due_date) else add_month(today_local()).isoformat()
        await db.subscriptions.insert_one({
            "id": str(uuid.uuid4()), "user_id": uid, "plan_id": plan["id"],
            "price": float(data.price) if data.price is not None else plan["price"], "due_date": due,
            "billing_type": _norm_billing(data.billing_type),
            "status": "atrasado" if due < today_local().isoformat() else "regular",
            "created_at": now_iso(), "updated_at": now_iso(), "source": "painel"})
    return {"ok": True, "id": uid}


@api.delete("/clients/{uid}")
async def client_delete(uid: str, master: dict = Depends(require_front)):
    u = await db.users.find_one({"id": uid}, {"_id": 0, "role": 1})
    if not u: raise HTTPException(404, "Cliente não encontrado")
    if u.get("role") in ("master", "admin", "barbeiro", "recepcionista"):
        raise HTTPException(400, "Este cadastro é da equipe. Mude o papel na aba Equipe antes de excluir.")
    full = await db.users.find_one({"id": uid}, {"_id": 0})
    subs = await db.subscriptions.find({"user_id": uid}, {"_id": 0}).to_list(50)
    await audit(master, "excluir_cliente", {"target": full.get("email"), "snapshot": {"user": full, "subscriptions": subs}})
    await db.users.delete_one({"id": uid})
    await db.subscriptions.delete_many({"user_id": uid})
    await db.queue.delete_many({"user_id": uid, "status": {"$in": ["waiting", "in_service"]}})
    await db.appointments.update_many({"user_id": uid, "status": "confirmed"}, {"$set": {"status": "cancelled"}})
    return {"ok": True}


@api.put("/clients/{uid}/subscription")
async def client_set_subscription(uid: str, data: SubscriptionIn, master: dict = Depends(require_front)):
    await _so_cliente(master, uid)
    await audit(master, "editar_plano", {"target": uid, "snapshot": await get_subscription(uid), "novo": data.model_dump()})
    if not await db.users.find_one({"id": uid}): raise HTTPException(404, "Cliente não encontrado")
    plan = await get_plan(data.plan_id)
    if not plan: raise HTTPException(400, "Plano inválido")
    if data.due_date and not _valid_iso(data.due_date): raise HTTPException(400, "Vencimento inválido")
    if data.status and data.status not in SUB_STATUSES: raise HTTPException(400, "Status inválido")
    sub = await get_subscription(uid)
    fields = {"plan_id": plan["id"],
              "price": float(data.price) if data.price is not None else (sub or {}).get("price", plan["price"]),
              "due_date": data.due_date or (sub or {}).get("due_date") or add_month(today_local()).isoformat(),
              "billing_type": _norm_billing(data.billing_type or (sub or {}).get("billing_type")),
              "status": data.status or (sub or {}).get("status") or "regular",
              "updated_at": now_iso()}
    if fields["status"] in ("regular", "atrasado"):  # regra: atrasado só depois do vencimento
        fields["status"] = "atrasado" if fields["due_date"] < today_local().isoformat() else "regular"
    if sub:
        await db.subscriptions.update_one({"id": sub["id"]}, {"$set": fields})
    else:
        await db.subscriptions.insert_one({"id": str(uuid.uuid4()), "user_id": uid, "created_at": now_iso(),
                                           "source": "painel", **fields})
    return _sub_view(await get_subscription(uid), plan)


async def _reprecificar_sem_plano(uid: str) -> int:
    """Cliente saiu do plano: agendamentos que ainda vão acontecer e estavam 'inclusos no plano' passam a ser avulsos."""
    n = 0
    for a in await db.appointments.find({"user_id": uid, "status": "confirmed", "date": {"$gte": today_local().isoformat()},
                                         "comanda_id": {"$exists": False}}, {"_id": 0}).to_list(200):
        items = a.get("items") or []
        if not any(i.get("included") for i in items): continue
        novos = [{**i, "price": float(i.get("list_price") or i.get("price") or 0), "included": False} if i.get("included") else i
                 for i in items]
        total = round(sum(float(i.get("price") or 0) for i in novos), 2)
        ja_pago = a.get("paid") and a.get("payment_status") not in ("free", None)
        upd = {"items": novos, "service_price": total, "plano_removido": True}
        if not ja_pago:
            upd.update({"paid": total <= 0, "payment_status": "free" if total <= 0 else "pending"})
        await db.appointments.update_one({"id": a["id"]}, {"$set": upd}); n += 1
    return n


@api.delete("/clients/{uid}/subscription")
async def client_cancel_subscription(uid: str, motivo: Optional[str] = None, master: dict = Depends(require_front)):
    """Descadastra o cliente do plano: ele continua cliente e passa a pagar avulso."""
    await _so_cliente(master, uid)
    sub = await get_subscription(uid)
    if not sub: raise HTTPException(400, "Este cliente não tem plano ativo")
    await audit(master, "remover_plano", {"target": uid, "snapshot": sub, "motivo": (motivo or "").strip()[:300]})
    await db.subscriptions.update_many({"user_id": uid, "status": {"$ne": "cancelado"}},
                                       {"$set": {"status": "cancelado", "updated_at": now_iso(), "cancelled_at": now_iso(),
                                                 "cancelled_by": master.get("name") or master.get("id"),
                                                 "cancel_reason": (motivo or "").strip()[:300]}})
    n = await _reprecificar_sem_plano(uid)
    return {"ok": True, "agendamentos_avulsos": n}


@api.post("/clients/{uid}/subscription/pay")
async def client_register_payment(uid: str, data: PayIn, master: dict = Depends(require_front)):
    await _so_cliente(master, uid)
    sub = await get_subscription(uid)
    if not sub: raise HTTPException(404, "Cliente sem plano")
    amount = float(data.amount if data.amount is not None else sub["price"])
    if data.unit_id and data.unit_id not in T.UNIT_INDEX: raise HTTPException(400, "Unidade inválida")
    new_due = await apply_subscription_payment(sub, amount, data.method, "manual", data.unit_id or None)
    await audit(master, "pagamento_plano", {"target": uid, "valor": amount, "forma": data.method,
                                            "vencimento_antes": sub.get("due_date"), "vencimento_novo": new_due})
    return {"ok": True, "due_date": new_due}


class FrontClientIn(BaseModel):
    name: str
    email: EmailStr
    cpf: Optional[str] = ""
    sem_cpf: bool = False
    phone: str
    birth_date: str
    address: dict
    plan_id: str
    method: str  # pix | credito | debito | dinheiro (maquininha / balcão)
    unit_id: Optional[str] = None  # master escolhe; recepção = a própria


@api.post("/front/clients")
async def front_client_with_plan(data: FrontClientIn, user: dict = Depends(require_front)):
    """Recepção: cadastra o cliente, escolhe o plano e confirma o pagamento presencial -> cliente Regular."""
    if data.method not in ("pix", "credito", "debito", "dinheiro"):
        raise HTTPException(400, "Escolha a forma de pagamento")
    unit_id = user.get("unit_id") if user.get("role") == "recepcionista" else data.unit_id
    if unit_id and unit_id not in T.UNIT_INDEX: raise HTTPException(400, "Unidade inválida")
    plan = await get_plan(data.plan_id)
    if not plan: raise HTTPException(400, "Plano inválido")
    email = data.email.lower().strip()
    d = re.sub(r"\D", "", data.cpf or "")
    # Cliente que só tinha lançamento avulso na fila (nome + CPF): completa o cadastro dele.
    avulso = await db.users.find_one({"cpf": {"$in": [_cpf_fmt(d), d]}, "source": "avulso", "role": "cliente"}, {"_id": 0}) if d else None
    other = await db.users.find_one({"email": email}, {"_id": 0, "id": 1})
    if other and (not avulso or other["id"] != avulso["id"]):
        raise HTTPException(400, "Já existe um cadastro com este e-mail")
    info = await validar_dados_cliente(data.name, data.cpf, data.phone, data.birth_date, data.address,
                                       ignore_uid=avulso["id"] if avulso else None, sem_cpf=data.sem_cpf)
    temp = "GB-" + secrets.token_hex(3).upper() + "-" + str(secrets.randbelow(90) + 10)
    if avulso:
        uid = avulso["id"]
        if await get_subscription(uid): raise HTTPException(400, "Este cliente já tem plano. Use a aba Planos do master.")
        await db.users.update_one({"id": uid}, {"$set": {**info, "email": email, "password_hash": hash_password(temp),
                                                         "must_change_password": True, "source": "recepcao"}})
    else:
        uid = str(uuid.uuid4())
        await db.users.insert_one({
            "id": uid, "email": email, "role": "cliente", **info, "password_hash": hash_password(temp),
            "must_change_password": True, "registered_at": today_local().isoformat(),
            "created_at": now_iso(), "source": "recepcao", "unit_id_cadastro": unit_id})
    sub = {"id": str(uuid.uuid4()), "user_id": uid, "plan_id": plan["id"], "price": float(plan["price"]),
           "due_date": today_local().isoformat(), "billing_type": "Manual", "status": "pendente",
           "created_at": now_iso(), "updated_at": now_iso(), "source": "recepcao"}
    await db.subscriptions.insert_one(sub); sub.pop("_id", None)
    new_due = await apply_subscription_payment(sub, float(plan["price"]), data.method, "recepcao", unit_id)
    await audit(user, "cadastro_plano_recepcao", {"target": email, "nome": info["name"], "plano": plan["name"],
                                                  "valor": plan["price"], "forma": data.method, "vencimento": new_due})
    return {"ok": True, "id": uid, "name": info["name"], "email": email, "phone": info["phone"],
            "plan": plan["name"], "amount": float(plan["price"]), "due_date": new_due, "temp_password": temp}


def next_due_after_payment(sub: dict):
    """Próximo vencimento ao pagar a mensalidade.
    - Em dia (vencimento hoje ou no futuro): mantém o ciclo -> vencimento atual + 1 mês.
    - Atrasado, pendente ou sem vencimento: conta da data do pagamento -> hoje + 1 mês.
    Ex.: atrasado, pagou em 08/10/2026 -> próximo vencimento 08/11/2026."""
    today = today_local()
    try:
        due = datetime.strptime(sub.get("due_date") or "", "%Y-%m-%d").date()
    except Exception:
        due = None
    if sub.get("status") in ("pendente", "atrasado", "cancelado") or not due or due < today:
        return add_month(today)
    return add_month(due)


async def apply_subscription_payment(sub: dict, amount: float, method: Optional[str], source: str,
                                     unit_id: Optional[str] = None) -> str:
    """Pagamento do plano: cliente fica Regular e o vencimento vai para o mês seguinte. Lança no caixa."""
    u = await db.users.find_one({"id": sub["user_id"]}, {"_id": 0, "name": 1})
    plan = await get_plan(sub["plan_id"])
    new_due = next_due_after_payment(sub).isoformat()
    await db.subscriptions.update_one({"id": sub["id"]}, {"$set": {
        "status": "regular", "due_date": new_due, "last_paid_at": now_iso(), "updated_at": now_iso(),
        "billing_type": _billing_from_payment(source, method), "last_paid_via": source}})
    fe = FinanceEntry(kind="income", category="Assinatura",
                      description=f"Plano {plan['name'] if plan else sub['plan_id']} · {u.get('name') if u else sub['user_id']}",
                      amount=float(amount), method=method, date=today_local().isoformat(), source=source,
                      unit_id=unit_id, unit_name=(T.UNIT_INDEX[unit_id].name if unit_id in T.UNIT_INDEX else None)).model_dump()
    await db.finance.insert_one(fe)
    return new_due


def _email_real(email: Optional[str]) -> bool:
    """E-mail de verdade (os cadastros avulsos/sem e-mail ganham um endereço interno 'avulso.')."""
    e = (email or "").strip().lower()
    return bool(e) and "@" in e and not e.startswith("avulso.")


def first_name(name: str) -> str:
    n = (name or "").strip().split(" ")[0]
    return n[:1].upper() + n[1:].lower() if n else "cliente"


def _pending_email_html(name: str) -> tuple:
    """Cobrança manual (texto definido pela barbearia)."""
    subject = f"Pendência no seu plano - {T.EMAIL_FROM_NAME}"
    li = 'style="padding:4px 0"'
    html = (
        '<table role="presentation" width="100%" style="background:#141518;color:#F3F4F6;font-family:Arial,sans-serif">'
        '<tr><td style="padding:32px;font-size:15px;line-height:1.6">'
        f'<p>Olá, <strong>{escape(first_name(name))}</strong>, tudo certo?</p>'
        f'<p>Passando para avisar que identificamos uma pendência na renovação do seu plano na {escape(T.EMAIL_FROM_NAME)}.</p>'
        '<p>Queremos ver você de volta na cadeira cuidando do visual com a gente! Ao manter seu plano ativo, você garante:</p>'
        '<ul style="padding-left:18px;margin:12px 0">'
        f'<li {li}>✂️ Atendimento garantido com seus barbeiros favoritos.</li>'
        f'<li {li}>💈 Serviços inclusos no seu pacote sem complicações.</li>'
        f'<li {li}>🎁 Benefícios e descontos exclusivos na nossa tabela de serviços.</li>'
        '</ul>'
        + _novidade_agendamento_html() + _pay_button_html() +
        f'<p style="font-size:12px;color:#8E939B;margin-top:24px">Enviado por {escape(T.EMAIL_FROM_NAME)}.</p>'
        '</td></tr></table>')
    return subject, html


T.SITE_URL = (os.environ.get("SITE_URL") or "").rstrip("/")


def _pay_button_html() -> str:
    return (f'<p style="margin:24px 0"><a href="{T.SITE_URL}/planos" style="background:#C7CAD0;color:#000;padding:14px 26px;'
            'border-radius:999px;text-decoration:none;font-weight:bold;display:inline-block">Pagar agora (PIX ou cartão)</a></p>'
            '<p style="color:#9CA3AF;font-size:13px">Entre no site com seu e-mail e senha, vá em Planos e toque em pagar.</p>')


def _novidade_agendamento_html() -> str:
    """Aviso dos e-mails de pendência: com o plano em dia, Premium e VIP agendam o serviço pelo site."""
    return ('<div style="border:1px solid #C7CAD0;border-radius:12px;padding:16px 18px;margin:20px 0;background:#1B1C20">'
            '<p style="margin:0 0 8px 0;color:#C7CAD0;font-weight:bold">Agende pelo site!</p>'
            '<p style="margin:0 0 12px 0">Com o plano em dia você agenda o serviço do plano direto no site, escolhendo '
            'o barbeiro, o dia e o horário, sem precisar esperar na fila.</p>'
            f'<p style="margin:0"><a href="{T.SITE_URL}/agendar" style="color:#C7CAD0;font-weight:bold">'
            'Agendar meu horário no site</a></p>'
            '</div>')


def _charge_email_html(name: str, plan_name: str, amount: float, due_iso: str, kind: str) -> tuple:
    first = escape(first_name(name))
    when = {"today": "<strong>hoje</strong> é o dia de cobrança",
            "before": f"seu plano vence em <strong>{_date_br(due_iso)}</strong>",
            "manual": f"<strong>hoje</strong> é o dia de cobrança (vencimento {_date_br(due_iso)})"}[kind]
    subject = {"today": "Hoje é o dia de pagamento do seu plano",
               "before": f"Seu plano vence em {_date_br(due_iso)}",
               "manual": "Lembrete: hoje é o dia de cobrança do seu plano"}[kind]
    code = escape(pix_payload(amount, "PLANO"))
    html = (
        '<table role="presentation" width="100%" style="background:#0A0A0A;color:#F3F4F6;font-family:Arial,sans-serif">'
        '<tr><td style="padding:32px">'
        '<h1 style="color:#C7CAD0;margin:0 0 16px 0;font-size:22px">Lembrete de pagamento</h1>'
        f'<p>Olá <strong>{first}</strong>, {when} do seu plano <strong>{escape(plan_name)}</strong>.</p>'
        f'<p style="font-size:20px;margin:20px 0">Valor: <strong style="color:#C7CAD0">{_brl(amount)}</strong></p>'
        + (_pay_button_html() if T.INFINITEPAY_HANDLE else
           f'<p>Pague via PIX usando a chave <strong>{escape(T.PIX_KEY)}</strong> ou o código copia e cola abaixo:</p>'
           f'<p style="background:#111;border:1px solid #333;padding:12px;font-family:monospace;font-size:12px;word-break:break-all">{code}</p>') +
        '<p style="color:#9CA3AF;font-size:13px">Com o plano em dia você continua agendando e usando a fila normalmente. '
        'Se já pagou, desconsidere esta mensagem.</p>'
        f'<p style="font-size:12px;color:#666;margin-top:24px">Enviado por {escape(T.EMAIL_FROM_NAME)}.</p>'
        '</td></tr></table>')
    return subject, html


async def _send_charge(sub: dict, kind: str) -> dict:
    u = await db.users.find_one({"id": sub["user_id"]}, {"_id": 0, "name": 1, "email": 1})
    if not u or not _email_real(u.get("email")): return {"status": "skipped", "note": "sem e-mail"}
    plan = await get_plan(sub["plan_id"])
    if kind == "manual":
        subject, html = _pending_email_html(u.get("name"))
    else:
        subject, html = _charge_email_html(u.get("name"), plan["name"] if plan else sub["plan_id"],
                                           sub["price"], sub["due_date"], kind)
    if not T.EMAIL_ENABLED:
        return {"status": "error", "note": "E-mail não configurado no servidor: preencha SMTP_HOST/SMTP_USER/SMTP_PASSWORD no .env. "
                                           "Use o botão do WhatsApp enquanto isso."}
    try:
        mid = await send_email(to=u["email"], subject=subject, html=html, kind="cobranca")
    except Exception as e:
        logger.error(f"e-mail de cobrança: {e}")
        mid = None
    return {"status": "sent" if mid else "error",
            "note": None if mid else "O provedor de e-mail recusou o envio. Use o botão do WhatsApp.", "to": u["email"]}


@api.post("/clients/{uid}/charge-email")
async def client_charge_email(uid: str, master: dict = Depends(require_front)):
    await _so_cliente(master, uid)
    sub = await get_subscription(uid)
    if not sub: raise HTTPException(404, "Cliente sem plano")
    res = await _send_charge(sub, "manual")
    if res["status"] != "sent": raise HTTPException(400, res.get("note") or "Falha no envio")
    return res


# ----- Cartão via Stripe (modo setup: nada de número/CVV no nosso banco) -----
async def _card_setup_url(uid: str, origin_url: str) -> str:
    u = await db.users.find_one({"id": uid}, {"_id": 0})
    if not u: raise HTTPException(404, "Cliente não encontrado")
    try:
        cust = u.get("stripe_customer_id")
        if not cust:
            cust = stripe.Customer.create(email=u["email"], name=u.get("name"), metadata={"user_id": uid}).id
            await db.users.update_one({"id": uid}, {"$set": {"stripe_customer_id": cust}})
        session = stripe.checkout.Session.create(
            mode="setup", customer=cust, payment_method_types=["card"], currency="brl",
            success_url=f"{origin_url}/cartao/ok?session_id={{CHECKOUT_SESSION_ID}}",
            cancel_url=f"{origin_url}/planos", metadata={"user_id": uid, "purpose": "card_setup"})
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Stripe setup: {e}")
        raise HTTPException(400, "Não foi possível abrir o cadastro de cartão (Stripe)")
    return session.url


@api.post("/clients/{uid}/card-setup")
async def client_card_setup(uid: str, data: CardSetupIn, master: dict = Depends(require_master)):
    return {"url": await _card_setup_url(uid, data.origin_url)}


@api.post("/me/card-setup")
async def my_card_setup(data: CardSetupIn, user: dict = Depends(get_current_user)):
    return {"url": await _card_setup_url(user["id"], data.origin_url)}


@api.get("/payments/card-setup/{session_id}")
async def card_setup_status(session_id: str, user: dict = Depends(get_current_user)):
    try:
        s = stripe.checkout.Session.retrieve(session_id, expand=["setup_intent.payment_method"])
    except Exception:
        raise HTTPException(404, "Sessão não encontrada")
    uid = (s.metadata or {}).get("user_id")
    if uid != user["id"] and user.get("role") not in ("master", "admin"):
        raise HTTPException(403, "Não autorizado")
    pm = getattr(getattr(s, "setup_intent", None), "payment_method", None)
    if s.status != "complete" or not pm:
        return {"ok": False}
    card = {"brand": pm.card.brand, "last4": pm.card.last4, "exp_month": pm.card.exp_month,
            "exp_year": pm.card.exp_year, "stripe_payment_method": pm.id, "saved_at": now_iso()}
    await db.users.update_one({"id": uid}, {"$set": {"card": card}})
    return {"ok": True, "card": {k: card[k] for k in ("brand", "last4", "exp_month", "exp_year")}}


# ----- Área do cliente -----
@api.get("/me/subscription")
async def my_subscription(user: dict = Depends(get_current_user)):
    sub = await get_subscription(user["id"])
    plan = await get_plan(sub["plan_id"]) if sub else None
    full = await db.users.find_one({"id": user["id"]}, {"_id": 0, "card": 1, "cpf": 1, "phone": 1, "address": 1, "saved_card": 1})
    card = (full or {}).get("card")
    out = {"subscription": _sub_view(sub, plan),
           "profile": {k: (full or {}).get(k) for k in ("cpf", "phone", "address")},
           "saved_card": {k: ((full or {}).get("saved_card") or {}).get(k) for k in ("brand", "last4", "exp_month", "exp_year", "demo")}
                         if (full or {}).get("saved_card") else None,
           "card": {k: card.get(k) for k in ("brand", "last4", "exp_month", "exp_year")} if card else None}
    if sub:
        payload = pix_payload(sub["price"], "PLANO")
        out["pix"] = {"key": T.PIX_KEY, "payload": payload, "qr": pix_qr_data_uri(payload)}
    return out


@api.post("/me/subscription")
async def my_subscribe(data: SubscriptionIn, user: dict = Depends(get_current_user)):
    plan = await get_plan(data.plan_id)
    if plan and not _ve_plano(user, plan): plan = None
    if not plan or plan.get("active") is False: raise HTTPException(400, "Plano inválido")
    sub = await get_subscription(user["id"])
    if sub and sub["status"] in ("regular", "atrasado"):
        raise HTTPException(409, "Você já tem um plano ativo. Fale com a barbearia para trocar.")
    fields = {"plan_id": plan["id"], "price": _preco_cpf(plan, user.get("cpf")) if plan.get("cpf_extras") else plan["price"], "due_date": today_local().isoformat(),
              "billing_type": "Site-Pix", "status": "pendente", "updated_at": now_iso()}
    if sub:
        await db.subscriptions.update_one({"id": sub["id"]}, {"$set": fields})
    else:
        await db.subscriptions.insert_one({"id": str(uuid.uuid4()), "user_id": user["id"],
                                           "created_at": now_iso(), "source": "site", **fields})
    return await my_subscription(user)


# ----- Automação: atraso + lembretes por e-mail -----
async def billing_tick() -> dict:
    today = today_local()
    # 1) passou do vencimento sem pagar → atrasado (no dia do vencimento ainda está em dia)
    late = await db.subscriptions.update_many(
        {"status": "regular", "due_date": {"$lt": today.isoformat()}},
        {"$set": {"status": "atrasado", "updated_at": now_iso()}})
    # 1b) marcado como atrasado mas o vencimento ainda não passou → regular
    await db.subscriptions.update_many(
        {"status": "atrasado", "due_date": {"$gte": today.isoformat()}},
        {"$set": {"status": "regular", "updated_at": now_iso()}})
    # 2) lembretes: N dias antes e no dia
    sent = 0
    targets = [((today + timedelta(days=T.REMINDER_DAYS_BEFORE)).isoformat(), "before"),
               (today.isoformat(), "today")]
    for due, kind in targets:
        subs = await db.subscriptions.find({"status": "regular", "due_date": due}, {"_id": 0}).to_list(5000)
        for sub in subs:
            key = f"{sub['id']}:{due}:{kind}"
            try:  # trava idempotente (índice único): nunca manda duas vezes
                # só uma trava anti-duplicidade (sem histórico); apagada quando o vencimento passa
                await db.billing_reminders.insert_one({"key": key, "due_date": due})
            except Exception:
                continue
            res = await _send_charge(sub, kind)
            sent += 1 if res["status"] == "sent" else 0
            try:
                await _wa_cobranca(sub, kind)
            except Exception as e:
                logger.warning(f"whatsapp cobrança: {e}")
    # 3) quem está devendo recebe o aviso de pendência todo dia (uma vez por dia, a partir das 9h)
    if datetime.now(_TZ).hour >= 9:
        for sub in await _overdue_subs():
            key = f"{sub['id']}:{today.isoformat()}:pendencia"
            try:  # mesma trava anti-duplicidade dos lembretes: um aviso por cliente por dia
                await db.billing_reminders.insert_one({"key": key, "due_date": today.isoformat()})
            except Exception:
                continue
            res = await _send_charge(sub, "manual")
            sent += 1 if res["status"] == "sent" else 0
    await db.billing_reminders.delete_many({"due_date": {"$lt": today.isoformat()}})
    return {"marked_late": late.modified_count, "reminders_sent": sent}


async def _billing_loop():
    import asyncio
    await asyncio.sleep(30)
    while True:
        await _for_each_shop(billing_tick, "billing_tick")
        await asyncio.sleep(3600)


# ----- Cobrança em lote (todos que devem) -----
class ChargeAllIn(BaseModel):
    user_ids: Optional[List[str]] = None   # vazio = todos os inadimplentes
    force: bool = False                    # reenviar mesmo se já cobrado por e-mail nas últimas 24h


async def _overdue_subs(user_ids: Optional[List[str]] = None) -> list:
    q = {"status": {"$in": ["regular", "atrasado"]}}
    if user_ids: q["user_id"] = {"$in": user_ids}
    return [s for s in await db.subscriptions.find(q, {"_id": 0}).to_list(10000)
            if s.get("status") == "atrasado" or is_overdue(s)]


@api.post("/billing/charge-all")
async def billing_charge_all(data: ChargeAllIn, user: dict = Depends(require_front)):
    """Envia o e-mail de cobrança para todos os clientes com mensalidade vencida (uma vez a cada 24h por cliente)."""
    subs = await _overdue_subs(data.user_ids)
    limite = (datetime.now(timezone.utc) - timedelta(hours=24)).isoformat()
    out = {"total": len(subs), "sent": 0, "skipped_recent": 0, "no_email": 0, "errors": 0, "error_note": None}
    for sub in subs:
        if not data.force and (sub.get("last_charge_email_at") or "") > limite:
            out["skipped_recent"] += 1; continue
        u = await db.users.find_one({"id": sub["user_id"]}, {"_id": 0, "email": 1})
        email = (u or {}).get("email") or ""
        if not email or email.startswith("avulso.") or "@" not in email:
            out["no_email"] += 1; continue
        res = await _send_charge(sub, "manual")
        if res["status"] == "sent":
            out["sent"] += 1
            await db.subscriptions.update_one({"id": sub["id"]}, {"$set": {"last_charge_email_at": now_iso()}})
        else:
            out["errors"] += 1; out["error_note"] = out["error_note"] or res.get("note")
            if not T.EMAIL_ENABLED: break
    await audit(user, "cobranca_lote_email", {k: v for k, v in out.items() if k != "error_note"})
    return out


class ChargeMarkIn(BaseModel):
    user_id: str


@api.get("/billing/overdue")
async def billing_overdue(user: dict = Depends(require_front)):
    """Clientes com a mensalidade do plano vencida (botão 'Cobrar todos em atraso' em Planos)."""
    plans = {p["id"]: p.get("name") for p in await db.plans.find({}, {"_id": 0, "id": 1, "name": 1}).to_list(50)}
    out = []
    for sub in await _overdue_subs():
        u = await db.users.find_one({"id": sub["user_id"]}, {"_id": 0, "name": 1, "phone": 1, "email": 1})
        if not u: continue
        out.append({"user_id": sub["user_id"], "name": u.get("name"), "phone": u.get("phone"),
                    "has_email": _email_real(u.get("email")),
                    "last_email": sub.get("last_charge_email_at"), "last_wa": sub.get("last_charge_wa_at"),
                    "plan_name": plans.get(sub["plan_id"], sub["plan_id"]), "due_date": sub.get("due_date"),
                    "price": float(sub.get("price") or 0)})
    out.sort(key=lambda x: x.get("due_date") or "")
    return out


@api.post("/billing/mark-whatsapp")
async def billing_mark_whatsapp(data: ChargeMarkIn, user: dict = Depends(require_front)):
    """Registra que a cobrança foi aberta no WhatsApp (para não cobrar a mesma pessoa duas vezes no dia)."""
    await db.subscriptions.update_many({"user_id": data.user_id, "status": {"$ne": "cancelado"}},
                                       {"$set": {"last_charge_wa_at": now_iso()}})
    return {"ok": True}


@api.post("/billing/run-now")
async def billing_run_now(master: dict = Depends(require_master)):
    return await billing_tick()


# ----- Venda de produto (comissão por produto) -----
@api.post("/inventory/{iid}/sell")
async def inv_sell(iid: str, data: SellIn, user: dict = Depends(_inv_user)):
    if user.get("role") not in INV_EDIT_ROLES: raise HTTPException(403, "Venda avulsa é feita pela recepção")
    u = await _inv_unit(user, data.unit_id)
    if not u: raise HTTPException(400, "Escolha a unidade")
    item = await db.inventory.find_one({"id": iid}, {"_id": 0})
    if not item: raise HTTPException(404, "Item não encontrado")
    qty = int(data.quantity)
    if qty <= 0: raise HTTPException(400, "Quantidade inválida")
    if data.method and data.method not in PAY_METHODS: raise HTTPException(400, "Forma de pagamento inválida")
    barber = None
    if data.barber_id:
        barber = await db.barbers.find_one({"id": data.barber_id}, {"_id": 0})
        if not barber: raise HTTPException(400, "Barbeiro inválido")
    await _inv_move(iid, u, -qty, "venda", user)
    unit_price = float(item.get("sale_price") or 0)
    discount = T.PLAN_PRODUCT_DISCOUNT if data.subscriber_discount else 0.0
    total = round(unit_price * qty * (1 - discount), 2)
    pct = float(item.get("commission_pct", T.PRODUCT_COMMISSION_PCT))
    # Comissão: do barbeiro escolhido; sem barbeiro, de quem vendeu (recepção)
    seller = None if barber else {"id": user.get("id"), "name": user.get("name")}
    sale = {"id": str(uuid.uuid4()), "item_id": iid, "item_name": item["name"], "quantity": qty,
            "unit_price": unit_price, "discount_pct": discount * 100, "total": total, "unit_id": u,
            "barber_id": barber["id"] if barber else None, "barber_name": barber["name"] if barber else None,
            "seller_id": (seller or {}).get("id"), "seller_name": (seller or {}).get("name"),
            "commission_pct": pct, "commission": round(total * pct / 100, 2),
            "method": data.method, "date": today_local().isoformat(), "created_at": now_iso()}
    await db.product_sales.insert_one(sale); sale.pop("_id", None)
    fe = FinanceEntry(kind="income", category="Venda de Produto",
                      description=f"{qty}x {item['name']}" + (f" · {barber['name']}" if barber else ""),
                      amount=total, unit_id=u, unit_name=T.UNIT_INDEX[u].name,
                      method=data.method, date=sale["date"], source="manual").model_dump()
    await db.finance.insert_one(fe)
    return sale


# ----- Fila: chamar próximo -----
@api.post("/queue/call-next")
async def queue_call_next(unit_id: str, data: QueueCallIn, user: dict = Depends(require_staff)):
    check_unit(user, unit_id)
    fila = _fila_ordenada(await db.queue.find({"unit_id": unit_id, "status": "waiting"}, {"_id": 0}).to_list(500))
    nxt = fila[0] if fila else None
    if not nxt: raise HTTPException(404, "Ninguém aguardando na fila")
    await _start_service(nxt, data.barber_id, user)
    return {"ok": True, "id": nxt["id"], "user_name": nxt["user_name"]}


async def _start_service(entry: dict, barber_id: Optional[str], user: dict):
    upd = {"status": "in_service", "called_at": now_iso()}
    bid = barber_id or entry.get("barber_id")
    if not bid and user.get("role") == "barbeiro":
        me = await db.barbers.find_one({"user_id": user["id"]}, {"_id": 0})
        bid = me["id"] if me else None
    if bid:
        b = await db.barbers.find_one({"id": bid}, {"_id": 0})
        if b: upd.update({"barber_id": b["id"], "barber_name": b["name"]})
    r = await db.queue.update_one({"id": entry["id"], "status": "waiting"}, {"$set": upd})
    if r.matched_count == 0: raise HTTPException(409, "Este cliente não está mais aguardando")
    _wa_background(_wa_fila_chamou(entry, upd))
    if entry.get("appointment_id") and upd.get("barber_id"):   # agendado sem barbeiro (confirmou pelo link): quem chamou atende
        await db.appointments.update_one({"id": entry["appointment_id"], "$or": [{"barber_id": None}, {"barber_id": {"$exists": False}}]},
                                         {"$set": {"barber_id": upd["barber_id"], "barber_name": upd["barber_name"]}})


# ----- Início do site: limpar os dados de teste (planos e pagamentos de planos ficam) -----
PLAN_FINANCE_CATEGORY = "Assinatura"


async def _test_data_scope() -> dict:
    today = today_local().isoformat()
    return {
        "comandas": ("comandas", {}),
        "fila": ("queue", {}),
        "agendamentos (até hoje)": ("appointments", {"date": {"$lte": today}}),
        "vendas de produtos": ("product_sales", {}),
        "movimentações de estoque": ("inventory_moves", {}),
        "lançamentos do caixa (exceto planos)": ("finance", {"category": {"$ne": PLAN_FINANCE_CATEGORY}}),
        "fechamentos de caixa": ("cash_closings", {}),
        "feedbacks": ("feedbacks", {}),
        "pesquisas enviadas": ("feedback_requests", {}),
        "pagamentos online de atendimentos": ("infinitepay_orders", {"kind": {"$in": ["appointment", "queue", "comanda"]}}),
    }


@api.get("/admin/test-data")
async def admin_test_data_preview(master: dict = Depends(require_master)):
    """Quanto será apagado (nada de planos, assinaturas, clientes ou pagamentos de planos)."""
    out = {}
    for label, (coll, q) in (await _test_data_scope()).items():
        out[label] = await db[coll].count_documents(q)
    keep = {"clientes": await db.users.count_documents({"role": "cliente"}),
            "assinaturas": await db.subscriptions.count_documents({}),
            "pagamentos de planos no caixa": await db.finance.count_documents({"category": PLAN_FINANCE_CATEGORY}),
            "agendamentos futuros": await db.appointments.count_documents({"date": {"$gt": today_local().isoformat()}}),
            "produtos do estoque": await db.inventory.count_documents({})}
    last = await db.settings.find_one({"id": "limpeza_teste"}, {"_id": 0})
    return {"apagar": out, "manter": keep, "ultima_limpeza": (last or {}).get("done_at")}


class TestDataClearIn(BaseModel):
    confirm: str
    zero_stock: bool = False


@api.post("/admin/test-data/clear")
async def admin_test_data_clear(data: TestDataClearIn, master: dict = Depends(require_master)):
    """Apaga os lançamentos de teste antes do site começar. Planos, assinaturas, vencimentos,
    clientes e pagamentos de planos NÃO são tocados."""
    if (data.confirm or "").strip().upper() != "ZERAR":
        raise HTTPException(400, "Digite ZERAR para confirmar")
    res = {}
    for label, (coll, q) in (await _test_data_scope()).items():
        r = await db[coll].delete_many(q)
        res[label] = r.deleted_count
    # agendamentos futuros ficam, mas sem vínculo com fila/comanda apagadas
    await db.appointments.update_many({}, {"$unset": {"comanda_id": "", "queue_id": "", "checked_in_at": "", "checked_in_by": ""}})
    await db.counters.update_one({"id": "comanda"}, {"$set": {"n": 0}}, upsert=True)
    if data.zero_stock:
        zero = {u: 0 for u in T.UNIT_INDEX}
        r = await db.inventory.update_many({}, {"$set": {"stock": zero, "quantity": 0, "updated_at": now_iso()}})
        res["produtos com estoque zerado"] = r.modified_count
    await db.settings.update_one({"id": "limpeza_teste"}, {"$set": {"done_at": now_iso(), "resultado": res}}, upsert=True)
    await audit(master, "limpar_dados_teste", {"resultado": res, "zerar_estoque": data.zero_stock})
    return {"ok": True, "apagado": res}


async def _billing_types_v32():
    """Cobrança: Manual / Site-Pix / Site-Crédito, conforme o último pagamento (não mexe em pagamentos)."""
    if await db.settings.find_one({"id": "cobranca_v32"}): return
    n = 0
    for sub in await db.subscriptions.find({}, {"_id": 0}).to_list(20000):
        bt = _norm_billing(sub.get("billing_type"))
        o = await db.infinitepay_orders.find_one({"kind": "subscription", "ref_id": sub["id"], "status": "paid"},
                                                 {"_id": 0}, sort=[("paid_at", -1)])
        if o:
            bt = "Site-Pix" if o.get("capture_method") == "pix" else "Site-Crédito"
        if bt != sub.get("billing_type"):
            await db.subscriptions.update_one({"id": sub["id"]}, {"$set": {"billing_type": bt}}); n += 1
    await db.settings.insert_one({"id": "cobranca_v32", "done_at": now_iso(), "alterados": n})


async def _settings_unique():
    """Remove marcações repetidas e garante que cada migração rode uma vez só (mesmo com 2 processos)."""
    seen = set()
    for st in await db.settings.find({}, {"_id": 1, "id": 1}).sort("_id", 1).to_list(1000):
        if st.get("id") in seen: await db.settings.delete_one({"_id": st["_id"]})
        else: seen.add(st.get("id"))
    await db.settings.create_index("id", unique=True)


ACRESCIMO_ADICIONAL = 10.0   # VIP Black: o 1º serviço adicional está no preço; do 2º em diante, +R$ 10 cada


def _preco_cpf(plan: dict, cpf: str) -> float:
    """Preço do plano exclusivo para um CPF: preço base + acréscimo por serviço adicional além do 1º."""
    base = float(plan.get("price") or 0)
    d = re.sub(r"\D", "", cpf or "")
    n = len(((plan.get("cpf_extras") or {}).get(d)) or {})
    if not plan.get("cpf_extras") or not d: return base
    acr = float(plan.get("acrescimo_adicional", ACRESCIMO_ADICIONAL) or 0)
    return round(base + acr * max(n - 1, 0), 2)


async def _sincronizar_precos_exclusivo(plan: dict) -> None:
    """Assinantes do plano exclusivo pagam conforme os adicionais do próprio CPF."""
    for d in plan.get("exclusivo_cpfs") or []:
        u = await db.users.find_one({"cpf": {"$in": [d, f"{d[:3]}.{d[3:6]}.{d[6:9]}-{d[9:]}"]}}, {"_id": 0, "id": 1})
        if not u: continue
        await db.subscriptions.update_many({"user_id": u["id"], "plan_id": plan["id"], "status": {"$ne": "cancelado"}},
                                           {"$set": {"price": _preco_cpf(plan, d), "updated_at": now_iso()}})


async def _claim(key: str) -> bool:
    """Marca a migração como feita ANTES de rodar; só um processo consegue."""
    try:
        await db.settings.insert_one({"id": key, "started_at": now_iso()})
        return True
    except Exception:
        return False


VALORES_DESDE = "2026-11-01"


async def _nomes_clientes_v34():
    """Nomes dos clientes padronizados uma vez (ex.: 'CICERO ALVES DA SILVA' -> 'Cicero Alves da Silva')."""
    if await db.settings.find_one({"id": "nomes_clientes_v34"}): return
    n = 0
    for u in await db.users.find({"role": "cliente"}, {"_id": 0, "id": 1, "name": 1}).to_list(50000):
        novo = nome_proprio(u.get("name"))
        if novo and novo != u.get("name"):
            await db.users.update_one({"id": u["id"]}, {"$set": {"name": novo}})
            await _sync_client_name(u["id"], novo); n += 1
    await db.settings.insert_one({"id": "nomes_clientes_v34", "done_at": now_iso(), "alterados": n})


async def _nomes_barbeiros_v34():
    """Nome atual de cada barbeiro em todos os registros antigos (ex.: 'ronni' -> 'Roni Rafael')."""
    if await db.settings.find_one({"id": "nomes_barbeiros_v34"}): return
    for b in await db.barbers.find({}, {"_id": 0}).to_list(500):
        await _sync_barber_name(b)
    await db.settings.insert_one({"id": "nomes_barbeiros_v34", "done_at": now_iso()})


# ----- Importação de clientes do site antigo (painel) -----
class ImportIn(BaseModel):
    contratos_csv: Union[str, List[str]]
    senha: str
    simular: bool = True
    substituir: bool = False


@api.get("/admin/import-status")
async def admin_import_status(master: dict = Depends(require_master)):
    last = await db.settings.find_one({"id": "import_site_antigo"}, {"_id": 0})
    return {"imported": bool(last), "last_at": (last or {}).get("last_at") or (last or {}).get("done_at")}


@api.post("/admin/import-clients")
async def admin_import_clients(data: ImportIn, master: dict = Depends(require_master)):
    """Importa/atualiza clientes da planilha (nada é apagado; quem já existe mantém a senha)."""
    import sys
    sys.path.insert(0, str(ROOT_DIR))
    from importacao import run_import
    if master.get("trial"): data.substituir = False   # teste: importa sem apagar a base da demonstração
    try:
        res = await run_import(db, data.contratos_csv, "", data.senha, dry=data.simular, today=today_local(),
                               substituir=data.substituir)
    except ValueError as e:
        raise HTTPException(400, str(e))
    res.pop("relatorio", None)
    if not data.simular:
        await audit(master, "importar_clientes", {"substituir": data.substituir,
                                                  "resultado": {k: res.get(k) for k in ("cadastrados", "removidos", "regulares", "atrasados")}})
        await db.settings.update_one({"id": "import_site_antigo"},
                                     {"$set": {"last_at": now_iso()}, "$setOnInsert": {"done_at": now_iso()}}, upsert=True)
    return res


# ----- Exportação única: clientes no modelo "clientes_completo.csv" -----
EXPORT_COLS = ["ID cadastro", "Nome", "CPF", "Email", "Telefone", "Data de nascimento", "Logradouro", "Número",
               "Bairro", "Cidade", "UF", "Plano", "Plano (original)", "Valor", "Tipo de cobrança", "Vencimento",
               "Status", "Data de cadastro", "Na base de cadastro", "Cruzado por", "Dados faltando"]


@api.get("/export/clients.csv")
async def clients_export(master: dict = Depends(require_front)):
    from fastapi.responses import Response as FastResponse
    users = await db.users.find({"role": {"$nin": ["master", "admin", "barbeiro", "recepcionista"]}},
                                {"_id": 0, "password_hash": 0}).sort("name", 1).to_list(20000)
    subs = {x["user_id"]: x for x in await db.subscriptions.find({"status": {"$ne": "cancelado"}}, {"_id": 0}).to_list(20000)}
    plans = {p["id"]: p for p in await db.plans.find({}, {"_id": 0}).to_list(20)}

    def cell(v):
        v = "" if v is None else str(v)
        return '"' + v.replace('"', '""') + '"' if any(ch in v for ch in ';"\n') else v

    def money(v):
        return "" if v is None else f"R$ {float(v):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")

    lines = [";".join(EXPORT_COLS)]
    for u in users:
        a = u.get("address") or {}
        sub = subs.get(u["id"]) or {}
        missing = [n for n, ok in (("CPF", u.get("cpf")), ("Telefone", u.get("phone")),
                                   ("Data de nascimento", u.get("birth_date")),
                                   ("Endereço", a.get("street") and a.get("city"))) if not ok]
        row = [u.get("legacy_id") or u["id"][:8], u.get("name"), u.get("cpf"), u.get("email"), u.get("phone"),
               _date_br(u.get("birth_date")) if u.get("birth_date") else "",
               a.get("street"), a.get("number"), a.get("district"), a.get("city"), a.get("state"),
               (plans.get(sub.get("plan_id")) or {}).get("name", sub.get("plan_id", "")),
               sub.get("legacy_plan"), money(sub.get("price")) if sub else "", sub.get("billing_type"),
               _date_br(sub.get("due_date")) if sub.get("due_date") else "",
               STATUS_LABELS.get(sub.get("status"), "") if sub else "",
               _date_br(u.get("registered_at") or (u.get("created_at") or "")[:10]),
               "Sim", u.get("matched_by") or "", ", ".join(missing)]
        lines.append(";".join(cell(x) for x in row))
    body = "\ufeff" + "\r\n".join(lines)
    fname = f"clientes_{len(users)}_completo.csv"
    return FastResponse(content=body.encode("utf-8"), media_type="text/csv; charset=utf-8",
                        headers={"Content-Disposition": f'attachment; filename="{fname}"'})


STATUS_LABELS = {"regular": "Regular", "atrasado": "Atrasado", "pendente": "Pendente", "cancelado": "Cancelado"}


# =====================================================================
# ---------------- Pagar.me: checkout no próprio site -----------------
# PIX, crédito e débito + cartão salvo. Fica em MODO TESTE (só para
# master/barbeiro, sem cobrança real) até as chaves PAGARME_SECRET_KEY e
# PAGARME_PUBLIC_KEY serem colocadas no .env.
# O número do cartão nunca passa por aqui: o navegador gera um token
# direto na Pagar.me (chave pública) e o servidor só recebe o token.
# =====================================================================
PAGARME_API = "https://api.pagar.me/core/v5"
T.PAGARME_SECRET_KEY = os.environ.get("PAGARME_SECRET_KEY", "")
T.PAGARME_PUBLIC_KEY = os.environ.get("PAGARME_PUBLIC_KEY", "")
PAGARME_DEBIT = os.environ.get("PAGARME_DEBIT", "false").lower() == "true"  # débito online depende de liberação no contrato
PAGARME_MAX_INSTALLMENTS = int(os.environ.get("PAGARME_MAX_INSTALLMENTS", "1"))
PAGARME_DESCRIPTOR = os.environ.get("PAGARME_STATEMENT_DESCRIPTOR", "BARBEARIA")[:13]
PIX_EXPIRES_SECONDS = 30 * 60
STAFF = ("master", "admin", "barbeiro")


def pagarme_enabled() -> bool:
    return bool(T.PAGARME_SECRET_KEY and T.PAGARME_PUBLIC_KEY)


def pay_mode(user: dict) -> Optional[str]:
    """'live' com chaves; 'demo' sem chaves só para a equipe testar; None = desligado."""
    if pagarme_enabled():
        return "live"
    return "demo" if user.get("role") in STAFF else None


async def _pagarme(method: str, path: str, json: Optional[dict] = None) -> dict:
    try:
        async with httpx.AsyncClient(timeout=40, auth=(T.PAGARME_SECRET_KEY, "")) as c:
            r = await c.request(method, f"{PAGARME_API}{path}", json=json)
    except Exception as e:
        logger.error(f"Pagar.me indisponível: {e}")
        raise HTTPException(400, "Não foi possível falar com a Pagar.me. Tente de novo em instantes.")
    if r.status_code >= 400:
        logger.error(f"Pagar.me {r.status_code}: {r.text[:500]}")
        try:
            msg = r.json().get("message") or "Pagamento recusado"
        except Exception:
            msg = "Pagamento recusado"
        raise HTTPException(400, f"Pagar.me: {msg}")
    return r.json()


def _phone_obj(phone: str) -> dict:
    d = re.sub(r"\D", "", phone or "")
    if d.startswith("55") and len(d) >= 12: d = d[2:]
    return {"country_code": "55", "area_code": d[:2], "number": d[2:]}


class CardIn(BaseModel):
    token: str
    installments: int = 1
    zip_code: str
    street: str
    number: str
    city: str
    state: str
    district: Optional[str] = None
    last4: Optional[str] = None   # só modo teste
    brand: Optional[str] = None   # só modo teste
    exp_month: Optional[int] = None
    exp_year: Optional[int] = None
    save: bool = False            # salvar para as próximas mensalidades


class OnlinePayIn(BaseModel):
    method: str  # pix | credit_card | debit_card
    card: Optional[CardIn] = None
    use_saved_card: bool = False
    cpf: Optional[str] = None
    phone: Optional[str] = None


def _billing(card: CardIn) -> dict:
    return {"line_1": f"{card.number}, {card.street}, {card.district or ''}".strip(", "),
            "zip_code": re.sub(r"\D", "", card.zip_code), "city": card.city,
            "state": card.state.upper()[:2], "country": "BR"}


@api.get("/me/payments/config")
async def my_payments_config(user: dict = Depends(get_current_user)):
    mode = pay_mode(user)
    # PIX é sempre pela chave da barbearia (copia e cola); a Pagar.me fica só com cartão
    methods = ["credit_card"] + (["debit_card"] if (PAGARME_DEBIT or mode == "demo") else [])
    return {"enabled": bool(mode), "mode": mode, "public_key": T.PAGARME_PUBLIC_KEY or None,
            "methods": methods if mode else [], "max_installments": max(PAGARME_MAX_INSTALLMENTS, 3 if mode == "demo" else 1)}


async def _customer_ready(user_id: str, cpf: Optional[str], phone: Optional[str]) -> dict:
    full = await db.users.find_one({"id": user_id}, {"_id": 0})
    cpf = re.sub(r"\D", "", cpf or full.get("cpf") or "")
    phone = phone or full.get("phone") or ""
    if len(cpf) != 11: raise HTTPException(400, "Informe um CPF válido")
    if len(re.sub(r"\D", "", phone)) < 10: raise HTTPException(400, "Informe um celular com DDD")
    upd = {}
    if not full.get("cpf"): upd["cpf"] = cpf
    if not full.get("phone"): upd["phone"] = phone
    if upd:
        await db.users.update_one({"id": user_id}, {"$set": upd}); full.update(upd)
    full["_cpf_digits"] = cpf
    return full


def _customer_payload(full: dict) -> dict:
    return {"name": full.get("name"), "email": full["email"], "type": "individual",
            "document": full["_cpf_digits"], "document_type": "CPF",
            "phones": {"mobile_phone": _phone_obj(full.get("phone"))}}


async def _pagarme_customer_id(full: dict) -> str:
    if full.get("pagarme_customer_id"):
        return full["pagarme_customer_id"]
    cus = await _pagarme("POST", "/customers", _customer_payload(full))
    await db.users.update_one({"id": full["id"]}, {"$set": {"pagarme_customer_id": cus["id"]}})
    return cus["id"]


async def _save_card(full: dict, card: CardIn, mode: str) -> dict:
    if mode == "demo":
        saved = {"id": f"card_demo_{uuid.uuid4().hex[:8]}", "brand": card.brand or "cartão",
                 "last4": card.last4 or "0000", "exp_month": card.exp_month, "exp_year": card.exp_year, "demo": True}
    else:
        cid = await _pagarme_customer_id(full)
        c = await _pagarme("POST", f"/customers/{cid}/cards", {"token": card.token, "billing_address": _billing(card)})
        saved = {"id": c["id"], "brand": c.get("brand"), "last4": c.get("last_four_digits"),
                 "exp_month": c.get("exp_month"), "exp_year": c.get("exp_year")}
    saved["saved_at"] = now_iso()
    await db.users.update_one({"id": full["id"]}, {"$set": {"saved_card": saved}})
    return saved


class SaveCardIn(BaseModel):
    card: CardIn
    cpf: Optional[str] = None
    phone: Optional[str] = None


@api.post("/me/cards")
async def my_card_save(data: SaveCardIn, user: dict = Depends(get_current_user)):
    mode = pay_mode(user)
    if not mode: raise HTTPException(400, "Cadastro de cartão ainda não está ativado.")
    full = await _customer_ready(user["id"], data.cpf, data.phone)
    saved = await _save_card(full, data.card, mode)
    return {k: saved.get(k) for k in ("brand", "last4", "exp_month", "exp_year", "demo")}


@api.delete("/me/cards")
async def my_card_delete(user: dict = Depends(get_current_user)):
    full = await db.users.find_one({"id": user["id"]}, {"_id": 0, "saved_card": 1, "pagarme_customer_id": 1})
    card = (full or {}).get("saved_card")
    if card and not card.get("demo") and pagarme_enabled() and full.get("pagarme_customer_id"):
        try:
            await _pagarme("DELETE", f"/customers/{full['pagarme_customer_id']}/cards/{card['id']}")
        except HTTPException:
            pass
    await db.users.update_one({"id": user["id"]}, {"$unset": {"saved_card": ""}})
    return {"ok": True}


async def _settle_online_payment(pay: dict, status: str) -> dict:
    """Marca como pago (uma única vez) e aplica no plano."""
    if status == "paid":
        r = await db.online_payments.update_one({"id": pay["id"], "applied": {"$ne": True}},
                                                {"$set": {"applied": True, "status": "paid", "paid_at": now_iso()}})
        if r.modified_count:
            sub = await db.subscriptions.find_one({"id": pay["subscription_id"]}, {"_id": 0})
            if sub:
                label = {"pix": "pix", "credit_card": "cartao", "debit_card": "cartao"}.get(pay["method"], pay["method"])
                if pay.get("demo"):  # teste: atualiza o plano, mas não lança dinheiro no caixa
                    new_due = next_due_after_payment(sub).isoformat()
                    await db.subscriptions.update_one({"id": sub["id"]}, {"$set": {
                        "status": "regular", "due_date": new_due, "updated_at": now_iso()}})
                else:
                    await apply_subscription_payment(sub, pay["amount"], label, "pagarme")
        return {"status": "paid"}
    if status in ("failed", "canceled"):
        await db.online_payments.update_one({"id": pay["id"]}, {"$set": {"status": status}})
    return {"status": status}


@api.post("/me/subscription/pay")
async def my_subscription_pay(data: OnlinePayIn, user: dict = Depends(get_current_user)):
    mode = pay_mode(user)
    if not mode:
        raise HTTPException(400, "Pagamento online ainda não está ativado. Use o PIX da barbearia.")
    allowed = ("credit_card",) + (("debit_card",) if (PAGARME_DEBIT or mode == "demo") else ())
    if data.method not in allowed:
        raise HTTPException(400, "Forma de pagamento indisponível")
    sub = await get_subscription(user["id"])
    if not sub: raise HTTPException(404, "Você não tem plano. Escolha um plano primeiro.")
    plan = await get_plan(sub["plan_id"])
    full = await _customer_ready(user["id"], data.cpf, data.phone)
    saved = full.get("saved_card")
    if data.method != "pix" and not data.use_saved_card and not data.card:
        raise HTTPException(400, "Dados do cartão ausentes")
    if data.use_saved_card and not saved:
        raise HTTPException(400, "Nenhum cartão salvo")
    if data.card and data.card.save and data.method == "credit_card":
        saved = await _save_card(full, data.card, mode)
        data.use_saved_card = True

    pay_id = str(uuid.uuid4())
    pay = {"id": pay_id, "user_id": user["id"], "subscription_id": sub["id"], "kind": "plano",
           "method": data.method, "amount": float(sub["price"]), "created_at": now_iso(), "demo": mode == "demo"}
    out = {"payment_id": pay_id, "mode": mode}

    if mode == "demo":
        if data.method == "pix":
            status = "pending"
            payload = pix_payload(sub["price"], "TESTE")
            out.update({"qr_code": payload, "qr_code_url": pix_qr_data_uri(payload)})
        else:
            last4 = (saved or {}).get("last4") if data.use_saved_card else (data.card.last4 if data.card else "")
            status = "failed" if last4 == "0002" else "paid"  # final 0002 simula recusa
            if status != "paid": out["message"] = "Pagamento recusado (simulação com cartão final 0002)."
        pay["status"] = status
        await db.online_payments.insert_one(pay)
        out["status"] = (await _settle_online_payment(pay, status))["status"]
        return out

    payment: dict = {"payment_method": data.method}
    if data.method == "pix":
        payment["pix"] = {"expires_in": PIX_EXPIRES_SECONDS}
    else:
        card = {"statement_descriptor": PAGARME_DESCRIPTOR}
        if data.use_saved_card:
            card["card_id"] = saved["id"]
        else:
            card.update({"card_token": data.card.token, "billing_address": _billing(data.card)})
        if data.method == "credit_card":
            inst = data.card.installments if data.card else 1
            card["installments"] = max(1, min(int(inst or 1), PAGARME_MAX_INSTALLMENTS))
            card["operation_type"] = "auth_and_capture"
        payment[data.method] = card
    body = {"code": pay_id,
            "items": [{"amount": int(round(float(sub["price"]) * 100)), "quantity": 1, "code": sub["plan_id"],
                       "description": f"Plano {plan['name'] if plan else sub['plan_id']} - mensalidade"}],
            "payments": [payment],
            "metadata": {"user_id": user["id"], "subscription_id": sub["id"], "payment_id": pay_id}}
    if full.get("pagarme_customer_id"):
        body["customer_id"] = full["pagarme_customer_id"]
    else:
        body["customer"] = _customer_payload(full)
    order = await _pagarme("POST", "/orders", body)
    charge = (order.get("charges") or [{}])[0]
    tx = charge.get("last_transaction") or {}
    pay.update({"order_id": order.get("id"), "charge_id": charge.get("id"), "status": order.get("status")})
    await db.online_payments.insert_one(pay)
    out["status"] = (await _settle_online_payment(pay, order.get("status")))["status"]
    if data.method == "pix":
        out.update({"qr_code": tx.get("qr_code"), "qr_code_url": tx.get("qr_code_url"), "expires_at": tx.get("expires_at")})
    elif out["status"] != "paid":
        out["message"] = tx.get("acquirer_message") or "Pagamento não aprovado. Confira os dados ou use outro cartão."
    return out


@api.get("/me/subscription/pay/{pay_id}")
async def my_subscription_pay_status(pay_id: str, user: dict = Depends(get_current_user)):
    pay = await db.online_payments.find_one({"id": pay_id, "user_id": user["id"]}, {"_id": 0})
    if not pay: raise HTTPException(404, "Pagamento não encontrado")
    if pay.get("applied"): return {"status": "paid"}
    if pay.get("demo"): return {"status": pay.get("status", "pending")}
    order = await _pagarme("GET", f"/orders/{pay['order_id']}")
    return await _settle_online_payment(pay, order.get("status"))


@api.post("/me/subscription/pay/{pay_id}/simulate")
async def my_subscription_pay_simulate(pay_id: str, user: dict = Depends(get_current_user)):
    """Só no modo teste: simula a confirmação do PIX."""
    pay = await db.online_payments.find_one({"id": pay_id, "user_id": user["id"], "demo": True}, {"_id": 0})
    if not pay: raise HTTPException(404, "Pagamento de teste não encontrado")
    return await _settle_online_payment(pay, "paid")


@api.post("/pagarme/webhook")
async def pagarme_webhook(request: Request):
    """Aviso da Pagar.me. Não confiamos no conteúdo: consultamos o pedido direto na API."""
    if not pagarme_enabled(): return {"ok": True}
    try:
        payload = await request.json()
    except Exception:
        return {"ok": True}
    data = payload.get("data") or {}
    order_id = data.get("id") if str(data.get("id", "")).startswith("or_") else (data.get("order") or {}).get("id")
    if not order_id: return {"ok": True}
    pay = await db.online_payments.find_one({"order_id": order_id}, {"_id": 0})
    if not pay or pay.get("applied"): return {"ok": True}
    order = await _pagarme("GET", f"/orders/{order_id}")
    await _settle_online_payment(pay, order.get("status"))
    return {"ok": True}


async def seed_plans():
    await db.plans.create_index("id", unique=True)
    await db.subscriptions.create_index("user_id")
    await db.billing_reminders.create_index("key", unique=True, sparse=True)
    await db.online_payments.create_index("id", unique=True)
    await db.online_payments.create_index("order_id")
    await db.infinitepay_orders.create_index("order_nsu", unique=True)
    await db.comandas.create_index("id", unique=True)
    await db.password_resets.create_index("token_hash")
    await _reconcile_online_payments()
    await _fix_due_dates_v17()
    try:
        await _billing_types_v32()
    except Exception as e:
        logger.warning(f"cobranca_v32: {e}")
    try:
        await _settings_unique()
    except Exception as e:
        logger.warning(f"settings_unique: {e}")
    for mig in (_compactar_numeracao_v50, _fechar_buracos_senhas_hoje, _liberar_senhas_excluidas_hoje):
        try:
            await mig()
        except Exception as e:
            logger.warning(f"{mig.__name__}: {e}")
    await db.email_log.create_index("created_at")
    await db.comandas.create_index([("unit_id", 1), ("status", 1)])
    # Planos de exemplo só na instalação (banco sem nenhum plano). Planos criados/excluídos no painel são mantidos.
    if await db.plans.count_documents({}) == 0 and not await db.settings.find_one({"id": "planos_iniciais"}):
        for p in DEFAULT_PLANS:
            await db.plans.insert_one({**p, "active": True, "included_services": DEFAULT_PLAN_INCLUDES.get(p["id"], [])})
        await db.settings.insert_one({"id": "planos_iniciais", "done_at": now_iso()})



# =====================================================================
# ---------------- InfinitePay: link de pagamento (PIX e crédito) ------
# O cliente paga na página da InfinitePay; o site confirma sozinho
# (webhook + conferência direta na API payment_check antes de dar baixa).
# =====================================================================
T.INFINITEPAY_HANDLE = os.environ.get("INFINITEPAY_HANDLE", "").strip().lstrip("$")
INFINITEPAY_API = "https://api.checkout.infinitepay.io"
FRONT_ROLES = ("master", "admin", "barbeiro", "recepcionista")


class InfinitePayIn(BaseModel):
    kind: str          # appointment | queue | subscription
    id: Optional[str] = None
    origin: Optional[str] = None  # endereço do site (para voltar e receber o aviso)


def _safe_origin(origin: Optional[str]) -> str:
    o = (origin or os.environ.get("SITE_URL") or "").strip().rstrip("/")
    u = urlparse(o)
    if u.scheme != "https" or not u.netloc:
        raise HTTPException(400, "Endereço do site inválido")
    return f"https://{u.netloc}"


def _find_checkout_url(res) -> Optional[str]:
    """Acha o link de pagamento na resposta, qualquer que seja o nome do campo."""
    if isinstance(res, dict):
        for k in ("url", "link", "checkout_url", "payment_url", "invoice_url"):
            v = res.get(k)
            if isinstance(v, str) and v.startswith("https://"): return v
        for v in res.values():
            found = _find_checkout_url(v)
            if found: return found
    elif isinstance(res, list):
        for v in res:
            found = _find_checkout_url(v)
            if found: return found
    elif isinstance(res, str) and res.startswith("https://") and "infinitepay" in res:
        return res
    return None


async def _ip_target(kind: str, ref_id: Optional[str], user: dict) -> dict:
    """Descobre o que está sendo pago, o valor e se o usuário pode pagar."""
    staff = user.get("role") in FRONT_ROLES
    if kind == "subscription":
        uid = user["id"]
        sub = await get_subscription(uid)
        if not sub: raise HTTPException(404, "Você não tem plano")
        plan = await get_plan(sub["plan_id"])
        return {"ref_id": sub["id"], "user_id": uid, "amount": float(sub["price"]),
                "description": f"Plano {plan['name'] if plan else sub['plan_id']} - mensalidade"}
    if kind == "comanda":
        c = await db.comandas.find_one({"id": ref_id or ""}, {"_id": 0})
        if not c: raise HTTPException(404, "Comanda não encontrada")
        if c["user_id"] != user["id"] and not staff: raise HTTPException(403, "Não autorizado")
        if c["status"] != "awaiting_payment": raise HTTPException(400, "Esta comanda não está aguardando pagamento")
        due = _totals(c)["due"]
        if due <= 0: raise HTTPException(400, "Nada a pagar")
        return {"ref_id": c["id"], "user_id": c["user_id"], "amount": due,
                "description": f"Comanda {c.get('number')} - {c.get('unit_name')}"}
    coll = {"appointment": "appointments", "queue": "queue"}.get(kind)
    if not coll or not ref_id: raise HTTPException(400, "Pagamento inválido")
    doc = await db[coll].find_one({"id": ref_id}, {"_id": 0})
    if not doc: raise HTTPException(404, "Atendimento não encontrado")
    if doc["user_id"] != user["id"] and not staff: raise HTTPException(403, "Não autorizado")
    if doc.get("paid"): raise HTTPException(400, "Este atendimento já está pago")
    if doc.get("comanda_id"):
        raise HTTPException(400, "Este atendimento já está em uma comanda: pague pela comanda")
    amount = float(doc.get("service_price") or 0)
    if amount <= 0: raise HTTPException(400, "Nada a pagar")
    return {"ref_id": ref_id, "user_id": doc["user_id"], "amount": amount,
            "description": f"{doc.get('service_name')} - {doc.get('unit_name') or T.EMAIL_FROM_NAME}"}


@api.get("/infinitepay/qr")
async def infinitepay_qr(url: str, user: dict = Depends(get_current_user)):
    """QR Code do link de pagamento (a recepção mostra no balcão e o cliente paga pelo celular)."""
    if user.get("role") not in ("master", "admin", "recepcionista", "barbeiro"): raise HTTPException(403, "Acesso restrito")
    u = urlparse(url)
    if u.scheme != "https" or not (u.netloc.endswith("infinitepay.io") or u.netloc.endswith("infinitepay.com.br")):
        raise HTTPException(400, "Link inválido")
    return {"qr": pix_qr_data_uri(url)}


@api.get("/infinitepay/config")
async def infinitepay_config(user: dict = Depends(get_current_user)):
    return {"enabled": bool(T.INFINITEPAY_HANDLE)}


@api.post("/infinitepay/link")
async def infinitepay_link(data: InfinitePayIn, user: dict = Depends(get_current_user)):
    if not T.INFINITEPAY_HANDLE: raise HTTPException(400, "Pagamento online desativado")
    t = await _ip_target(data.kind, data.id, user)
    origin = _safe_origin(data.origin)
    order_nsu = f"BL{uuid.uuid4().hex[:18]}"
    payer = await db.users.find_one({"id": t["user_id"]}, {"_id": 0, "name": 1, "email": 1, "phone": 1}) or {}
    body = {"handle": T.INFINITEPAY_HANDLE, "order_nsu": order_nsu,
            "items": [{"quantity": 1, "price": int(round(t["amount"] * 100)), "description": t["description"][:100]}],
            "redirect_url": f"{origin}/pagamento/retorno",
            "webhook_url": f"{origin}/api/infinitepay/webhook"}
    # Só nome e e-mail: o celular quem digita é o próprio pagador na página da InfinitePay
    # (ela manda o código de segurança para esse número; pré-preencher com o cadastro travava quem paga por outro celular)
    cust = {k: v for k, v in (("name", payer.get("name")), ("email", payer.get("email"))) if v}
    if cust: body["customer"] = cust
    # Obs.: nunca devolver 502/503/504 aqui: o proxy do Emergent troca a resposta pela página de erro da Cloudflare
    try:
        async with httpx.AsyncClient(timeout=25) as c:
            r = await c.post(f"{INFINITEPAY_API}/links", json=body, headers={"Accept": "application/json"})
    except Exception as e:
        logger.error(f"InfinitePay link (conexão): {e!r}")
        raise HTTPException(400, "Não foi possível falar com a InfinitePay agora. Tente de novo em instantes.")
    try:
        res = r.json() if r.content else {}
    except Exception:
        res = {"_texto": r.text[:500]}
    url = _find_checkout_url(res)
    if r.status_code >= 300 or not url:
        logger.error(f"InfinitePay link HTTP {r.status_code}: {str(res)[:800]}")
        motivo = (res.get("message") or res.get("error") or res.get("errors") or "") if isinstance(res, dict) else ""
        raise HTTPException(400, f"A InfinitePay não gerou o link (código {r.status_code}). {str(motivo)[:200]}".strip())
    await db.infinitepay_orders.insert_one({"order_nsu": order_nsu, "kind": data.kind, "ref_id": t["ref_id"],
                                           "user_id": t["user_id"], "amount": t["amount"], "url": url,
                                           "status": "pending", "created_by": user["id"], "created_at": now_iso()})
    return {"url": url, "order_nsu": order_nsu}


async def _ip_confirm(order_nsu: str, transaction_nsu: Optional[str], slug: Optional[str]) -> dict:
    """Confere direto na InfinitePay e, se pago, dá baixa (uma única vez)."""
    order = await db.infinitepay_orders.find_one({"order_nsu": order_nsu}, {"_id": 0})
    if not order: raise HTTPException(404, "Pedido não encontrado")
    if order.get("status") == "paid": return {"paid": True, "kind": order["kind"]}
    if not (transaction_nsu and slug): return {"paid": False, "kind": order["kind"]}
    async with httpx.AsyncClient(timeout=15) as c:
        r = await c.post(f"{INFINITEPAY_API}/payment_check", json={
            "handle": T.INFINITEPAY_HANDLE, "order_nsu": order_nsu, "transaction_nsu": transaction_nsu, "slug": slug})
    chk = r.json() if r.content else {}
    if not (chk.get("success") and chk.get("paid")): return {"paid": False, "kind": order["kind"]}
    raw = chk.get("paid_amount") or chk.get("amount")
    if raw is not None and float(raw) + 1 < order["amount"] * 100 and float(raw) + 0.01 < order["amount"]:
        logger.error(f"InfinitePay valor menor: {order_nsu} {raw} < {order['amount']}")
        return {"paid": False, "kind": order["kind"]}
    upd = await db.infinitepay_orders.update_one({"order_nsu": order_nsu, "status": {"$ne": "paid"}}, {"$set": {
        "status": "paid", "paid_at": now_iso(), "transaction_nsu": transaction_nsu, "slug": slug,
        "capture_method": chk.get("capture_method"), "installments": chk.get("installments")}})
    if upd.modified_count:
        method = {"pix": "pix", "credit_card": "credito", "debit_card": "debito"}.get(chk.get("capture_method") or "", "credito")
        if order["kind"] == "subscription":
            sub = await db.subscriptions.find_one({"id": order["ref_id"]}, {"_id": 0})
            if sub: await apply_subscription_payment(sub, order["amount"], method, "infinitepay")
        elif order["kind"] == "comanda":
            c = await db.comandas.find_one({"id": order["ref_id"]}, {"_id": 0})
            if c: await _settle_comanda(c, method, "InfinitePay", "infinitepay")
        else:
            coll = "appointments" if order["kind"] == "appointment" else "queue"
            await db[coll].update_one({"id": order["ref_id"]}, {"$set": {
                "paid": True, "payment_status": "paid", "payment_method": method, "paid_online": "infinitepay"}})
            if coll == "appointments":   # reserva paga: o horário fica confirmado
                r2 = await db.appointments.update_one(
                    {"id": order["ref_id"], "reserva_pagamento": True, "$or": [
                        {"status": "aguardando_pagamento"}, {"status": "cancelled", "reserva_expirada": True}]},
                    {"$set": {"status": "confirmed", "reserva_confirmada_em": now_iso()}})
                if r2.modified_count:
                    a = await db.appointments.find_one({"id": order["ref_id"]}, {"_id": 0}) or {}
                    if a.get("id"): _wa_background(_wa_confirmacao(a))
                    try:
                        html = booking_email_html(a.get("user_name"), a.get("service_name"), a.get("barber_name") or SEM_BARBEIRO,
                                                  a.get("unit_name"), a.get("date"), a.get("time"), float(a.get("service_price") or 0))
                        await send_email(to=a.get("user_email"),
                                         subject=f"Seu agendamento na {T.EMAIL_FROM_NAME} está confirmado", html=html)
                    except Exception as e:
                        logger.warning(f"email reserva paga: {e}")
            doc = await db[coll].find_one({"id": order["ref_id"]}, {"_id": 0})
            if doc:  # dinheiro recebido: entra no caixa da unidade no dia do pagamento
                await _book_charge_income(coll, doc, source="infinitepay")
    return {"paid": True, "kind": order["kind"]}


@api.post("/infinitepay/webhook")
async def infinitepay_webhook(request: Request):
    try:
        p = await request.json()
    except Exception:
        return {"ok": True}
    try:
        res = await _ip_confirm(str(p.get("order_nsu") or ""), p.get("transaction_nsu"), p.get("invoice_slug") or p.get("slug"))
    except HTTPException:
        return {"ok": True}  # pedido de outro sistema: ignora
    except Exception as e:
        logger.error(f"InfinitePay webhook: {e}")
        return Response(status_code=400)  # a InfinitePay tenta de novo
    return {"ok": True, "paid": res["paid"]}


@api.get("/infinitepay/return")
async def infinitepay_return(order_nsu: str, transaction_nsu: Optional[str] = None, slug: Optional[str] = None,
                             user: dict = Depends(get_current_user)):
    try:
        return await _ip_confirm(order_nsu, transaction_nsu, slug)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"InfinitePay retorno: {e}")
        return {"paid": False}



# =====================================================================
# ---------------- Comandas: atendimento do barbeiro até o pagamento ---
# Barbeiro inicia (confere o serviço), acrescenta serviços/produtos e
# finaliza. A recepção recebe tudo num pagamento só (PIX no site ou
# maquineta/dinheiro) e o valor entra no caixa da unidade.
# =====================================================================
COMANDA_ROLES = ("master", "admin", "recepcionista", "barbeiro")
CARD_LABELS = {"pix": "Pix maquininha", "credito": "Crédito maquininha", "debito": "Débito maquininha", "dinheiro": "Dinheiro"}


async def require_comanda(user: dict = Depends(get_current_user)) -> dict:
    if user.get("role") not in COMANDA_ROLES: raise HTTPException(403, "Acesso restrito")
    return user


async def _my_barber(user: dict, barber_id: Optional[str] = None) -> dict:
    if user.get("role") == "barbeiro":
        b = await db.barbers.find_one({"user_id": user["id"]}, {"_id": 0})
        if not b: raise HTTPException(400, "Seu login ainda não está ligado a um perfil de barbeiro. Peça ao master (Equipe).")
        return b
    if not barber_id: raise HTTPException(400, "Escolha o barbeiro")
    b = await db.barbers.find_one({"id": barber_id}, {"_id": 0})
    if not b: raise HTTPException(404, "Barbeiro não encontrado")
    check_unit(user, b["unit_id"])
    return b


def _can_see_comanda(user: dict, c: dict):
    if user.get("role") == "barbeiro":
        if c.get("barber_user_id") != user["id"]: raise HTTPException(403, "Esta comanda é de outro barbeiro")
    else:
        check_unit(user, c.get("unit_id"))


def _totals(c: dict) -> dict:
    serv = round(sum(float(i["price"]) * int(i.get("qty") or 1) for i in c["items"] if i["kind"] == "service"), 2)
    prod = round(sum(float(i["price"]) * int(i.get("qty") or 1) for i in c["items"] if i["kind"] == "product"), 2)
    bruto = round(serv + prod, 2)
    # desconto dado pela recepção: sai primeiro dos serviços, o que sobrar sai dos produtos
    disc = round(min(max(float(c.get("discount") or 0), 0.0), bruto), 2)
    d_serv = round(min(disc, serv), 2)
    serv, prod = round(serv - d_serv, 2), round(prod - (disc - d_serv), 2)
    total = round(serv + prod, 2)
    prepaid = round(float(c.get("prepaid") or 0), 2)
    return {"services_total": serv, "products_total": prod, "total": total, "due": round(max(total - prepaid, 0), 2),
            "discount": disc, "subtotal": bruto}


def _fator_prod(c: dict) -> float:
    """Quanto sobra dos produtos depois do desconto (1 = sem desconto nos produtos)."""
    bruto = sum(float(i["price"]) * int(i.get("qty") or 1) for i in c["items"] if i["kind"] == "product")
    return (_totals(c)["products_total"] / bruto) if bruto else 1.0


_MONEY_KEYS = ("price", "list_price", "total", "due", "prepaid", "services_total", "products_total", "payment_method",
               "payment_detail", "service_price", "prepaid_method", "commission_pct", "commission", "amount", "received_by",
               "prepaid_booked", "client_informed_pix", "sale_price", "discount", "subtotal", "discount_reason", "discount_pct")


def _no_money(doc, user: dict):
    """Barbeiro não vê valores: só descrições (serviços, produtos, cliente e situação)."""
    if user.get("role") != "barbeiro": return doc
    if isinstance(doc, list): return [_no_money(d, user) for d in doc]
    if not isinstance(doc, dict): return doc
    out = {k: v for k, v in doc.items() if k not in _MONEY_KEYS}
    if isinstance(out.get("items"), list):
        out["items"] = [{k: v for k, v in i.items() if k not in _MONEY_KEYS} if isinstance(i, dict) else i for i in out["items"]]
    return out


async def _service_item(client: dict, svc: dict) -> dict:
    price, included = await price_for(client, svc)
    return {"id": str(uuid.uuid4()), "kind": "service", "ref_id": svc["id"], "name": svc["name"], "qty": 1,
            "price": price, "list_price": float(svc.get("price") or 0), "included": included}


async def _get_comanda(cid: str, user: dict) -> dict:
    c = await db.comandas.find_one({"id": cid}, {"_id": 0})
    if not c: raise HTTPException(404, "Comanda não encontrada")
    _can_see_comanda(user, c)
    return c


@api.get("/barber/desk")
async def barber_desk(barber_id: Optional[str] = None, user: dict = Depends(require_comanda)):
    """Tela do barbeiro (tablet): agenda do dia, fila da unidade e comandas abertas dele."""
    if user.get("role") == "recepcionista": raise HTTPException(403, "Tela do barbeiro")
    b = await _my_barber(user, barber_id)
    today = today_local().isoformat()
    appts = await db.appointments.find({"barber_id": b["id"], "date": today, "status": "confirmed",
                                        "comanda_id": {"$exists": False}, "queue_id": {"$exists": False}},
                                       {"_id": 0}).sort("time", 1).to_list(100)
    queue = await db.queue.find({"unit_id": b["unit_id"], "status": {"$in": ["waiting", "in_service"]},
                                 "comanda_id": {"$exists": False},
                                 "$or": [{"barber_id": None}, {"barber_id": {"$exists": False}}, {"barber_id": b["id"]}]},
                                {"_id": 0}).sort("joined_at", 1).to_list(100)
    queue = _fila_ordenada(queue)
    comandas = await db.comandas.find({"barber_id": b["id"], "status": "open"}, {"_id": 0}).sort("created_at", 1).to_list(50)
    waiting_pay = await db.comandas.find({"barber_id": b["id"], "status": "awaiting_payment"},
                                         {"_id": 0}).sort("finished_at", -1).to_list(50)
    return {"barber": {k: b.get(k) for k in ("id", "name", "unit_id", "photo")},
            "unit_name": T.UNIT_INDEX[b["unit_id"]].name if b.get("unit_id") in T.UNIT_INDEX else None,
            "appointments": _no_money(await _with_plan(appts), user), "queue": _no_money(await _with_plan(queue), user),
            "open": _no_money([{**c, **_totals(c)} for c in comandas], user),
            "awaiting": _no_money([{**c, **_totals(c)} for c in waiting_pay], user)}


class ComandaStartIn(BaseModel):
    source: str                      # appointment | queue
    ref_id: str
    same_service: bool = True        # "O serviço condiz com o agendado?" Sim = True
    service_ids: List[str] = []      # Não, editar: serviços escolhidos pelo barbeiro
    barber_id: Optional[str] = None  # só para master/admin testar


@api.post("/comandas/start")
async def comanda_start(data: ComandaStartIn, user: dict = Depends(require_comanda)):
    if user.get("role") == "recepcionista": raise HTTPException(403, "Quem inicia o atendimento é o barbeiro")
    b = await _my_barber(user, data.barber_id)
    coll = {"appointment": "appointments", "queue": "queue"}.get(data.source)
    if not coll: raise HTTPException(400, "Origem inválida")
    ref = await db[coll].find_one({"id": data.ref_id}, {"_id": 0})
    if not ref: raise HTTPException(404, "Atendimento não encontrado")
    if ref.get("comanda_id"):
        c = await db.comandas.find_one({"id": ref["comanda_id"]}, {"_id": 0})
        if c and c["status"] != "cancelled": return _no_money({**c, **_totals(c)}, user)
    if ref.get("unit_id") != b["unit_id"]: raise HTTPException(400, "Este atendimento é de outra unidade")
    if coll == "appointments" and ref.get("status") != "confirmed": raise HTTPException(400, "Agendamento não está confirmado")
    if coll == "queue" and ref.get("status") not in ("waiting", "in_service"): raise HTTPException(400, "Cliente não está na fila")
    client = await db.users.find_one({"id": ref["user_id"]}, {"_id": 0}) or {"id": ref["user_id"]}

    if data.same_service:
        ids = [i["id"] for i in (ref.get("items") or [])] or [ref.get("service_id")]
        ids = [i for i in ids if i]
    else:
        ids = list(dict.fromkeys(data.service_ids))
        if not ids: raise HTTPException(400, "Escolha pelo menos um serviço")
    return await _create_comanda(data.source, ref, b, client, ids, data.same_service, user)


async def _create_comanda(source: str, ref: dict, b: dict, client: dict, ids: List[str], same_service: bool, user: dict) -> dict:
    """Abre a comanda (Comanda Fila ou Comanda Agendamento) com os serviços pedidos."""
    linked_q = None
    if source == "queue" and ref.get("appointment_id"):
        # Cliente agendado que confirmou presença: a comanda é do agendamento (pagamento antecipado etc.)
        appt = await db.appointments.find_one({"id": ref["appointment_id"]}, {"_id": 0})
        if appt and appt.get("status") == "confirmed":
            if appt.get("comanda_id"):
                ex = await db.comandas.find_one({"id": appt["comanda_id"]}, {"_id": 0})
                if ex and ex["status"] != "cancelled": return _no_money({**ex, **_totals(ex)}, user)
            linked_q, source, ref = ref, "appointment", appt
    coll = "appointments" if source == "appointment" else "queue"
    svcs = {x["id"]: x for x in await db.services.find({"id": {"$in": ids}}, {"_id": 0}).to_list(50)}
    if any(i not in svcs for i in ids): raise HTTPException(400, "Serviço inválido")
    items = [await _service_item(client, svcs[i]) for i in ids]

    prepaid = 0.0
    if ref.get("paid") and float(ref.get("service_price") or 0) > 0:
        prepaid = float(ref["service_price"])   # já pago online antes do atendimento
    numero = await _proximo_numero_comanda()
    c = {"id": str(uuid.uuid4()), "number": numero, "status": "open",
         "source": source, "kind_label": "Comanda Fila" if source == "queue" else "Comanda Agendamento",
         "ref_id": ref["id"], "user_id": ref["user_id"],
         "user_name": ref.get("user_name") or client.get("name"), "user_phone": ref.get("user_phone") or client.get("phone"),
         "barber_id": b["id"], "barber_name": b["name"], "barber_user_id": b.get("user_id"),
         "commission_pct": float(b.get("commission_pct", 40.0)),
         "unit_id": b["unit_id"], "unit_name": T.UNIT_INDEX[b["unit_id"]].name,
         "scheduled": ref.get("service_name"), "service_changed": not same_service,
         "items": items, "prepaid": prepaid, "prepaid_method": ref.get("payment_method") if prepaid else None,
         "prepaid_booked": bool(prepaid and ref.get("finance_booked")),
         "client_informed_pix": ref.get("payment_status") == "informed",
         "date": today_local().isoformat(), "created_at": now_iso(), "started_by": user["id"]}
    await db.comandas.insert_one(c); c.pop("_id", None)
    if coll == "queue" and ref["status"] == "waiting":
        await _start_service(ref, b["id"], user)
    await db[coll].update_one({"id": ref["id"]}, {"$set": {"comanda_id": c["id"], "barber_id": b["id"], "barber_name": b["name"]}})
    if linked_q:
        if linked_q.get("status") == "waiting":
            await _start_service(linked_q, b["id"], user)
        await db.queue.update_one({"id": linked_q["id"]}, {"$set": {"comanda_id": c["id"], "barber_id": b["id"], "barber_name": b["name"]}})
    elif source == "appointment" and ref.get("queue_id"):
        await db.queue.update_many({"id": ref["queue_id"], "status": {"$in": ["waiting", "in_service"]}},
                                   {"$set": {"status": "in_service", "called_at": now_iso(), "comanda_id": c["id"],
                                             "barber_id": b["id"], "barber_name": b["name"]}})
    return _no_money({**c, **_totals(c)}, user)


class QueueComandaIn(BaseModel):
    barber_id: Optional[str] = None


@api.post("/queue/{qid}/comanda")
async def queue_to_comanda(qid: str, data: Optional[QueueComandaIn] = None, user: dict = Depends(require_comanda)):
    """Fila -> 'Comanda Fila' (para concluir pela tela da fila: acrescentar serviços/produtos e receber)."""
    ref = await db.queue.find_one({"id": qid}, {"_id": 0})
    if not ref: raise HTTPException(404, "Entrada não encontrada")
    if ref.get("comanda_id"):
        c = await db.comandas.find_one({"id": ref["comanda_id"]}, {"_id": 0})
        if c and c["status"] != "cancelled":
            _can_see_comanda(user, c)
            return _no_money({**c, **_totals(c)}, user)
    if ref.get("status") not in ("waiting", "in_service"): raise HTTPException(400, "Cliente não está na fila")
    if user.get("role") == "barbeiro":
        b = await _my_barber(user)
    else:
        check_unit(user, ref.get("unit_id"))
        bid = (data.barber_id if data else None) or ref.get("barber_id")
        if not bid: raise HTTPException(400, "Escolha o barbeiro que vai atender")
        b = await db.barbers.find_one({"id": bid}, {"_id": 0})
        if not b: raise HTTPException(404, "Barbeiro não encontrado")
    if ref.get("unit_id") != b.get("unit_id"): raise HTTPException(400, "Este atendimento é de outra unidade")
    client = await db.users.find_one({"id": ref["user_id"]}, {"_id": 0}) or {"id": ref["user_id"]}
    ids = [i for i in ([i["id"] for i in (ref.get("items") or [])] or [ref.get("service_id")]) if i]
    return await _create_comanda("queue", ref, b, client, ids, True, user)


class ComandaItemIn(BaseModel):
    kind: str          # service | product
    ref_id: str
    qty: int = 1


@api.post("/comandas/{cid}/items")
async def comanda_add_item(cid: str, data: ComandaItemIn, user: dict = Depends(require_comanda)):
    c = await _get_comanda(cid, user)
    if c["status"] not in ("open", "awaiting_payment"): raise HTTPException(400, "Comanda já fechada")
    qty = max(1, int(data.qty or 1))
    if data.kind == "service":
        svc = await db.services.find_one({"id": data.ref_id}, {"_id": 0})
        if not svc: raise HTTPException(404, "Serviço não encontrado")
        client = await db.users.find_one({"id": c["user_id"]}, {"_id": 0}) or {"id": c["user_id"]}
        item = {**await _service_item(client, svc), "added": True}
    elif data.kind == "product":
        prod = await db.inventory.find_one({"id": data.ref_id}, {"_id": 0})
        if not prod or float(prod.get("sale_price") or 0) <= 0: raise HTTPException(404, "Produto não disponível para venda")
        used = sum(int(i.get("qty") or 1) for i in c["items"] if i["kind"] == "product" and i["ref_id"] == prod["id"])
        have = int((prod.get("stock") or {}).get(c["unit_id"], 0))
        if have < used + qty: raise HTTPException(400, f"Estoque insuficiente de {prod['name']} nesta unidade ({have})")
        list_price = float(prod["sale_price"])
        plan = await _plan_info(c["user_id"])
        disc = T.PLAN_PRODUCT_DISCOUNT if plan and plan.get("status") == "regular" else 0.0
        item = {"id": str(uuid.uuid4()), "kind": "product", "ref_id": prod["id"], "name": prod["name"], "qty": qty,
                "price": round(list_price * (1 - disc), 2), "list_price": list_price, "discount_pct": round(disc * 100),
                "commission_pct": float(prod.get("commission_pct", T.PRODUCT_COMMISSION_PCT)), "added": True}
    else:
        raise HTTPException(400, "Tipo inválido")
    await db.comandas.update_one({"id": cid}, {"$push": {"items": item}})
    c["items"].append(item)
    return _no_money({**c, **_totals(c)}, user)


@api.delete("/comandas/{cid}/items/{item_id}")
async def comanda_remove_item(cid: str, item_id: str, user: dict = Depends(require_comanda)):
    c = await _get_comanda(cid, user)
    if c["status"] not in ("open", "awaiting_payment"): raise HTTPException(400, "Comanda já fechada")
    items = [i for i in c["items"] if i["id"] != item_id]
    if not [i for i in items if i["kind"] == "service"]: raise HTTPException(400, "A comanda precisa de pelo menos um serviço")
    await db.comandas.update_one({"id": cid}, {"$set": {"items": items}})
    c["items"] = items
    return _no_money({**c, **_totals(c)}, user)


class BarberChangeIn(BaseModel):
    barber_id: str


async def _barber_for_unit(bid: str, unit_id: str) -> dict:
    b = await db.barbers.find_one({"id": bid}, {"_id": 0})
    if not b: raise HTTPException(404, "Barbeiro não encontrado")
    if b.get("unit_id") != unit_id: raise HTTPException(400, "Este barbeiro é de outra unidade")
    return b


@api.post("/comandas/{cid}/barber")
async def comanda_change_barber(cid: str, data: BarberChangeIn, user: dict = Depends(require_comanda)):
    """Trocar o barbeiro do atendimento (ex.: chamou o cliente de outro barbeiro sem querer).
    Comissão, fichas e vendas de produto passam para o barbeiro certo."""
    c = await _get_comanda(cid, user)
    if c["status"] == "cancelled": raise HTTPException(400, "Comanda cancelada")
    if user.get("role") == "barbeiro" and c["status"] != "open":
        raise HTTPException(403, "Depois de finalizada, quem troca o barbeiro é a recepção")
    b = await _barber_for_unit(data.barber_id, c["unit_id"])
    if b["id"] != c["barber_id"]:
        upd = {"barber_id": b["id"], "barber_name": b["name"], "barber_user_id": b.get("user_id"),
               "commission_pct": float(b.get("commission_pct", 40.0))}
        await db.comandas.update_one({"id": cid}, {"$set": upd})
        coll = "appointments" if c["source"] == "appointment" else "queue"
        bset = {"barber_id": b["id"], "barber_name": b["name"]}
        await db[coll].update_one({"id": c["ref_id"]}, {"$set": bset})
        await db.queue.update_many({"comanda_id": cid}, {"$set": bset})
        await db.product_sales.update_many({"comanda_id": cid}, {"$set": bset})
        await db.feedback_requests.update_many({"ref_id": {"$in": [cid, c["ref_id"]]}}, {"$set": bset})
        await audit(user, "trocar_barbeiro", {"target": f"comanda #{c.get('number')}", "de": c.get("barber_name"), "para": b["name"]})
    c = await db.comandas.find_one({"id": cid}, {"_id": 0})
    return _no_money({**c, **_totals(c)}, user)


@api.post("/queue/{qid}/barber")
async def queue_change_barber(qid: str, data: BarberChangeIn, user: dict = Depends(require_staff)):
    """Trocar o barbeiro de quem está na fila / em atendimento."""
    e = await db.queue.find_one({"id": qid}, {"_id": 0})
    if not e: raise HTTPException(404, "Entrada não encontrada")
    check_unit(user, e.get("unit_id"))
    if e.get("comanda_id"):
        return await comanda_change_barber(e["comanda_id"], data, user)
    if e.get("status") not in ("waiting", "in_service"): raise HTTPException(400, "Este cliente não está mais na fila")
    b = await _barber_for_unit(data.barber_id, e["unit_id"])
    await db.queue.update_one({"id": qid}, {"$set": {"barber_id": b["id"], "barber_name": b["name"]}})
    if e.get("appointment_id"):
        await db.appointments.update_one({"id": e["appointment_id"]}, {"$set": {"barber_id": b["id"], "barber_name": b["name"]}})
    await audit(user, "trocar_barbeiro", {"target": e.get("user_name"), "de": e.get("barber_name"), "para": b["name"]})
    return {"ok": True}


@api.post("/comandas/{cid}/finish")
async def comanda_finish(cid: str, user: dict = Depends(require_comanda)):
    """Barbeiro finaliza: o atendimento vai para a recepção cobrar."""
    c = await _get_comanda(cid, user)
    if c["status"] != "open": raise HTTPException(400, "Comanda já finalizada")
    return await _finish_comanda(c, user)


async def _concluir_agendamento_por_comanda(appt: dict, user: dict, method: Optional[str] = None,
                                            date: Optional[str] = None) -> Optional[dict]:
    """'Concluir' um agendamento sem passar pela fila: abre a Comanda Agendamento com os serviços dele,
    finaliza e (se já pago, incluso no plano ou recebido agora) lança no caixa. Sem forma de pagamento,
    a comanda fica aguardando pagamento na recepção."""
    b = await db.barbers.find_one({"id": appt.get("barber_id")}, {"_id": 0}) if appt.get("barber_id") else None
    if not b or b.get("unit_id") not in T.UNIT_INDEX: return None
    client = await db.users.find_one({"id": appt["user_id"]}, {"_id": 0}) or {"id": appt["user_id"]}
    ids = [i for i in ([i.get("id") for i in (appt.get("items") or [])] or [appt.get("service_id")]) if i]
    if not ids: return None
    await _create_comanda("appointment", appt, b, client, ids, True, user)
    fresh = await db.appointments.find_one({"id": appt["id"]}, {"_id": 0, "comanda_id": 1})
    c = await db.comandas.find_one({"id": (fresh or {}).get("comanda_id")}, {"_id": 0})
    if not c: return None
    # o que foi marcado no agendamento como "incluso no plano" continua incluso
    incl = {i.get("id") for i in (appt.get("items") or []) if i.get("included")}
    if incl and c["status"] == "open":
        for i in c["items"]:
            if i.get("kind") == "service" and i.get("ref_id") in incl:
                i.update({"price": 0.0, "included": True})
        await db.comandas.update_one({"id": c["id"]}, {"$set": {"items": c["items"]}})
    if date and date != c.get("date"):
        await db.comandas.update_one({"id": c["id"]}, {"$set": {"date": date}}); c["date"] = date
    if c["status"] == "open":
        c = await _finish_comanda(c, user)
    if c.get("status") == "awaiting_payment" and method in ("pix", "credito", "debito", "dinheiro"):
        c = await db.comandas.find_one({"id": c["id"]}, {"_id": 0})
        if await _settle_comanda(c, method, CARD_LABELS.get(method) or METHOD_LABEL.get(method), user.get("id")):
            c["status"] = "paid"
    await audit(user, "concluir_agendamento", {"target": appt.get("user_name"), "agendamento": appt["id"],
                                               "comanda": c.get("number"), "status_comanda": c.get("status")})
    return c


async def _finish_comanda(c: dict, user: dict) -> dict:
    cid = c["id"]
    t = _totals(c)
    serv_names = " + ".join(i["name"] for i in c["items"] if i["kind"] == "service")
    coll = "appointments" if c["source"] == "appointment" else "queue"
    ref_upd = {"service_name": serv_names, "service_price": t["services_total"], "comanda_id": cid,
               "finance_booked": True, "barber_id": c["barber_id"], "barber_name": c["barber_name"]}
    if coll == "appointments":
        ref_upd.update({"status": "completed", "completed_at": now_iso()})
    else:
        ref_upd.update({"status": "done", "done_at": now_iso(), "date": today_local().isoformat()})
    await db[coll].update_one({"id": c["ref_id"]}, {"$set": ref_upd})
    if coll == "appointments":   # cliente agendado que passou pela fila (confirmou presença)
        await db.queue.update_many({"appointment_id": c["ref_id"], "status": {"$in": ["waiting", "in_service"]}},
                                   {"$set": {"status": "closed", "done_at": now_iso()}})
    # produtos saem do estoque no fechamento do atendimento
    for i in c["items"]:
        if i["kind"] == "product":
            try:
                await _inv_move(i["ref_id"], c["unit_id"], -int(i.get("qty") or 1), f"comanda #{c.get('number')}", user)
            except HTTPException as e:
                logger.warning(f"Estoque comanda {c.get('number')}: {e.detail}")
    await db.comandas.update_one({"id": cid}, {"$set": {"status": "awaiting_payment", "finished_at": now_iso(), **t}})
    c.update({"status": "awaiting_payment", **t})
    if t["due"] <= 0:  # tudo incluso no plano ou já pago online
        await _settle_comanda(c, "plano" if t["total"] <= 0 else (c.get("prepaid_method") or "pix"), None, "automatico")
        c["status"] = "paid"
    return _no_money(c, user)


async def _reprecificar_comandas(user_id: Optional[str] = None) -> int:
    """Comandas ainda não recebidas acompanham o plano do cliente em tempo real: se a situação ou o plano
    mudar, os serviços são recalculados (e a comanda que ficar sem custo é fechada como plano)."""
    q = {"status": {"$in": ["open", "awaiting_payment"]}}
    if user_id: q["user_id"] = user_id
    n = 0
    clientes = {}
    for c in await db.comandas.find(q, {"_id": 0}).to_list(500):
        uid = c.get("user_id")
        if uid not in clientes:
            clientes[uid] = await db.users.find_one({"id": uid}, {"_id": 0, "password_hash": 0}) or {"id": uid}
        mudou = False
        for i in c.get("items") or []:
            if i.get("kind") != "service": continue
            svc = await db.services.find_one({"id": i.get("ref_id")}, {"_id": 0})
            if not svc: continue
            p, inc = await price_for(clientes[uid], svc)
            if round(float(i.get("price") or 0), 2) != round(p, 2) or bool(i.get("included")) != bool(inc):
                i.update({"price": p, "included": inc}); mudou = True
        if not mudou: continue
        t = _totals(c)
        upd = {"items": c["items"], **(t if c["status"] == "awaiting_payment" else {})}
        r = await db.comandas.update_one({"id": c["id"], "status": c["status"]}, {"$set": upd})
        if not r.modified_count: continue
        n += 1
        if c["status"] == "awaiting_payment" and t["due"] <= 0:
            c.update(upd)
            await _settle_comanda(c, "plano" if t["total"] <= 0 else (c.get("prepaid_method") or "pix"), None, "automatico")
    return n


async def _settle_comanda(c: dict, method: str, detail: Optional[str], by: str, pays: Optional[list] = None):
    """Recebe a comanda (uma única vez): caixa da unidade, venda de produtos e baixa no atendimento."""
    t = _totals(c)
    r = await db.comandas.update_one({"id": c["id"], "status": "awaiting_payment"}, {"$set": {
        "status": "paid", "payment_method": method, "payment_detail": detail, "paid_at": now_iso(),
        "received_by": by, "payments": pays, **t}})
    if not r.modified_count: return False
    # pagamento dividido (ex.: parte no dinheiro, parte no PIX): cada forma vira um lançamento no caixa
    fila_pag = [[p["method"], round(float(p["amount"]), 2)] for p in (pays or [])]

    async def _caixa(category: str, desc: str, valor: float):
        if not fila_pag:
            await db.finance.insert_one(FinanceEntry(
                kind="income", category=category, description=desc, amount=round(valor, 2), unit_id=c["unit_id"],
                unit_name=c["unit_name"], method=method, date=today_local().isoformat(), source="comanda").model_dump())
            return
        resto = round(valor, 2)
        while resto > 0.004 and fila_pag:
            m, disp = fila_pag[0]
            parte = resto if len(fila_pag) == 1 else round(min(disp, resto), 2)
            await db.finance.insert_one(FinanceEntry(
                kind="income", category=category, description=f"{desc} · parte em {METHOD_LABEL.get(m, m)}",
                amount=parte, unit_id=c["unit_id"], unit_name=c["unit_name"], method=m,
                date=today_local().isoformat(), source="comanda").model_dump())
            resto = round(resto - parte, 2)
            fila_pag[0][1] = round(disp - parte, 2)
            if fila_pag[0][1] <= 0.004: fila_pag.pop(0)
    today = today_local().isoformat()
    who = c.get("user_name") or ""
    serv_desc = f"Comanda #{c.get('number')} · " + " + ".join(i["name"] for i in c["items"] if i["kind"] == "service") + f" · {who} · {c['barber_name']}"
    pre = round(min(float(c.get("prepaid") or 0), t["total"]), 2)
    if pre > 0 and not c.get("prepaid_booked"):  # parte paga antes e ainda não lançada no caixa
        await db.finance.insert_one(FinanceEntry(
            kind="income", category="Atendimento (comanda)", description=serv_desc + " · pago antecipado",
            amount=pre, unit_id=c["unit_id"], unit_name=c["unit_name"], method=c.get("prepaid_method") or "pix",
            date=today, source="comanda").model_dump())
    rest_serv = round(t["services_total"] - min(pre, t["services_total"]), 2)
    if rest_serv > 0:
        await _caixa("Atendimento (comanda)", serv_desc, rest_serv)
    prod_due = round(t["products_total"] - max(pre - t["services_total"], 0), 2)
    if t["products_total"] > 0:
        if prod_due > 0:
            await _caixa("Venda de Produto", f"Comanda #{c.get('number')} · " + ", ".join(f"{i['qty']}x {i['name']}" for i in c["items"] if i["kind"] == "product") + f" · {c['barber_name']}", prod_due)
        for i in c["items"]:
            if i["kind"] != "product": continue
            total = round(float(i["price"]) * int(i["qty"]) * _fator_prod(c), 2)
            pct = float(i.get("commission_pct", 20.0))
            await db.product_sales.insert_one({
                "id": str(uuid.uuid4()), "item_id": i["ref_id"], "item_name": i["name"], "quantity": int(i["qty"]),
                "unit_price": float(i["price"]), "discount_pct": i.get("discount_pct", 0), "total": total,
                "barber_id": c["barber_id"], "barber_name": c["barber_name"], "commission_pct": pct,
                "commission": round(total * pct / 100, 2), "method": method, "date": today,
                "created_at": now_iso(), "comanda_id": c["id"]})
    coll = "appointments" if c["source"] == "appointment" else "queue"
    await db[coll].update_one({"id": c["ref_id"]}, {"$set": {
        "paid": True, "payment_status": "paid", "payment_method": method, "finance_booked": True}})
    return True


class PayPartIn(BaseModel):
    method: str
    amount: float


class ComandaPayIn(BaseModel):
    method: Optional[str] = None             # pix | credito | debito | dinheiro (uma forma só)
    payments: Optional[List[PayPartIn]] = None   # ou duas formas: [{method, amount}, ...]


class ComandaDiscountIn(BaseModel):
    amount: Optional[float] = None   # desconto em R$
    pct: Optional[float] = None      # ou em % do total
    reason: Optional[str] = None
    auth_email: Optional[str] = None   # quem autoriza (recepcionista ou master); vazio = quem está logado
    password: Optional[str] = None     # senha de quem autoriza


@api.post("/comandas/{cid}/discount")
async def comanda_discount(cid: str, data: ComandaDiscountIn, user: dict = Depends(require_front)):
    """Recepção/master: desconto na comanda antes de receber (em R$ ou %). Desconto 0 remove."""
    c = await _get_comanda(cid, user)
    if c["status"] not in ("open", "awaiting_payment"):
        raise HTTPException(400, "Só dá para dar desconto em comanda que ainda não foi recebida")
    # todo desconto precisa da senha de um recepcionista ou master
    email = (data.auth_email or user.get("email") or "").strip()
    autor = await db.users.find_one({"email": email.lower()}, {"_id": 0}) or await db.users.find_one({"email": email}, {"_id": 0})
    if (not autor or autor.get("role") not in ("recepcionista", "master", "admin") or not autor.get("password_hash")
            or not verify_password(data.password or "", autor["password_hash"])):
        await audit(user, "desconto_comanda_negado", {"target": c.get("user_name"), "comanda": c.get("number"), "autorizador": email})
        raise HTTPException(403, "Senha incorreta: o desconto precisa da senha de um recepcionista ou master")
    bruto = _totals({**c, "discount": 0})["total"]
    if data.pct is not None:
        if not 0 <= float(data.pct) <= 100: raise HTTPException(400, "Percentual inválido")
        valor = round(bruto * float(data.pct) / 100, 2)
    else:
        valor = round(float(data.amount or 0), 2)
    if valor < 0 or valor > bruto:
        raise HTTPException(400, f"O desconto precisa ficar entre R$ 0,00 e R$ {bruto:.2f}".replace(".", ","))
    upd = {"discount": valor, "discount_pct": float(data.pct) if data.pct is not None and valor else None,
           "discount_reason": ((data.reason or "").strip()[:80] or None) if valor else None,
           "discount_by": user["id"], "discount_authorized_by": autor.get("name") or autor.get("email"),
           "discount_at": now_iso()}
    t = _totals({**c, **upd})
    extra = t if c["status"] == "awaiting_payment" else {}
    r = await db.comandas.update_one({"id": cid, "status": c["status"]}, {"$set": {**upd, **extra}})
    if not r.modified_count and not r.matched_count: raise HTTPException(409, "A comanda mudou, atualize a tela")
    await audit(user, "desconto_comanda", {"target": c.get("user_name"), "comanda": c.get("number"),
                                           "desconto": valor, "motivo": upd["discount_reason"],
                                           "autorizado_por": upd["discount_authorized_by"]})
    c = await db.comandas.find_one({"id": cid}, {"_id": 0})
    return {**c, **_totals(c)}


class VendaItemIn(BaseModel):
    item_id: str
    quantity: int = 1


class VendaAvulsaIn(BaseModel):
    unit_id: Optional[str] = None
    items: List[VendaItemIn]
    seller: str                         # "b:<id do barbeiro>" ou "u:<id de quem é da equipe>"
    cpf: Optional[str] = None
    client_name: Optional[str] = None
    phone: Optional[str] = None
    method: Optional[str] = None
    payments: Optional[List[PayPartIn]] = None
    simular: bool = False


async def _vendedores(unit_id: str) -> list:
    """Quem pode constar como vendedor no balcão: barbeiros da unidade, recepção da unidade e masters."""
    out = []
    for b in await db.barbers.find({"unit_id": unit_id}, {"_id": 0}).sort("name", 1).to_list(100):
        if b.get("active") is False: continue
        out.append({"key": f"b:{b['id']}", "name": b["name"], "kind": "Barbeiro"})
    for u in await db.users.find({"role": {"$in": ["recepcionista", "master", "admin"]}},
                                 {"_id": 0, "id": 1, "name": 1, "role": 1, "unit_id": 1}).sort("name", 1).to_list(200):
        if u["role"] == "recepcionista" and u.get("unit_id") not in (None, "", unit_id): continue
        out.append({"key": f"u:{u['id']}", "name": u.get("name") or "", "kind": "Recepção" if u["role"] == "recepcionista" else "Master"})
    return out


@api.get("/sales/sellers")
async def sales_sellers(unit_id: Optional[str] = None, user: dict = Depends(require_front)):
    u = await _inv_unit(user, unit_id)
    if not u: raise HTTPException(400, "Escolha a unidade")
    return await _vendedores(u)


@api.post("/sales/avulsa")
async def venda_avulsa(data: VendaAvulsaIn, user: dict = Depends(require_front)):
    """Venda de produto no balcão (sem atendimento): baixa no estoque, caixa da unidade, comissão de quem
    vendeu (barbeiro ou recepção) e 5% de desconto para cliente de plano em dia (reconhecido pelo CPF)."""
    u = await _inv_unit(user, data.unit_id)
    if not u or u not in T.UNIT_INDEX: raise HTTPException(400, "Escolha a unidade")
    vend = next((v for v in await _vendedores(u) if v["key"] == data.seller), None)
    if not vend: raise HTTPException(400, "Escolha quem está vendendo")
    cliente = None
    d = re.sub(r"\D", "", data.cpf or "")
    if d:
        if len(d) != 11: raise HTTPException(400, "CPF incompleto")
        cliente = await db.users.find_one({"cpf": {"$in": [_cpf_fmt(d), d]}}, {"_id": 0, "password_hash": 0})
    plano = await _plan_info(cliente["id"]) if cliente else None
    desc = T.PLAN_PRODUCT_DISCOUNT if plano and plano.get("status") == "regular" else 0.0
    linhas = []
    for it in data.items:
        qty = int(it.quantity or 0)
        if qty <= 0: continue
        prod = await db.inventory.find_one({"id": it.item_id}, {"_id": 0})
        if not prod: raise HTTPException(404, "Produto não encontrado")
        preco = float(prod.get("sale_price") or 0)
        if preco <= 0: raise HTTPException(400, f"{prod['name']} não tem preço de venda")
        have = int((prod.get("stock") or {}).get(u, 0))
        ja = sum(x["qty"] for x in linhas if x["prod"]["id"] == prod["id"])
        if have < ja + qty: raise HTTPException(400, f"Estoque insuficiente de {prod['name']} nesta unidade ({have})")
        linhas.append({"prod": prod, "qty": qty, "unit_price": preco, "total": round(preco * qty * (1 - desc), 2)})
    if not linhas: raise HTTPException(400, "Escolha pelo menos um produto")
    total = round(sum(x["total"] for x in linhas), 2)
    nome_cli = (cliente or {}).get("name") or (data.client_name or "").strip() or None
    resumo = {"total": total, "subtotal": round(sum(x["unit_price"] * x["qty"] for x in linhas), 2),
              "desconto_plano_pct": desc * 100, "cliente": nome_cli, "plano": plano, "vendedor": vend["name"]}
    if data.simular: return resumo
    validos = ("pix", "credito", "debito", "dinheiro")
    partes = [p for p in (data.payments or []) if p.amount and p.amount > 0]
    if len(partes) > 1:
        pays = [{"method": p.method, "amount": round(float(p.amount), 2)} for p in partes]
        if any(p["method"] not in validos for p in pays) or len({p["method"] for p in pays}) != len(pays):
            raise HTTPException(400, "Formas de pagamento inválidas")
        if abs(round(sum(p["amount"] for p in pays), 2) - total) > 0.009:
            raise HTTPException(400, f"A soma das formas de pagamento precisa dar R$ {total:.2f}".replace(".", ","))
    else:
        m = data.method or (partes[0].method if partes else None)
        if m not in validos: raise HTTPException(400, "Escolha a forma de pagamento")
        pays = [{"method": m, "amount": total}]
    for x in linhas:
        await _inv_move(x["prod"]["id"], u, -x["qty"], "venda avulsa", user)
    eh_barb = vend["key"].startswith("b:")
    vid = vend["key"][2:]
    venda_id = str(uuid.uuid4())
    hoje = today_local().isoformat()
    for x in linhas:
        pct = float(x["prod"].get("commission_pct", T.PRODUCT_COMMISSION_PCT))
        await db.product_sales.insert_one({
            "id": str(uuid.uuid4()), "venda_id": venda_id, "item_id": x["prod"]["id"], "item_name": x["prod"]["name"],
            "quantity": x["qty"], "unit_price": x["unit_price"], "discount_pct": desc * 100, "total": x["total"],
            "unit_id": u, "barber_id": vid if eh_barb else None, "barber_name": vend["name"] if eh_barb else None,
            "seller_id": None if eh_barb else vid, "seller_name": None if eh_barb else vend["name"],
            "commission_pct": pct, "commission": round(x["total"] * pct / 100, 2),
            "method": pays[0]["method"] if len(pays) == 1 else "misto",
            "client_id": (cliente or {}).get("id"), "client_name": nome_cli, "client_phone": data.phone,
            "date": hoje, "created_at": now_iso(), "created_by": user["id"]})
    itens_txt = ", ".join(f"{x['qty']}x {x['prod']['name']}" for x in linhas)
    quem = f" · {nome_cli}" if nome_cli else ""
    for p in pays:
        parte = f" · parte em {METHOD_LABEL.get(p['method'], p['method'])}" if len(pays) > 1 else ""
        await db.finance.insert_one({**FinanceEntry(
            kind="income", category="Venda de Produto",
            description=f"Venda avulsa · {itens_txt}{quem} · vendido por {vend['name']}{parte}",
            amount=p["amount"], unit_id=u, unit_name=T.UNIT_INDEX[u].name, method=p["method"], date=hoje,
            source="venda_avulsa").model_dump(), "venda_id": venda_id})
    await audit(user, "venda_avulsa", {"target": nome_cli, "itens": itens_txt, "total": total, "vendedor": vend["name"]})
    return {**resumo, "ok": True, "venda_id": venda_id}


# ---------------- Vendas avulsas: histórico e correção da forma de pagamento ----------------
def _desc_venda(vs: list) -> str:
    v = vs[0]
    itens = ", ".join(f"{int(x.get('quantity') or 1)}x {x.get('item_name')}" for x in vs)
    quem = f" · {v['client_name']}" if v.get("client_name") else ""
    return f"Venda avulsa · {itens}{quem} · vendido por {v.get('barber_name') or v.get('seller_name') or ''}"


async def _fin_da_venda(vs: list) -> list:
    """Lançamentos do caixa desta venda (as antigas não guardavam o venda_id: acha pela descrição)."""
    v = vs[0]
    fins = await db.finance.find({"venda_id": v["venda_id"]}, {"_id": 0}).to_list(20)
    if fins: return fins
    base = _desc_venda(vs)
    return [f for f in await db.finance.find({"date": v.get("date"), "unit_id": v.get("unit_id"), "kind": "income",
                                              "category": "Venda de Produto"}, {"_id": 0}).to_list(1000)
            if (f.get("description") or "").startswith(base)]


@api.get("/sales/avulsas")
async def vendas_avulsas_list(date: Optional[str] = None, unit_id: Optional[str] = None, user: dict = Depends(require_front)):
    u = unit_scope(user, unit_id)
    q = {"venda_id": {"$exists": True}, "comanda_id": {"$exists": False}, "date": date or today_local().isoformat()}
    if u: q["unit_id"] = u
    grupos = {}
    for v in await db.product_sales.find(q, {"_id": 0}).sort("created_at", -1).to_list(2000):
        grupos.setdefault(v["venda_id"], []).append(v)
    out = []
    for vid, vs in grupos.items():
        v = vs[0]
        fins = await _fin_da_venda(vs)
        out.append({"venda_id": vid, "date": v.get("date"), "created_at": v.get("created_at"), "unit_id": v.get("unit_id"),
                    "unit_name": T.UNIT_INDEX[v["unit_id"]].name if v.get("unit_id") in T.UNIT_INDEX else None,
                    "cliente": v.get("client_name"), "vendedor": v.get("barber_name") or v.get("seller_name"),
                    "itens": [{"name": x.get("item_name"), "qty": x.get("quantity"), "total": x.get("total")} for x in vs],
                    "total": round(sum(float(x.get("total") or 0) for x in vs), 2),
                    "desconto_pct": v.get("discount_pct") or 0,
                    "pagamentos": [{"method": f.get("method"), "amount": f.get("amount")} for f in fins],
                    "alterado_em": v.get("pagamento_alterado_em"), "alterado_por": v.get("pagamento_alterado_por")})
    return out


class VendaPagParte(BaseModel):
    method: str
    amount: float


class VendaPagamentoIn(BaseModel):
    method: Optional[str] = None
    payments: Optional[List[VendaPagParte]] = None


@api.put("/sales/avulsa/{venda_id}/pagamento")
async def venda_avulsa_pagamento(venda_id: str, data: VendaPagamentoIn, user: dict = Depends(require_front)):
    """Corrige a forma de pagamento de uma venda avulsa (ex.: lançada como PIX, mas foi crédito na maquininha)."""
    vs = await db.product_sales.find({"venda_id": venda_id, "comanda_id": {"$exists": False}}, {"_id": 0}).to_list(100)
    if not vs: raise HTTPException(404, "Venda não encontrada")
    v = vs[0]
    check_unit(user, v.get("unit_id"))
    total = round(sum(float(x.get("total") or 0) for x in vs), 2)
    validos = ("pix", "credito", "debito", "dinheiro")
    partes = [p for p in (data.payments or []) if p.amount and p.amount > 0]
    if len(partes) > 1:
        pays = [{"method": p.method, "amount": round(float(p.amount), 2)} for p in partes]
        if any(p["method"] not in validos for p in pays) or len({p["method"] for p in pays}) != len(pays):
            raise HTTPException(400, "Formas de pagamento inválidas")
        if abs(round(sum(p["amount"] for p in pays), 2) - total) > 0.009:
            raise HTTPException(400, f"A soma das formas de pagamento precisa dar R$ {total:.2f}".replace(".", ","))
    else:
        m = data.method or (partes[0].method if partes else None)
        if m not in validos: raise HTTPException(400, "Escolha a forma de pagamento")
        pays = [{"method": m, "amount": total}]
    antigos = await _fin_da_venda(vs)
    base = _desc_venda(vs)
    u = v.get("unit_id")
    for f in antigos:
        await db.finance.delete_one({"id": f["id"]})
    for p in pays:
        parte = f" · parte em {METHOD_LABEL.get(p['method'], p['method'])}" if len(pays) > 1 else ""
        await db.finance.insert_one({**FinanceEntry(
            kind="income", category="Venda de Produto", description=f"{base}{parte}",
            amount=p["amount"], unit_id=u, unit_name=T.UNIT_INDEX[u].name if u in T.UNIT_INDEX else None,
            method=p["method"], date=v.get("date") or today_local().isoformat(),
            source="venda_avulsa").model_dump(), "venda_id": venda_id})
    await db.product_sales.update_many({"venda_id": venda_id}, {"$set": {
        "method": pays[0]["method"] if len(pays) == 1 else "misto",
        "pagamento_alterado_em": now_iso(), "pagamento_alterado_por": user.get("name")}})
    await audit(user, "venda_avulsa_pagamento", {"target": base, "antes": [{"method": f.get("method"), "amount": f.get("amount")}
                                                                          for f in antigos], "depois": pays})
    return {"ok": True, "pagamentos": pays}


@api.post("/comandas/{cid}/pay")
async def comanda_pay(cid: str, data: ComandaPayIn, user: dict = Depends(require_front)):
    """Recepção marca como recebido (PIX conferido, maquineta aprovada ou dinheiro)."""
    c = await _get_comanda(cid, user)
    await _reprecificar_comandas(c.get("user_id"))   # plano/situação editados agora valem na hora
    c = await _get_comanda(cid, user)
    if c["status"] == "paid" and c.get("payment_method") == "plano":
        return {**c, **_totals(c)}
    if c["status"] != "awaiting_payment": raise HTTPException(400, "Esta comanda não está aguardando pagamento")
    validos = ("pix", "credito", "debito", "dinheiro")
    nome = lambda m: CARD_LABELS.get(m) or METHOD_LABEL.get(m) or m
    partes = [p for p in (data.payments or []) if p.amount and p.amount > 0]
    pays = None
    if len(partes) > 1:
        pays = [{"method": p.method, "amount": round(float(p.amount), 2)} for p in partes]
        if any(p["method"] not in validos for p in pays): raise HTTPException(400, "Forma de pagamento inválida")
        if len({p["method"] for p in pays}) != len(pays): raise HTTPException(400, "Use cada forma de pagamento uma vez só")
        due = _totals(c)["due"]
        if abs(round(sum(p["amount"] for p in pays), 2) - due) > 0.009:
            raise HTTPException(400, f"A soma das formas de pagamento precisa dar R$ {due:.2f}".replace(".", ","))
        method = "misto"
        detail = " + ".join(f"{nome(p['method'])} R$ {p['amount']:.2f}".replace(".", ",") for p in pays)
    else:
        method = data.method or (partes[0].method if partes else None)
        if method not in validos: raise HTTPException(400, "Forma de pagamento inválida")
        detail = nome(method)
    ok = await _settle_comanda(c, method, detail, user["id"], pays)
    if not ok: raise HTTPException(409, "Comanda já recebida")
    return await db.comandas.find_one({"id": cid}, {"_id": 0})


async def _liberar_numero(n) -> None:
    """Número de comanda excluída volta para a fila de números livres (o próximo lançamento usa ele)."""
    if not n: return
    if await db.comandas.find_one({"number": int(n)}, {"_id": 0, "id": 1}): return
    await db.counters.update_one({"id": "comanda"}, {"$addToSet": {"livres": int(n)}}, upsert=True)


async def _renomear_lancamentos(velho: int, novo: int) -> None:
    pre = f"Comanda #{velho} "
    for f in await db.finance.find({"description": {"$regex": f"^Comanda #{velho} "}}, {"_id": 0, "id": 1, "description": 1}).to_list(50):
        await db.finance.update_one({"id": f["id"]}, {"$set": {"description": f"Comanda #{novo} " + f["description"][len(pre):]}})


async def _renumerar_apos(n) -> None:
    """Comanda excluída: as seguintes descem um número (a #91 vira #90), os lançamentos do caixa acompanham
    e o próximo lançamento continua a sequência sem buraco."""
    if not n: return
    n = int(n)
    if await db.comandas.find_one({"number": n}, {"_id": 0, "id": 1}): return
    seguintes = await db.comandas.find({"number": {"$gt": n}}, {"_id": 0, "id": 1, "number": 1}).sort("number", 1).to_list(10000)
    for c in seguintes:
        velho = int(c["number"])
        await db.comandas.update_one({"id": c["id"]}, {"$set": {"number": velho - 1}})
        await _renomear_lancamentos(velho, velho - 1)
    ultimo = await db.comandas.find_one({}, {"_id": 0, "number": 1}, sort=[("number", -1)])
    await db.counters.update_one({"id": "comanda"}, {"$set": {"n": int((ultimo or {}).get("number") or 0), "livres": []}},
                                 upsert=True)


async def _compactar_numeracao_v50():
    """Fecha os buracos na numeração das comandas de novembro/2026 em diante (ex.: #89 excluída)."""
    if not await _claim("compactar_numeracao_v50"): return
    await db.counters.update_one({"id": "comanda"}, {"$set": {"livres": []}}, upsert=True)
    recentes = await db.comandas.find({"created_at": {"$gte": "2026-11-01"}}, {"_id": 0, "number": 1}).to_list(10000)
    if not recentes: return
    base = min(int(c["number"]) for c in recentes)
    nums = {int(c["number"]) for c in await db.comandas.find({"number": {"$gte": base}}, {"_id": 0, "number": 1}).to_list(10000)}
    faltando = [k for k in range(base, max(nums) + 1) if k not in nums]
    for g in sorted(faltando, reverse=True):
        await _renumerar_apos(g)
    logger.info(f"v50: numeração das comandas ajustada, buracos fechados: {faltando}")


async def _proximo_numero_comanda() -> int:
    """Reaproveita o menor número de comanda excluída; se não houver, segue a sequência."""
    for _ in range(20):
        doc = await db.counters.find_one({"id": "comanda"}, {"_id": 0, "livres": 1})
        livres = sorted(int(x) for x in (doc or {}).get("livres") or [])
        if not livres: break
        n = livres[0]
        r = await db.counters.update_one({"id": "comanda", "livres": n}, {"$pull": {"livres": n}})
        if r.modified_count and not await db.comandas.find_one({"number": n}, {"_id": 0, "id": 1}):
            return n
    doc = await db.counters.find_one_and_update({"id": "comanda"}, {"$inc": {"n": 1}}, upsert=True, return_document=True)
    return int((doc or {}).get("n") or 1)


def _comanda_so_plano(c: dict) -> bool:
    """Comanda fechada só pelo plano (R$ 0, sem produto, nada pago): não lançou nada no caixa, dá para desfazer."""
    return (c.get("status") == "paid" and c.get("source") == "appointment" and c.get("payment_method") == "plano"
            and float(c.get("total") or 0) <= 0
            and not float(c.get("prepaid") or 0) and not any(i.get("kind") == "product" for i in c.get("items") or []))


@api.post("/comandas/{cid}/delete")
async def comanda_delete(cid: str, user: dict = Depends(require_front)):
    """Exclui a comanda ainda não recebida: o cliente sai da fila (agendamento volta a 'confirmado'), o produto
    que já tinha saído volta ao estoque e o número fica livre para o próximo lançamento."""
    c = await _get_comanda(cid, user)
    if c["status"] == "paid" and not _comanda_so_plano(c):
        raise HTTPException(400, "Comanda já recebida não pode ser excluída: o valor já entrou no caixa")
    if c["status"] not in ("open", "awaiting_payment", "cancelled", "paid"):
        raise HTTPException(400, "Esta comanda não pode ser excluída")
    if c["status"] == "awaiting_payment":   # na finalização os produtos saíram do estoque
        for i in c.get("items") or []:
            if i.get("kind") != "product": continue
            try:
                await _inv_move(i["ref_id"], c["unit_id"], int(i.get("qty") or 1), f"comanda #{c.get('number')} excluída", user)
            except HTTPException as e:
                logger.warning(f"Estoque ao excluir comanda {c.get('number')}: {e.detail}")
    saindo = await db.queue.find({"$or": [{"id": c.get("ref_id")}, {"appointment_id": c.get("ref_id")}],
                                  "status": {"$in": ["waiting", "in_service", "closed"]}}, {"_id": 0}).to_list(10)
    if c.get("source") == "appointment":
        volta = {"status": "confirmed"}
        if _comanda_so_plano(c): volta.update({"paid": True, "payment_status": "free", "payment_method": None})
        await db.appointments.update_one({"id": c["ref_id"]}, {"$set": volta, "$unset": {
            "comanda_id": "", "queue_id": "", "checked_in_at": "", "checked_in_by": "", "completed_at": "", "finance_booked": ""}})
        await db.queue.update_many({"appointment_id": c["ref_id"], "status": {"$in": ["waiting", "in_service", "closed"]}},
                                   {"$set": {"status": "left", "removed_at": now_iso()}, "$unset": {"comanda_id": ""}})
    else:
        await db.queue.update_one({"id": c["ref_id"]}, {"$set": {"status": "left", "removed_at": now_iso()},
                                                         "$unset": {"comanda_id": ""}})
    for x in sorted(saindo, key=lambda y: -(y.get("senha") or 0)):
        await _liberar_senha(x)
    await db.comandas_excluidas.insert_one({**c, "deleted_at": now_iso(), "deleted_by": user.get("id"),
                                            "motivo": "concluída por engano (plano)" if c.get("status") == "paid" else None})
    await db.comandas.delete_one({"id": cid})
    await _renumerar_apos(c.get("number"))
    await audit(user, "excluir_comanda", {"target": c.get("user_name"), "comanda": c.get("number"),
                                          "barbeiro": c.get("barber_name"), "status": c.get("status")})
    return {"ok": True, "numero_livre": c.get("number")}


class QueueServicesIn(BaseModel):
    service_ids: List[str]


@api.post("/queue/{qid}/services")
async def queue_set_services(qid: str, data: QueueServicesIn, user: dict = Depends(require_front)):
    """Editar os serviços de quem ainda está aguardando na fila (preço do plano recalculado)."""
    e = await db.queue.find_one({"id": qid}, {"_id": 0})
    if not e: raise HTTPException(404, "Entrada não encontrada")
    check_unit(user, e.get("unit_id"))
    if e.get("status") != "waiting" or e.get("comanda_id"):
        raise HTTPException(400, "Só dá para editar quem ainda está aguardando. Em atendimento, edite pela comanda.")
    ids = list(dict.fromkeys(i for i in data.service_ids if i))
    if not ids: raise HTTPException(400, "Escolha pelo menos um serviço")
    svc = await db.services.find_one({"id": ids[0]}, {"_id": 0})
    if not svc: raise HTTPException(400, "Serviço inválido")
    client = await db.users.find_one({"id": e["user_id"]}, {"_id": 0, "password_hash": 0}) or {"id": e["user_id"]}
    items, sname, sdur = await _queue_items(client, svc, ids[1:])
    await db.queue.update_one({"id": qid}, {"$set": {"items": items, "service_id": svc["id"], "service_name": sname,
                                                     "service_duration": sdur}})
    await audit(user, "editar_fila", {"target": e.get("user_name"), "de": e.get("service_name"), "para": sname})
    return await db.queue.find_one({"id": qid}, {"_id": 0})


@api.post("/comandas/{cid}/cancel")
async def comanda_cancel(cid: str, user: dict = Depends(require_comanda)):
    c = await _get_comanda(cid, user)
    if c["status"] != "open": raise HTTPException(400, "Só dá para cancelar um atendimento ainda não finalizado")
    await db.comandas.update_one({"id": cid}, {"$set": {"status": "cancelled", "cancelled_at": now_iso()}})
    coll = "appointments" if c["source"] == "appointment" else "queue"
    await db[coll].update_one({"id": c["ref_id"]}, {"$unset": {"comanda_id": ""}})
    if coll == "appointments":
        await db.queue.update_many({"appointment_id": c["ref_id"], "comanda_id": cid}, {"$unset": {"comanda_id": ""}})
    return {"ok": True}


@api.get("/comandas")
async def comandas_list(status: Optional[str] = None, unit_id: Optional[str] = None, date: Optional[str] = None,
                        barber_id: Optional[str] = None, source: Optional[str] = None,
                        date_from: Optional[str] = None, date_to: Optional[str] = None,
                        user: dict = Depends(require_comanda)):
    try:  # o que foi editado no plano do cliente reflete na hora nas comandas em aberto
        await _reprecificar_comandas()
    except Exception as e:
        logger.warning(f"reprecificar comandas: {e}")
    q = {}
    if user.get("role") == "barbeiro":
        q["barber_user_id"] = user["id"]
        allowed = {"open", "awaiting_payment"}
        want = set((status or "open,awaiting_payment").split(",")) & allowed
        status = ",".join(sorted(want)) or "open,awaiting_payment"
    else:
        u = unit_scope(user, unit_id)
        if u: q["unit_id"] = u
    if status: q["status"] = {"$in": status.split(",")}
    if date: q["date"] = date
    elif date_from or date_to:
        q["date"] = {**({"$gte": date_from} if date_from else {}), **({"$lte": date_to} if date_to else {})}
    if barber_id and user.get("role") != "barbeiro": q["barber_id"] = barber_id
    if source in ("queue", "appointment"): q["source"] = source
    items = await db.comandas.find(q, {"_id": 0}).sort("created_at", -1).to_list(2000)
    senhas = {}
    ids = [c["id"] for c in items]
    refs = [c.get("ref_id") for c in items if c.get("ref_id")]
    if ids:
        for x in await db.queue.find({"$or": [{"comanda_id": {"$in": ids}}, {"id": {"$in": refs}}, {"appointment_id": {"$in": refs}}],
                                      "senha": {"$gt": 0}}, {"_id": 0, "id": 1, "comanda_id": 1, "appointment_id": 1, "senha": 1}).to_list(5000):
            for k in (x.get("comanda_id"), x.get("id"), x.get("appointment_id")):
                if k: senhas.setdefault(k, x["senha"])
    for c in items:
        c["senha"] = senhas.get(c["id"]) or senhas.get(c.get("ref_id"))
    return _no_money([{**c, **_totals(c)} for c in items], user)


@api.get("/comandas/{cid}")
async def comanda_get(cid: str, user: dict = Depends(require_comanda)):
    c = await _get_comanda(cid, user)
    if user.get("role") == "barbeiro" and c["status"] not in ("open", "awaiting_payment"):
        raise HTTPException(403, "Comanda encerrada")
    return _no_money({**c, **_totals(c)}, user)


@api.get("/comandas-catalog")
async def comanda_catalog(barber_id: Optional[str] = None, user: dict = Depends(require_comanda)):
    """Serviços e produtos que o barbeiro pode lançar na comanda (só o estoque da unidade dele)."""
    services = await db.services.find({}, {"_id": 0}).to_list(200)
    order = {"principal": 0, "extra": 1}
    services.sort(key=lambda x: (order.get(x.get("category") or "principal", 0), x.get("order", 99), x["name"]))
    unit, no_stock = None, False
    if user.get("role") in ("barbeiro", "recepcionista"):
        try: unit = await _inv_unit(user, None)
        except HTTPException: no_stock = True  # sem unidade definida: não mostra estoque de outras unidades
    elif barber_id:
        b = await db.barbers.find_one({"id": barber_id}, {"_id": 0, "unit_id": 1})
        unit = (b or {}).get("unit_id")
    products = []
    for x in ([] if no_stock else await db.inventory.find({"sale_price": {"$gt": 0}}, {"_id": 0}).sort("name", 1).to_list(500)):
        st = x.get("stock") or {}
        q = int(st.get(unit, 0)) if unit else sum(int(v) for v in st.values())
        if q > 0: products.append({**x, "quantity": q})
    return {"services": _no_money([{k: x.get(k) for k in ("id", "name", "price", "category", "duration_min")} for x in services], user),
            "products": _no_money([{k: x.get(k) for k in ("id", "name", "sale_price", "quantity", "commission_pct")} for x in products], user)}



# =====================================================================
# ---------------- Esqueci minha senha + e-mails (painel) -------------
# =====================================================================
import hashlib as _hashlib

RESET_TTL_MIN = 60
_RESET_HOST_OK = tuple(h for h in ((urlparse(os.environ.get("SITE_URL") or "").hostname or ""), "gestorbarber.com.br",
                                    (os.environ.get("GB_SHOP_DOMAIN") or "gestorbarber.app.br").strip().lower().strip(".")) if h)


def _reset_origin(origin: Optional[str]) -> str:
    """Só manda link para o próprio site (evita link de redefinição apontando para site falso)."""
    u = urlparse((origin or "").strip())
    host = (u.hostname or "").lower()
    if u.scheme == "https" and any(host == h or host.endswith("." + h) for h in _RESET_HOST_OK):
        return f"https://{u.netloc}"
    return T.SITE_URL


def _reset_email_html(name: str, link: str) -> tuple:
    subject = f"Redefinição de senha - {T.EMAIL_FROM_NAME}"
    html = (
        '<table role="presentation" width="100%" style="background:#141518;color:#F3F4F6;font-family:Arial,sans-serif">'
        '<tr><td style="padding:32px;font-size:15px;line-height:1.6">'
        f'<p>Olá, <strong>{escape(first_name(name))}</strong>!</p>'
        f'<p>Recebemos um pedido para criar uma nova senha de acesso ao site da {escape(T.EMAIL_FROM_NAME)}.</p>'
        f'<p style="margin:24px 0"><a href="{link}" style="background:#C7CAD0;color:#000;padding:14px 26px;border-radius:999px;'
        'text-decoration:none;font-weight:bold;display:inline-block">Criar nova senha</a></p>'
        f'<p style="color:#9CA3AF;font-size:13px">O link vale por {RESET_TTL_MIN} minutos e só pode ser usado uma vez. '
        'Se não foi você que pediu, ignore este e-mail: sua senha atual continua valendo.</p>'
        f'<p style="font-size:12px;color:#8E939B;margin-top:24px">Enviado por {escape(T.EMAIL_FROM_NAME)}.</p>'
        '</td></tr></table>')
    return subject, html


class ForgotIn(BaseModel):
    email: EmailStr
    origin: Optional[str] = None


class ResetIn(BaseModel):
    token: str
    new_password: str


@api.post("/auth/forgot-password")
async def forgot_password(data: ForgotIn, request: Request):
    ip = _client_ip(request)
    _rl_check(f"forgot:ip:{ip}", 10, 900, "Muitos pedidos seguidos. Aguarde alguns minutos.")
    _rl_add(f"forgot:ip:{ip}")
    email = data.email.lower().strip()
    resp = {"ok": True, "message": "Se este e-mail estiver cadastrado, enviamos um link para criar uma nova senha."}
    u = await db.users.find_one({"email": email}, {"_id": 0, "id": 1, "name": 1})
    if not u: return resp
    since = (datetime.now(timezone.utc) - timedelta(hours=1)).isoformat()
    if await db.password_resets.count_documents({"user_id": u["id"], "created_at": {"$gt": since}}) >= 3:
        return resp  # limite: 3 pedidos por hora
    token = secrets.token_urlsafe(32)
    await db.password_resets.insert_one({
        "token_hash": _hashlib.sha256(token.encode()).hexdigest(), "user_id": u["id"], "used": False,
        "created_at": now_iso(),
        "expires_at": (datetime.now(timezone.utc) + timedelta(minutes=RESET_TTL_MIN)).isoformat()})
    subject, html = _reset_email_html(u.get("name"), f"{_reset_origin(data.origin)}/redefinir-senha?token={token}")
    await send_email(to=email, subject=subject, html=html, kind="senha")
    return resp


@api.post("/auth/reset-password")
async def reset_password(data: ResetIn, request: Request):
    ip = _client_ip(request)
    _rl_check(f"reset:ip:{ip}", 10, 900, "Muitas tentativas. Aguarde alguns minutos.")
    _rl_add(f"reset:ip:{ip}")
    if len(data.new_password) < 8: raise HTTPException(400, "A nova senha precisa ter pelo menos 8 caracteres")
    h = _hashlib.sha256((data.token or "").encode()).hexdigest()
    r = await db.password_resets.find_one({"token_hash": h}, {"_id": 0})
    if not r or r.get("used") or r["expires_at"] < datetime.now(timezone.utc).isoformat():
        raise HTTPException(400, "Link inválido ou vencido. Peça um novo em 'Esqueci minha senha'.")
    upd = await db.password_resets.update_one({"token_hash": h, "used": False}, {"$set": {"used": True, "used_at": now_iso()}})
    if not upd.modified_count: raise HTTPException(400, "Este link já foi usado.")
    await db.users.update_one({"id": r["user_id"]}, {"$set": {
        "password_hash": hash_password(data.new_password), "must_change_password": False}})
    return {"ok": True}


class TempPwdIn(BaseModel):
    password: Optional[str] = None   # senha escolhida por quem atende; vazio = gera uma


@api.post("/clients/{uid}/reset-password")
async def client_reset_password(uid: str, data: Optional[TempPwdIn] = None, master: dict = Depends(require_front)):
    """Master gera uma senha provisória (o cliente troca no 1º acesso). Use quando o e-mail não chegar."""
    await _so_cliente(master, uid)
    u = await db.users.find_one({"id": uid}, {"_id": 0})
    if not u: raise HTTPException(404, "Cliente não encontrado")
    if u.get("role") in ("master", "admin"): raise HTTPException(400, "Não é possível redefinir a senha de um master aqui")
    escolhida = ((data.password if data else None) or "").strip()
    if escolhida and len(escolhida) < 6: raise HTTPException(400, "A senha provisória precisa ter pelo menos 6 caracteres")
    temp = escolhida or ("GB-" + secrets.token_hex(3).upper() + "-" + str(secrets.randbelow(90) + 10))
    await audit(master, "senha_provisoria", {"target": u["email"]})
    await db.users.update_one({"id": uid}, {"$set": {"password_hash": hash_password(temp), "must_change_password": True}})
    return {"ok": True, "temp_password": temp, "email": u["email"], "name": u.get("name"), "phone": u.get("phone")}


@api.get("/admin/email/status")
async def email_status(master: dict = Depends(require_master)):
    log = await db.email_log.find({}, {"_id": 0}).sort("created_at", -1).to_list(40)
    since = (datetime.now(timezone.utc) - timedelta(days=30)).isoformat()
    sent = await db.email_log.count_documents({"status": "enviado", "created_at": {"$gt": since}})
    err = await db.email_log.count_documents({"status": "erro", "created_at": {"$gt": since}})
    return {"provider": email_provider(), "enabled": T.EMAIL_ENABLED,
            "from": T.SMTP_FROM if T.SMTP_HOST else (RESEND_FROM or None),
            "sent_30d": sent, "errors_30d": err, "log": log}


class EmailTestIn(BaseModel):
    to: Optional[EmailStr] = None


@api.post("/admin/email/test")
async def email_test(data: EmailTestIn, master: dict = Depends(require_master)):
    to = (data.to or master["email"]).lower()
    html = ('<table role="presentation" width="100%" style="background:#141518;color:#F3F4F6;font-family:Arial,sans-serif">'
            '<tr><td style="padding:32px;font-size:15px">'
            f'<p>Teste de envio do site da <strong>{escape(T.EMAIL_FROM_NAME)}</strong>.</p>'
            '<p>Se você recebeu esta mensagem, os e-mails de cobrança e de senha estão funcionando.</p>'
            '</td></tr></table>')
    _assert_safe_email("Teste de e-mail", html)
    try:
        mid = await _send_email_raw(to, f"Teste de e-mail - {T.EMAIL_FROM_NAME}", html)
        await db.email_log.insert_one({"id": str(uuid.uuid4()), "to": to, "subject": "Teste de e-mail", "kind": "teste",
                                       "provider": email_provider(), "status": "enviado", "provider_id": mid, "created_at": now_iso()})
        return {"ok": True, "to": to, "provider": email_provider()}
    except Exception as e:
        await db.email_log.insert_one({"id": str(uuid.uuid4()), "to": to, "subject": "Teste de e-mail", "kind": "teste",
                                       "provider": email_provider(), "status": "erro", "error": str(e)[:400], "created_at": now_iso()})
        return {"ok": False, "to": to, "provider": email_provider(), "error": str(e)[:400]}



async def _reconcile_online_payments():
    """Pagamentos online já aprovados que não entraram no caixa (versões anteriores só lançavam
    ao concluir o atendimento): lança agora, na data do pagamento e com a forma certa. Idempotente."""
    try:
        orders = await db.infinitepay_orders.find({"status": "paid", "kind": {"$in": ["appointment", "queue"]}},
                                                  {"_id": 0}).to_list(5000)
        for o in orders:
            coll = "appointments" if o["kind"] == "appointment" else "queue"
            doc = await db[coll].find_one({"id": o["ref_id"]}, {"_id": 0})
            if not doc or doc.get("finance_booked") or not doc.get("paid"): continue
            method = {"pix": "pix", "credit_card": "credito", "debit_card": "debito"}.get(o.get("capture_method") or "", "credito")
            await db[coll].update_one({"id": doc["id"]}, {"$set": {"payment_method": method}})
            doc["payment_method"] = method
            when = (o.get("paid_at") or now_iso())
            try:
                when = datetime.fromisoformat(when).astimezone(_TZ).date().isoformat()
            except Exception:
                when = today_local().isoformat()
            await _book_charge_income(coll, doc, date=when, source="infinitepay")
            logger.info(f"Caixa: pagamento online {o['order_nsu']} lançado ({method})")
    except Exception as e:
        logger.error(f"Conciliação de pagamentos online: {e}")



# =====================================================================
# ---------------- Repasse das assinaturas por fichas -----------------
# Repasse do plano: cada serviço do plano feito num assinante vale fichas
# para o barbeiro. A cada quinzena existe um fundo de repasse (R$) que é
# dividido pelas fichas: valor da ficha = fundo ÷ total de fichas;
# repasse do barbeiro = fichas dele × valor da ficha.
# =====================================================================
REPASSE_DEFAULT = {"fund_mode": "fixo", "fund_value": 2500.0,
                   "fichas_por_servico": {"Corte de Cabelo": 1, "Barba": 1, "Corte de Cabelo + Barba": 2},
                   "default_fichas": 1}


async def _repasse_cfg() -> dict:
    d = await db.settings.find_one({"id": "repasse_fichas"}, {"_id": 0}) or {}
    return {**REPASSE_DEFAULT, **{k: v for k, v in d.items() if k in REPASSE_DEFAULT}}


def _quinzena(month: str, q: int) -> tuple:
    import calendar
    y, m = map(int, month.split("-"))
    last = calendar.monthrange(y, m)[1]
    return (f"{month}-01", f"{month}-15") if q == 1 else (f"{month}-16", f"{month}-{last:02d}")


class RepasseCfgIn(BaseModel):
    fund_mode: str = "fixo"          # fixo (R$ por quinzena) | por_assinante (R$ por assinante/mês, metade por quinzena)
    fund_value: float = 2500.0
    fichas_por_servico: dict = {}
    default_fichas: int = 1


@api.get("/repasse/config")
async def repasse_config(master: dict = Depends(require_master)):
    return await _repasse_cfg()


@api.put("/repasse/config")
async def repasse_config_set(data: RepasseCfgIn, master: dict = Depends(require_master)):
    if data.fund_mode not in ("fixo", "por_assinante"): raise HTTPException(400, "Modo inválido")
    if data.fund_value < 0: raise HTTPException(400, "Valor inválido")
    fps = {str(k): max(0, int(v)) for k, v in (data.fichas_por_servico or {}).items()}
    await db.settings.update_one({"id": "repasse_fichas"}, {"$set": {
        "fund_mode": data.fund_mode, "fund_value": float(data.fund_value), "fichas_por_servico": fps,
        "default_fichas": max(0, int(data.default_fichas)), "updated_at": now_iso()}}, upsert=True)
    return await _repasse_cfg()


@api.get("/repasse/fichas")
async def repasse_fichas(month: Optional[str] = None, q: int = 1, master: dict = Depends(require_master)):
    """Fichas de cada barbeiro na quinzena (serviços do plano feitos em assinantes) e o repasse em R$."""
    month = month or today_local().strftime("%Y-%m")
    if q not in (1, 2): raise HTTPException(400, "Quinzena inválida")
    cfg = await _repasse_cfg()
    barbers = {b["id"]: b for b in await db.barbers.find({}, {"_id": 0}).to_list(500)}
    try:
        esc = _fichas_escopo(month, q)
    except HTTPException:   # antes de as fichas começarem a valer
        ini, fim = _quinzena(month, q)
        out = _repasse_montar(month, q, ini, fim, cfg, barbers, {}, 0)
        return {**out, "nota": f"O sistema de fichas começou em {_dbr(FICHAS_INICIO)}/{FICHAS_INICIO[:4]}.", "geral": True}
    acc = await _fichas_periodo(esc["inicio"], esc["fim"], cfg, barbers, unit_ids=esc["unit_ids"])
    assinantes = await db.subscriptions.count_documents({"status": "regular"})
    out = _repasse_montar(month, q, esc["inicio"], esc["fim"], cfg, barbers, acc, assinantes)
    for r in out["barbeiros"]: r.pop("por_dia", None)
    return {**out, "nota": esc["nota"], "geral": not esc["unit_ids"]}


async def _fichas_periodo(ini: str, fim: str, cfg: Optional[dict] = None, barbers: Optional[dict] = None,
                         unit_ids: Optional[list] = None) -> dict:
    """Fichas por barbeiro no período: serviços do plano feitos em assinantes. O dono da barbearia não entra.
    unit_ids: só as fichas feitas nessas unidades (None = todas)."""
    cfg = cfg or await _repasse_cfg()
    barbers = barbers if barbers is not None else {b["id"]: b for b in await db.barbers.find({}, {"_id": 0}).to_list(500)}
    fps = {_norm(k): int(v) for k, v in (cfg["fichas_por_servico"] or {}).items()}
    def fichas_of(name): return fps.get(_norm(name), int(cfg["default_fichas"]))
    acc = {}
    def add(bid, bname, service, client, date, unit_id=None):
        if not bid or (barbers.get(bid) or {}).get("dono"): return
        if not _in_units(unit_ids, unit_id, barbers.get(bid)): return
        f = fichas_of(service)
        if f <= 0: return
        r = acc.setdefault(bid, {"barber_id": bid, "barber_name": (barbers.get(bid) or {}).get("name") or bname,
                                 "unit_name": (T.UNIT_INDEX.get((barbers.get(bid) or {}).get("unit_id")).name
                                               if (barbers.get(bid) or {}).get("unit_id") in T.UNIT_INDEX else None),
                                 "fichas": 0, "atendimentos": 0, "por_servico": {}, "por_dia": {}})
        r["fichas"] += f; r["atendimentos"] += 1
        r["por_servico"][service] = r["por_servico"].get(service, 0) + f
        if date: r["por_dia"][date] = r["por_dia"].get(date, 0) + f
    # 1) comandas finalizadas (fonte principal): itens "incluso no plano"
    async for c in db.comandas.find({"status": {"$in": ["awaiting_payment", "paid"]}, "date": {"$gte": ini, "$lte": fim}}, {"_id": 0}):
        for i in c.get("items") or []:
            if i.get("kind") == "service" and i.get("included"):
                add(c.get("barber_id"), c.get("barber_name"), i.get("name"), c.get("user_name"), c.get("date"), c.get("unit_id"))
    # 2) agendamentos concluídos sem comanda
    async for a in db.appointments.find({"status": "completed", "comanda_id": {"$exists": False},
                                         "date": {"$gte": ini, "$lte": fim}}, {"_id": 0}):
        for i in a.get("items") or []:
            if i.get("included"):
                add(a.get("barber_id"), a.get("barber_name"), i.get("name"), a.get("user_name"), a.get("date"), a.get("unit_id"))
    # 3) fila concluída sem comanda
    async for x in db.queue.find({"status": "done", "included": True, "comanda_id": {"$exists": False},
                                  "date": {"$gte": ini, "$lte": fim}}, {"_id": 0}):
        add(x.get("barber_id"), x.get("barber_name"), x.get("service_name"), x.get("user_name"), x.get("date"), x.get("unit_id"))
    return acc


def _repasse_montar(month, q, ini, fim, cfg, barbers, acc, assinantes) -> dict:
    if cfg["fund_mode"] == "por_assinante":
        fundo = round(float(cfg["fund_value"]) * assinantes / 2, 2)
    else:
        fundo = round(float(cfg["fund_value"]), 2)
    total = sum(r["fichas"] for r in acc.values())
    valor_ficha = round(fundo / total, 4) if total else 0.0
    rows = []
    for r in acc.values():
        rows.append({**r, "photo": (barbers.get(r["barber_id"]) or {}).get("photo"),
                     "percentual": round(100 * r["fichas"] / total, 2) if total else 0,
                     "repasse": round(r["fichas"] * fundo / total, 2) if total else 0.0})
    rows.sort(key=lambda r: -r["fichas"])
    # arredondamento: a soma fecha exatamente no fundo
    if rows and total:
        diff = round(fundo - sum(r["repasse"] for r in rows), 2)
        rows[0]["repasse"] = round(rows[0]["repasse"] + diff, 2)
    return {"month": month, "quinzena": q, "inicio": ini, "fim": fim, "config": cfg, "assinantes_regulares": assinantes,
            "fundo": fundo, "total_fichas": total, "valor_ficha": round(valor_ficha, 2), "barbeiros": rows,
            "sem_fichas": [b["name"] for b in barbers.values() if b.get("dono")]}


async def _fix_due_dates_v17():
    """Corrige planos pagos com a regra antiga (vencimento antigo + 1 mês), que podiam voltar a 'Atrasado'.
    Regra certa: atrasado que paga fica com vencimento = data do pagamento + 1 mês. Roda uma vez por banco."""
    if await db.settings.find_one({"id": "fix_vencimento_v17"}): return
    fixed = []
    async for sub in db.subscriptions.find({"last_paid_at": {"$exists": True}, "status": {"$ne": "cancelado"}}, {"_id": 0}):
        try:
            paid = datetime.fromisoformat(sub["last_paid_at"]).astimezone(_TZ).date()
            due = datetime.strptime(sub.get("due_date") or "", "%Y-%m-%d").date()
        except Exception:
            continue
        right = add_month(paid)
        if due < right:  # pagou atrasado e o vencimento ficou antes de "pagamento + 1 mês"
            st = "regular" if right >= today_local() else "atrasado"
            await db.subscriptions.update_one({"id": sub["id"]}, {"$set": {"due_date": right.isoformat(), "status": st,
                                                                         "updated_at": now_iso(), "due_fixed_from": sub.get("due_date")}})
            fixed.append({"sub": sub["id"], "user_id": sub["user_id"], "de": sub.get("due_date"), "para": right.isoformat()})
    await db.settings.insert_one({"id": "fix_vencimento_v17", "done_at": now_iso(), "fixed": fixed})
    if fixed:
        await audit(None, "correcao_vencimentos", {"quantidade": len(fixed), "itens": fixed})
        logger.info(f"Vencimentos corrigidos: {len(fixed)}")


@api.get("/admin/audit")
async def audit_list(action: Optional[str] = None, master: dict = Depends(require_master)):
    q = {"action": action} if action else {}
    return await db.audit_log.find(q, {"_id": 0, "snapshot": 0, "snapshot_antes": 0}).sort("at", -1).to_list(300)


@api.post("/admin/audit/{aid}/restore")
async def audit_restore(aid: str, master: dict = Depends(require_master)):
    """Desfaz uma exclusão de cliente (recria cadastro e plano a partir da cópia guardada)."""
    a = await db.audit_log.find_one({"id": aid}, {"_id": 0})
    if not a or a.get("action") != "excluir_cliente": raise HTTPException(400, "Só dá para restaurar cliente excluído")
    if a.get("restored"): raise HTTPException(400, "Já restaurado")
    snap = a.get("snapshot") or {}
    u = snap.get("user")
    if not u: raise HTTPException(400, "Sem cópia")
    if await db.users.find_one({"email": u["email"]}): raise HTTPException(400, "Já existe um cadastro com este e-mail")
    await db.users.insert_one(u)
    for sub in snap.get("subscriptions") or []:
        if not await db.subscriptions.find_one({"id": sub["id"]}): await db.subscriptions.insert_one(sub)
    await db.audit_log.update_one({"id": aid}, {"$set": {"restored": True, "restored_at": now_iso()}})
    await audit(master, "restaurar_cliente", {"target": u["email"]})
    return {"ok": True}


# =====================================================================
# ---------------- Pesquisa de satisfação (WhatsApp) + Feedbacks -------
# =====================================================================
SURVEY_TEXT = (
    "Olá, {nome}!\n\n"
    "Tudo bem? Aqui é da {loja}!\n\n"
    "Queremos saber como foi sua experiência conosco!\n\n"
    "Preparamos uma pesquisa rápida para avaliar nosso atendimento, praticidade, ambiente e qualidade dos serviços.\n\n"
    "Sua opinião é muito importante para continuarmos melhorando e oferecendo o melhor para você!\n\n"
    "Responda aqui: {link}\n\n"
    "Obrigado pela preferência e pela confiança!\n\n"
    "{loja}")
SURVEY_FIELDS = ("atendimento", "praticidade", "ambiente", "qualidade")


class SurveyRequestIn(BaseModel):
    source: str  # comanda | queue | appointment
    ref_id: str
    origin: Optional[str] = None


class SurveyAnswerIn(BaseModel):
    atendimento: int
    praticidade: int
    ambiente: int
    qualidade: int
    comentario: Optional[str] = None


def _wa_number(phone: Optional[str]) -> Optional[str]:
    d = re.sub(r"\D", "", phone or "")
    if d.startswith("55") and len(d) > 11: d = d[2:]
    return ("55" + d) if len(d) in (10, 11) else None


# ---------------- WhatsApp automático (API oficial da Meta · WhatsApp Cloud API) ----------------
# Um número do GestorBarber envia em nome de cada barbearia, por modelos aprovados na Meta (categoria Utilidade).
# Credenciais só no servidor (Render): WA_TOKEN (token permanente do usuário do sistema), WA_PHONE_ID
# (ID do número) e, opcional, WA_LANG (padrão pt_BR) e WA_API_VERSION. Cada barbearia liga o que quer receber.
WA_TEMPLATES = {
    "confirmacao": "gb_confirmacao_agendamento",
    "lembrete": "gb_lembrete_horario",
    "fila_quase": "gb_fila_quase",
    "fila_vez": "gb_fila_sua_vez",
    "cobranca": "gb_cobranca_plano",
}
WA_CONFIG_DEFAULT = {"confirmacao": False, "lembrete": False, "lembrete_horas": 3, "fila": False,
                     "fila_avisar": 2, "cobranca": False}
WA_CONFIG_RANGE = {"lembrete_horas": (1, 24), "fila_avisar": (1, 5)}


def _wa_env() -> dict:
    return {"token": (os.environ.get("WA_TOKEN") or "").strip(), "phone_id": (os.environ.get("WA_PHONE_ID") or "").strip(),
            "lang": (os.environ.get("WA_LANG") or "pt_BR").strip(), "ver": (os.environ.get("WA_API_VERSION") or "v21.0").strip()}


def _wa_ligado() -> bool:
    e = _wa_env()
    return bool(e["token"] and e["phone_id"])


async def _wa_config() -> dict:
    doc = await db.settings.find_one({"id": "whatsapp"}, {"_id": 0}) or {}
    return {**WA_CONFIG_DEFAULT, **{k: doc[k] for k in WA_CONFIG_DEFAULT if k in doc}}


def _wa_param(v) -> str:
    """Parâmetro de modelo: a Meta recusa vazio, quebra de linha, tabulação e mais de 4 espaços seguidos."""
    s = " ".join(str(v if v is not None else "").split())[:300]
    return s or "-"


def _wa_data(d: Optional[str]) -> str:
    try:
        y, m, dd = (d or "").split("-")
        dia = date_cls(int(y), int(m), int(dd))
        if dia == today_local(): return f"hoje ({dd}/{m})"
        if dia == today_local() + timedelta(days=1): return f"amanhã ({dd}/{m})"
        return f"{dd}/{m}/{y}"
    except Exception:
        return d or "-"


async def _wa_send(phone: Optional[str], tipo: str, params: List[str], ref: str) -> dict:
    """Envia um modelo aprovado. Nunca repete (ref único por barbearia) e nunca derruba a operação de quem chamou."""
    to = _wa_number(phone)
    if not to: return {"status": "skipped", "note": "sem WhatsApp válido"}
    env = _wa_env()
    if not (env["token"] and env["phone_id"]): return {"status": "skipped", "note": "WhatsApp não configurado no servidor"}
    try:
        await db.wa_log.create_index("ref", unique=True)
    except Exception:
        pass
    r = await db.wa_log.update_one({"ref": ref}, {"$setOnInsert": {
        "ref": ref, "tipo": tipo, "to": to, "status": "enviando", "at": now_iso()}}, upsert=True)
    if not r.upserted_id: return {"status": "skipped", "note": "já enviado"}
    body = {"messaging_product": "whatsapp", "to": to, "type": "template",
            "template": {"name": WA_TEMPLATES[tipo], "language": {"code": env["lang"]},
                         "components": [{"type": "body", "parameters": [{"type": "text", "text": _wa_param(p)} for p in params]}]}}
    upd = {}
    try:
        async with httpx.AsyncClient(timeout=15) as cli:
            resp = await cli.post(f"https://graph.facebook.com/{env['ver']}/{env['phone_id']}/messages",
                                  headers={"Authorization": f"Bearer {env['token']}"}, json=body)
        js = {}
        try:
            js = resp.json()
        except Exception:
            pass
        if resp.status_code < 300:
            upd = {"status": "enviado", "wamid": ((js.get("messages") or [{}])[0]).get("id")}
        else:
            err = js.get("error") or {}
            upd = {"status": "erro", "erro": f"{resp.status_code} {err.get('code') or ''} {err.get('message') or resp.text[:200]}".strip()[:300]}
    except Exception as e:
        upd = {"status": "erro", "erro": str(e)[:300]}
    await db.wa_log.update_one({"ref": ref}, {"$set": {**upd, "done_at": now_iso()}})
    if upd["status"] == "erro": logger.warning(f"whatsapp {tipo}: {upd.get('erro')}")
    return {"status": "sent" if upd["status"] == "enviado" else "error", "note": upd.get("erro")}


def _wa_background(coro) -> None:
    """Dispara sem esperar (a barbearia atual vai junto no contexto da tarefa)."""
    import asyncio
    async def _run():
        try:
            await coro
        except Exception as e:
            logger.warning(f"whatsapp: {e}")
    try:
        asyncio.get_running_loop().create_task(_run())
    except RuntimeError:
        coro.close()


def _wa_link(path: str) -> str:
    base = (T.SITE_URL or "").rstrip("/")
    return f"{base}{path}" if base else path


def _wa_unidade(a: dict) -> tuple:
    unit = T.UNIT_INDEX.get(a.get("unit_id"))
    nome = a.get("unit_name") or (unit.name if unit else "")
    end = (getattr(unit, "address", "") if unit else "") or nome or "-"
    return nome, end


async def _wa_confirmacao(a: dict) -> dict:
    if not _wa_ligado() or not (await _wa_config())["confirmacao"]: return {"status": "skipped"}
    _, end = _wa_unidade(a)
    return await _wa_send(a.get("user_phone"), "confirmacao", [
        first_name(a.get("user_name") or "") or "cliente", T.EMAIL_FROM_NAME, _wa_data(a.get("date")), a.get("time"),
        a.get("barber_name") or "a equipe", end, _wa_link("/meus-agendamentos")],
        f"confirmacao:{a['id']}:{a.get('date')}:{a.get('time')}")


async def _wa_lembretes() -> int:
    """Lembrete N horas antes do horário, com o link de confirmação de presença (uma vez por horário)."""
    if not _wa_ligado(): return 0
    cfg = await _wa_config()
    if not cfg["lembrete"]: return 0
    agora = datetime.now(_TZ)
    limite = agora + timedelta(hours=int(cfg["lembrete_horas"]))
    dias = sorted({agora.date().isoformat(), limite.date().isoformat()})
    n = 0
    for a in await db.appointments.find({"status": "confirmed", "date": {"$in": dias}, "wa_lembrete_at": {"$exists": False},
                                         "queue_id": {"$exists": False}, "comanda_id": {"$exists": False}},
                                        {"_id": 0}).to_list(1000):
        try:
            ini = datetime.combine(date_cls.fromisoformat(a["date"]), time.fromisoformat(a["time"]), tzinfo=_TZ)
        except Exception:
            continue
        if not (agora < ini <= limite): continue
        r = await db.appointments.update_one({"id": a["id"], "wa_lembrete_at": {"$exists": False}}, {"$set": {"wa_lembrete_at": now_iso()}})
        if not r.modified_count: continue
        try:   # marcou agora há pouco (já recebeu a confirmação): não manda lembrete em seguida
            criado = datetime.fromisoformat(a.get("rescheduled_at") or a.get("reserva_confirmada_em") or a.get("created_at"))
            if criado.tzinfo is None: criado = criado.replace(tzinfo=timezone.utc)
            if agora - criado < timedelta(minutes=60): continue
        except Exception:
            pass
        link = _presenca_link(await _presenca_token(a))
        res = await _wa_send(a.get("user_phone"), "lembrete", [
            first_name(a.get("user_name") or "") or "cliente", T.EMAIL_FROM_NAME, _wa_data(a.get("date")), a.get("time"),
            a.get("barber_name") or "a equipe", link], f"lembrete:{a['id']}:{a.get('date')}:{a.get('time')}")
        n += 1 if res["status"] == "sent" else 0
    return n


async def _wa_fila_chamou(entry: dict, upd: dict) -> None:
    """Chamou alguém da fila: ele recebe "é a sua vez" e quem ficou perto da vez recebe o aviso (uma vez cada)."""
    if not _wa_ligado(): return
    cfg = await _wa_config()
    if not cfg["fila"]: return
    nome_un = entry.get("unit_name") or (T.UNIT_INDEX[entry["unit_id"]].name if entry.get("unit_id") in T.UNIT_INDEX else "")
    await _wa_send(entry.get("user_phone"), "fila_vez", [
        first_name(entry.get("user_name") or "") or "cliente", T.EMAIL_FROM_NAME,
        upd.get("barber_name") or entry.get("barber_name") or "a equipe", nome_un or "-"], f"fila_vez:{entry['id']}")
    fila = _fila_ordenada(await db.queue.find({"unit_id": entry.get("unit_id"), "status": "waiting"}, {"_id": 0}).to_list(500))
    for i, x in enumerate(fila):
        if i < 1: continue          # o próximo já vai ser chamado
        if i > int(cfg["fila_avisar"]): break
        if not x.get("user_phone"): continue
        await _wa_send(x.get("user_phone"), "fila_quase", [
            first_name(x.get("user_name") or "") or "cliente", T.EMAIL_FROM_NAME,
            "1 pessoa" if i == 1 else f"{i} pessoas"], f"fila_quase:{x['id']}")


async def _wa_cobranca(sub: dict, kind: str) -> dict:
    """Lembrete da mensalidade do plano (N dias antes e no dia do vencimento)."""
    if not _wa_ligado() or not (await _wa_config())["cobranca"]: return {"status": "skipped"}
    u = await db.users.find_one({"id": sub["user_id"]}, {"_id": 0, "name": 1, "phone": 1})
    if not u: return {"status": "skipped"}
    plan = await get_plan(sub["plan_id"])
    valor = f"{float(sub.get('price') or 0):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")
    quando = "hoje" if kind == "today" else _wa_data(sub.get("due_date"))
    return await _wa_send(u.get("phone"), "cobranca", [
        first_name(u.get("name") or "") or "cliente", plan["name"] if plan else "de assinatura", T.EMAIL_FROM_NAME,
        quando, valor, _wa_link("/planos")], f"cobranca:{sub['id']}:{sub.get('due_date')}:{kind}")


class WaConfigIn(BaseModel):
    confirmacao: Optional[bool] = None
    lembrete: Optional[bool] = None
    lembrete_horas: Optional[int] = None
    fila: Optional[bool] = None
    fila_avisar: Optional[int] = None
    cobranca: Optional[bool] = None


async def _wa_resumo() -> dict:
    inicio = today_local().replace(day=1).isoformat()
    pipe = [{"$match": {"at": {"$gte": inicio}}}, {"$group": {"_id": {"tipo": "$tipo", "status": "$status"}, "n": {"$sum": 1}}}]
    mes = {}
    async for r in db.wa_log.aggregate(pipe):
        t = mes.setdefault(r["_id"]["tipo"], {"enviado": 0, "erro": 0})
        if r["_id"]["status"] in t: t[r["_id"]["status"]] += r["n"]
    ult_erro = await db.wa_log.find_one({"status": "erro"}, {"_id": 0, "erro": 1, "tipo": 1, "at": 1}, sort=[("at", -1)])
    return {"mes": mes, "enviadas_mes": sum(v["enviado"] for v in mes.values()), "ultimo_erro": ult_erro}


@api.get("/admin/whatsapp")
async def wa_config_get(master: dict = Depends(require_master)):
    return {"configurado": _wa_ligado(), "config": await _wa_config(), "modelos": WA_TEMPLATES, **await _wa_resumo()}


@api.put("/admin/whatsapp")
async def wa_config_put(data: WaConfigIn, master: dict = Depends(require_master)):
    if master.get("trial"): raise HTTPException(403, "Disponível na sua barbearia de teste própria")
    cfg = await _wa_config()
    for k, v in data.model_dump(exclude_none=True).items():
        if k in WA_CONFIG_RANGE:
            lo, hi = WA_CONFIG_RANGE[k]
            if not lo <= int(v) <= hi: raise HTTPException(400, f"Valor fora do limite ({lo} a {hi})")
            v = int(v)
        cfg[k] = v
    await db.settings.update_one({"id": "whatsapp"}, {"$set": {**cfg, "id": "whatsapp", "updated_at": now_iso()}}, upsert=True)
    await audit(master, "editar_whatsapp_automatico", {k: cfg[k] for k in cfg})
    return {"configurado": _wa_ligado(), "config": cfg, "modelos": WA_TEMPLATES, **await _wa_resumo()}


class WaTesteIn(BaseModel):
    phone: str


@api.post("/admin/whatsapp/teste")
async def wa_teste(data: WaTesteIn, master: dict = Depends(require_master)):
    """Manda o modelo de confirmação para um número (o do dono, por exemplo), para conferir se está tudo certo."""
    if not _wa_ligado(): raise HTTPException(400, "WhatsApp ainda não configurado no servidor (WA_TOKEN e WA_PHONE_ID).")
    if not _wa_number(data.phone): raise HTTPException(400, "Informe um WhatsApp com DDD")
    un = T.UNITS[0] if T.UNITS else None
    res = await _wa_send(data.phone, "confirmacao", [
        first_name(master.get("name") or "") or "teste", T.EMAIL_FROM_NAME, _wa_data(today_local().isoformat()), "10:00",
        "a equipe", (un.address if un and un.address else (un.name if un else "-")), _wa_link("/meus-agendamentos")],
        f"teste:{uuid.uuid4()}")
    if res["status"] != "sent": raise HTTPException(400, f"A Meta recusou: {res.get('note') or 'erro desconhecido'}")
    return {"ok": True}


@api.post("/feedback/request")
async def survey_request(data: SurveyRequestIn, user: dict = Depends(require_staff)):
    """Gera (ou reaproveita) o link da pesquisa do atendimento e monta a mensagem para o WhatsApp do cliente."""
    if user.get("role") == "barbeiro": raise HTTPException(403, "A pesquisa de satisfação é enviada pela recepção ou pelo master")
    coll = {"comanda": "comandas", "queue": "queue", "appointment": "appointments"}.get(data.source)
    if not coll: raise HTTPException(400, "Origem inválida")
    doc = await db[coll].find_one({"id": data.ref_id}, {"_id": 0})
    if not doc: raise HTTPException(404, "Atendimento não encontrado")
    if user.get("role") == "barbeiro":
        b = await db.barbers.find_one({"user_id": user["id"]}, {"_id": 0, "id": 1})
        if not b or doc.get("barber_id") != b["id"]: raise HTTPException(403, "Este atendimento é de outro barbeiro")
    else:
        check_unit(user, doc.get("unit_id"))
    # Mesmo atendimento (comanda ligada à fila/agenda) = mesma pesquisa
    key = f"{doc.get('source')}:{doc.get('ref_id')}" if data.source == "comanda" and doc.get("ref_id") else f"{data.source}:{data.ref_id}"
    req = await db.feedback_requests.find_one({"key": key}, {"_id": 0})
    client = await db.users.find_one({"id": doc.get("user_id")}, {"_id": 0, "phone": 1, "name": 1}) or {}
    phone = doc.get("user_phone") or client.get("phone")
    if not req:
        unit = T.UNIT_INDEX.get(doc.get("unit_id"))
        service = doc.get("service_name") or ", ".join(i["name"] for i in doc.get("items", []) if i.get("kind") == "service")
        req = {"token": secrets.token_urlsafe(9), "key": key, "source": data.source, "ref_id": data.ref_id,
               "user_id": doc.get("user_id"), "user_name": doc.get("user_name") or client.get("name"), "phone": phone,
               "barber_id": doc.get("barber_id"), "barber_name": doc.get("barber_name"),
               "unit_id": doc.get("unit_id"), "unit_name": unit.name if unit else doc.get("unit_name"),
               "service": service, "date": doc.get("date") or today_local().isoformat(),
               "created_at": now_iso(), "created_by": user["id"], "sent_count": 0, "answered": False}
        await db.feedback_requests.insert_one(req); req.pop("_id", None)
    await db.feedback_requests.update_one({"token": req["token"]}, {"$inc": {"sent_count": 1}, "$set": {"last_sent_at": now_iso()}})
    link = f"{_reset_origin(data.origin)}/pesquisa/{req['token']}"
    msg = SURVEY_TEXT.format(link=link, nome=first_name(req.get("user_name") or ""), loja=T.EMAIL_FROM_NAME)
    num = _wa_number(phone)
    return {"token": req["token"], "link": link, "message": msg, "phone": phone, "user_name": req["user_name"],
            "wa_url": f"https://wa.me/{num}?text={quote(msg)}" if num else None,
            "answered": bool(req.get("answered")), "sent_before": int(req.get("sent_count") or 0)}


@api.get("/pesquisa/{token}")
async def survey_get(token: str):
    req = await db.feedback_requests.find_one({"token": token}, {"_id": 0})
    if not req: raise HTTPException(404, "Pesquisa não encontrada")
    return {"name": first_name(req.get("user_name") or ""), "barber_name": req.get("barber_name"),
            "unit_name": req.get("unit_name"), "service": req.get("service"), "answered": bool(req.get("answered"))}


@api.post("/pesquisa/{token}")
async def survey_answer(token: str, data: SurveyAnswerIn):
    req = await db.feedback_requests.find_one({"token": token}, {"_id": 0})
    if not req: raise HTTPException(404, "Pesquisa não encontrada")
    if req.get("answered"): raise HTTPException(400, "Esta pesquisa já foi respondida. Obrigado!")
    notas = {k: int(getattr(data, k)) for k in SURVEY_FIELDS}
    if any(v < 1 or v > 5 for v in notas.values()): raise HTTPException(400, "Dê uma nota de 1 a 5 em cada item")
    fb = {"id": str(uuid.uuid4()), "token": token, **{k: req.get(k) for k in (
              "source", "ref_id", "user_id", "user_name", "phone", "barber_id", "barber_name", "unit_id", "unit_name", "service", "date")},
          **notas, "media": round(sum(notas.values()) / len(notas), 2),
          "comentario": (data.comentario or "").strip()[:1000] or None, "created_at": now_iso()}
    await db.feedbacks.insert_one(fb)
    await db.feedback_requests.update_one({"token": token}, {"$set": {"answered": True, "answered_at": now_iso()}})
    return {"ok": True}


def _survey_email_html(nome: str, link: str, barbeiro: str, unidade: str) -> tuple:
    subject = f"Como foi seu atendimento? - {T.EMAIL_FROM_NAME}"
    onde = (f" com {escape(barbeiro)}" if barbeiro else "") + (f" na unidade {escape(unidade)}" if unidade else "")
    html = (
        '<table role="presentation" width="100%" style="background:#0A0A0A;color:#F3F4F6;font-family:Arial,sans-serif">'
        '<tr><td style="padding:32px">'
        '<h1 style="color:#C7CAD0;margin:0 0 16px 0;font-size:24px">Como foi sua experiência?</h1>'
        f'<p>Olá <strong>{escape(nome)}</strong>, tudo bem?</p>'
        f'<p>Obrigado por escolher a {escape(T.EMAIL_FROM_NAME)}! Queremos saber como foi o seu atendimento{onde}.</p>'
        '<p>É uma pesquisa rápida, de menos de 1 minuto, sobre atendimento, praticidade, ambiente e qualidade dos serviços. '
        'Sua opinião é muito importante para continuarmos melhorando.</p>'
        f'<p style="margin:28px 0"><a href="{escape(link)}" style="background:#C7CAD0;color:#0A0A0A;padding:12px 24px;'
        'border-radius:999px;text-decoration:none;font-weight:bold">Responder a pesquisa</a></p>'
        '<p style="font-size:12px;color:#8E939B">Este e-mail é automático, não é preciso respondê-lo.</p>'
        f'<p style="font-size:12px;color:#8E939B;margin-top:24px">Enviado por {escape(T.EMAIL_FROM_NAME)}.</p>'
        '</td></tr></table>')
    return subject, html


class SurveyEmailAllIn(BaseModel):
    date_from: Optional[str] = None
    date_to: Optional[str] = None
    unit_id: Optional[str] = None
    barber_id: Optional[str] = None
    simular: bool = False
    origin: Optional[str] = None


@api.post("/feedback/email-all")
async def survey_email_all(data: SurveyEmailAllIn, user: dict = Depends(require_staff)):
    """Envia a pesquisa de satisfação por e-mail a todos os clientes atendidos no período que têm e-mail
    cadastrado. Fica de fora quem já respondeu ou já recebeu a pesquisa por e-mail. simular=True só conta."""
    if user.get("role") == "barbeiro":
        raise HTTPException(403, "A pesquisa de satisfação é enviada pela recepção ou pelo master")
    hoje = today_local().isoformat()
    ini, fim = data.date_from or hoje, data.date_to or hoje
    q = {"status": {"$in": ["awaiting_payment", "paid"]}, "date": {"$gte": ini, "$lte": fim}}
    un = unit_scope(user, data.unit_id)
    if un: q["unit_id"] = un
    if data.barber_id: q["barber_id"] = data.barber_id
    out = {"atendimentos": 0, "a_enviar": 0, "enviados": 0, "ja_respondeu": 0, "ja_enviado": 0,
           "sem_email": 0, "erros": 0, "error_note": None}
    vistos = set()
    origin = _reset_origin(data.origin)
    for c in await db.comandas.find(q, {"_id": 0}).sort("created_at", 1).to_list(5000):
        key = f"{c.get('source')}:{c.get('ref_id')}" if c.get("ref_id") else f"comanda:{c['id']}"
        if key in vistos: continue
        vistos.add(key)
        out["atendimentos"] += 1
        req = await db.feedback_requests.find_one({"key": key}, {"_id": 0})
        if req and req.get("answered"):
            out["ja_respondeu"] += 1; continue
        if req and req.get("emailed_at"):
            out["ja_enviado"] += 1; continue
        client = await db.users.find_one({"id": c.get("user_id")}, {"_id": 0, "email": 1, "name": 1, "phone": 1}) or {}
        if not _email_real(client.get("email")):
            out["sem_email"] += 1; continue
        out["a_enviar"] += 1
        if data.simular: continue
        if not T.EMAIL_ENABLED:
            out["error_note"] = "E-mail não configurado no servidor."
            break
        if not req:
            service = ", ".join(i["name"] for i in c.get("items") or [] if i.get("kind") == "service")
            req = {"token": secrets.token_urlsafe(9), "key": key, "source": "comanda", "ref_id": c["id"],
                   "user_id": c.get("user_id"), "user_name": c.get("user_name") or client.get("name"),
                   "phone": c.get("user_phone") or client.get("phone"),
                   "barber_id": c.get("barber_id"), "barber_name": c.get("barber_name"),
                   "unit_id": c.get("unit_id"), "unit_name": c.get("unit_name"),
                   "service": service, "date": c.get("date") or hoje,
                   "created_at": now_iso(), "created_by": user["id"], "sent_count": 0, "answered": False}
            await db.feedback_requests.insert_one(req); req.pop("_id", None)
        link = f"{origin}/pesquisa/{req['token']}"
        subject, html = _survey_email_html(first_name(req.get("user_name") or client.get("name") or ""), link,
                                           c.get("barber_name") or "", c.get("unit_name") or "")
        mid = await send_email(to=client["email"], subject=subject, html=html, kind="pesquisa")
        if mid:
            out["enviados"] += 1
            await db.feedback_requests.update_one({"token": req["token"]}, {"$set": {
                "emailed_at": now_iso(), "emailed_to": client["email"]}, "$inc": {"sent_count": 1}})
        else:
            out["erros"] += 1
    if not data.simular:
        await audit(user, "pesquisa_email_todos", {"periodo": f"{ini} a {fim}", "enviados": out["enviados"],
                                                   "sem_email": out["sem_email"]})
    return out


@api.get("/feedbacks")
async def feedback_list(unit_id: Optional[str] = None, barber_id: Optional[str] = None,
                        date_from: Optional[str] = None, date_to: Optional[str] = None,
                        user: dict = Depends(require_front)):
    unit_id = unit_scope(user, unit_id)
    q = {}
    if unit_id: q["unit_id"] = unit_id
    if barber_id: q["barber_id"] = barber_id
    rng = {}
    if date_from: rng["$gte"] = date_from
    if date_to: rng["$lte"] = date_to
    if rng: q["date"] = rng
    items = await db.feedbacks.find(q, {"_id": 0, "token": 0}).sort("created_at", -1).to_list(2000)
    n = len(items)
    medias = {k: (round(sum(i[k] for i in items) / n, 2) if n else None) for k in SURVEY_FIELDS + ("media",)}
    por_barbeiro = {}
    for i in items:
        r = por_barbeiro.setdefault(i.get("barber_id") or "-", {"barber_name": i.get("barber_name") or "-", "n": 0, "soma": 0.0})
        r["n"] += 1; r["soma"] += i["media"]
    ranking = sorted(({"barber_name": r["barber_name"], "respostas": r["n"], "media": round(r["soma"] / r["n"], 2)}
                      for r in por_barbeiro.values()), key=lambda r: -r["media"])
    rq = {k: v for k, v in q.items() if k != "date"}
    if rng: rq["date"] = rng
    enviados = await db.feedback_requests.count_documents(rq)
    return {"items": items, "total": n, "medias": medias, "por_barbeiro": ranking, "enviadas": enviados}


# ---------------- GestorBarber: cadastro da barbearia e recursos do plano ----------------
# (método, caminho, recurso). Rotas fora do plano contratado respondem 403 com o nome do plano necessário.
_GB_GATES = [
    (None, r"^/api/dashboard/commission", "comissoes"),
    (None, r"^/api/repasse", "repasse"),
    (None, r"^/api/(inventory|sales/)", "estoque"),
    (None, r"^/api/comandas/[^/]+/discount", "descontos"),
    (None, r"^/api/admin/audit", "auditoria"),
    (None, r"^/api/admin/(backup|restore)", "backup"),
    (None, r"^/api/(subscriptions|billing/|front/clients|clients/[^/]+/(subscription|charge-email|card-setup))", "planos_assinatura"),
    (None, r"^/api/me/(subscription|card-setup|cards)", "planos_assinatura"),
    (("POST", "PUT", "DELETE"), r"^/api/plans", "planos_assinatura"),
    (None, r"^/api/(infinitepay/link|payments/checkout|appointments/[^/]+/pay)", "pagamento_online"),
]
_GB_GATES_RE = [(m, re.compile(p), f) for m, p, f in _GB_GATES]


def _plano_minimo(feature: str) -> str:
    for t in GB_TIERS:
        if feature in GB_FEATURES[t]: return GB_TIER_NAMES[t]
    return GB_TIER_NAMES["premium"]


@app.middleware("http")
async def _gb_feature_gate(request: Request, call_next):
    path = request.url.path
    st_ = _cur()
    if path.startswith("/api/") and st_.TRIAL is not None and not path.startswith(("/api/gb/", "/api/auth/")):
        feats = gb_features()
        for methods, rx, feat in _GB_GATES_RE:
            if (methods is None or request.method in methods) and rx.match(path) and feat not in feats:
                from fastapi.responses import JSONResponse
                return JSONResponse({"detail": f"Recurso disponível a partir do plano {_plano_minimo(feat)} do GestorBarber.",
                                     "feature": feat}, status_code=403)
        resp = await call_next(request)
        try:
            dono = {"id": (st_.REGISTRY or {}).get("owner_user_id"), "email": (st_.REGISTRY or {}).get("owner_email")}
            agora = now_iso()
            if (st_.TRIAL.get("last_seen") or "")[:16] != agora[:16]:
                st_.TRIAL["last_seen"] = agora
                await platform_db.users.update_one({"id": dono["id"]}, {"$set": {"trial.last_seen": agora}})
            if request.method in _GB_METHOD_PT:
                area = next((l for rx, l in _GB_ACT_LABELS_RE if rx.match(path)), path.replace("/api/", ""))
                ok = "" if resp.status_code < 400 else f" (erro {resp.status_code})"
                await platform_db.gb_activity.insert_one({"id": str(uuid.uuid4()), "at": agora, "user_id": dono["id"], "email": dono["email"],
                                                          "kind": "acao", "detail": f"{area}: {_GB_METHOD_PT[request.method]}{ok}"[:300],
                                                          "path": path, "barbearia": st_.SLUG})
        except Exception as e:
            logger.warning(f"atividade da barbearia em teste: {e}")
        return resp
    if path.startswith("/api/"):
        feats = gb_features()
        tu = await _gb_user_from_request(request) if T.GB_DEMO else None
        trial = (tu or {}).get("trial")
        if trial:
            from fastapi.responses import JSONResponse
            st = _trial_state(trial)["status"]
            if st not in ("ativo", "assinante") and not _GB_TRIAL_OPEN.match(path):
                msg = ("Seu teste foi pausado pelo suporte GestorBarber." if st == "bloqueado"
                       else "Seu período de teste terminou.") + " Fale com a gente para continuar."
                return JSONResponse({"detail": msg, "trial_status": st}, status_code=403)
            for methods, rx in _GB_TRIAL_DENY:
                if (methods is None or request.method in methods) and rx.match(path):
                    return JSONResponse({"detail": "No teste essa ação fica bloqueada para não alterar a demonstração. "
                                                   "Use o botão Solicitar se quiser ver funcionando.", "trial_block": True}, status_code=403)
            feats = _trial_features(trial)
        for methods, rx, feat in _GB_GATES_RE:
            if (methods is None or request.method in methods) and rx.match(path) and feat not in feats:
                from fastapi.responses import JSONResponse
                return JSONResponse({"detail": f"Recurso disponível a partir do plano {_plano_minimo(feat)} do GestorBarber.",
                                     "feature": feat}, status_code=403)
        if trial:
            resp = await call_next(request)
            try:
                agora = now_iso()
                if (trial.get("last_seen") or "")[:16] != agora[:16]:
                    trial["last_seen"] = agora
                    await db.users.update_one({"id": tu["id"]}, {"$set": {"trial.last_seen": agora}})
                if request.method in _GB_METHOD_PT and not path.startswith(("/api/gb/", "/api/auth/")):
                    area = next((l for rx, l in _GB_ACT_LABELS_RE if rx.match(path)), path.replace("/api/", ""))
                    ok = "" if resp.status_code < 400 else f" (erro {resp.status_code})"
                    await gb_activity(tu, "acao", f"{area}: {_GB_METHOD_PT[request.method]}{ok}", {"path": path})
            except Exception as e:
                logger.warning(f"gb last_seen: {e}")
            return resp
    return await call_next(request)


def _tenant_public() -> dict:
    t = T.TENANT or TENANT_DEFAULT
    return {k: t.get(k) for k in ("name", "slogan", "about", "logo", "hero_image", "about_image", "accent", "accent2", "font_display", "font_body", "whatsapp", "instagram",
                                  "city", "hours")} | {
        "units": [u.model_dump() for u in T.UNITS], "rules": {**TENANT_RULES_DEFAULT, **(t.get("rules") or {})},
        "plan_tier": T.GB_TIER, "plan_name": GB_TIER_NAMES[T.GB_TIER], "features": sorted(gb_features()),
        "limits": GB_LIMITS[T.GB_TIER], "pix_enabled": bool(T.PIX_KEY)} | (nicho_publico() if VZ else {})


@api.get("/tenant")
async def tenant_get(request: Request):
    """Marca, unidades e regras da barbearia (público: o site usa para nome, logo e cores)."""
    out = _tenant_public()
    user = await _usuario_opcional(request)
    if user and user.get("role") in ("master", "admin"):
        out["pix"] = {**(T.TENANT.get("pix") or {}), "key": T.PIX_KEY}
    out["demo_signup"] = T.GB_DEMO
    if not _cur().PLATFORM:
        susp = _shop_suspended(_cur())
        if susp and not susp.get("teste"): out["barbearia_suspensa"] = {**susp, "pagar_em": f"{_gb_trial_site() or 'https://sistema.' + GB_SHOP_DOMAIN}/login"}
    if _cur().TRIAL is not None:
        tr = _cur().TRIAL; tier = tr.get("plan") if tr.get("plan") in GB_TIERS else "essential"
        out.update({"plan_tier": tier, "plan_name": GB_TIER_NAMES[tier], "features": sorted(_trial_features(tr)), "limits": GB_LIMITS[tier]})
        if _shop_trial_for(user): out["trial"] = _shop_trial_for(user)
    if user and user.get("trial"):
        _gb_trial_tenant_overlay(out, user["trial"])
        tr = user["trial"]; tier = tr.get("plan") if tr.get("plan") in GB_TIERS else "essential"
        out.update({"plan_tier": tier, "plan_name": GB_TIER_NAMES[tier], "features": sorted(_trial_features(tr)),
                    "limits": GB_LIMITS[tier], "trial": _trial_public(tr)})
    return out


class TenantUnitIn(BaseModel):
    id: Optional[str] = None
    name: str
    address: Optional[str] = ""
    phone: Optional[str] = ""


class TenantIn(BaseModel):
    name: Optional[str] = None
    slogan: Optional[str] = None
    about: Optional[str] = None
    logo: Optional[str] = None
    hero_image: Optional[str] = None
    about_image: Optional[str] = None
    accent: Optional[str] = None
    accent2: Optional[str] = None
    font_display: Optional[str] = None
    font_body: Optional[str] = None
    whatsapp: Optional[str] = None
    instagram: Optional[str] = None
    city: Optional[str] = None
    hours: Optional[str] = None
    units: Optional[List[TenantUnitIn]] = None
    rules: Optional[Dict[str, float]] = None
    pix: Optional[Dict[str, str]] = None


def _img_ok(v: str, label: str) -> str:
    v = (v or "").strip()
    if not v: return ""
    if v.startswith("data:image/"):
        if len(v) > 700_000: raise HTTPException(400, f"{label}: imagem muito grande (use até 500 KB)")
        return v
    if v.startswith("https://"): return v[:1000]
    raise HTTPException(400, f"{label}: envie uma imagem ou um link https")


# Fontes que a barbearia pode escolher (todas do Google Fonts; o site carrega só as escolhidas)
FONTES_TITULO = ("playfair", "bebas", "oswald", "montserrat", "cinzel", "anton", "rye", "abril", "unbounded", "poppins", "dmserif", "archivo", "sora")
FONTES_TEXTO = ("outfit", "inter", "poppins", "montserrat", "lato", "roboto", "nunito", "barlow", "manrope", "dmsans", "geist")


def _tenant_estilo(data, upd: dict) -> None:
    """Cor secundária e fontes (painel > Marca e regras)."""
    if data.accent2 is not None:
        if not re.fullmatch(r"#[0-9a-fA-F]{6}", data.accent2.strip()): raise HTTPException(400, "Cor secundária inválida (use #RRGGBB)")
        upd["accent2"] = data.accent2.strip().upper()
    if data.font_display is not None:
        if data.font_display not in FONTES_TITULO: raise HTTPException(400, "Fonte de título inválida")
        upd["font_display"] = data.font_display
    if data.font_body is not None:
        if data.font_body not in FONTES_TEXTO: raise HTTPException(400, "Fonte de texto inválida")
        upd["font_body"] = data.font_body


@api.put("/tenant")
async def tenant_put(data: TenantIn, master: dict = Depends(require_master)):
    if master.get("trial"):   # teste: personalização guardada só na conta dele (a demo continua igual para os outros)
        return await _gb_trial_tenant_put(data, master)
    cur = {**TENANT_DEFAULT, **T.TENANT}
    upd = {}
    for k in ("name", "slogan", "about", "whatsapp", "instagram", "city", "hours"):
        v = getattr(data, k)
        if v is not None: upd[k] = " ".join(v.split())[:600 if k == "about" else 120]
    if "name" in upd and len(upd["name"]) < 2: raise HTTPException(400, "Informe o nome da barbearia")
    if data.logo is not None: upd["logo"] = _img_ok(data.logo, "Logo")
    if data.hero_image is not None: upd["hero_image"] = _img_ok(data.hero_image, "Foto de capa")
    if data.about_image is not None: upd["about_image"] = _img_ok(data.about_image, "Foto da barbearia")
    if data.accent is not None:
        if not re.fullmatch(r"#[0-9a-fA-F]{6}", data.accent.strip()): raise HTTPException(400, "Cor inválida (use #RRGGBB)")
        upd["accent"] = data.accent.strip().upper()
    _tenant_estilo(data, upd)
    if data.rules is not None:
        rules = {**TENANT_RULES_DEFAULT, **(cur.get("rules") or {})}
        for k, v in data.rules.items():
            if k not in TENANT_RULES_RANGE: continue
            lo, hi = TENANT_RULES_RANGE[k]
            if not lo <= float(v) <= hi: raise HTTPException(400, f"Valor fora do limite em {k} ({lo} a {hi})")
            rules[k] = int(v) if isinstance(TENANT_RULES_DEFAULT[k], int) else float(v)
        upd["rules"] = rules
    if data.pix is not None:
        upd["pix"] = {k: (data.pix.get(k) or "").strip()[:77] for k in ("key", "merchant", "city")}
    if data.units is not None:
        if not data.units: raise HTTPException(400, "Cadastre ao menos uma unidade")
        lim = gb_limit("unidades")
        if lim and len(data.units) > lim:
            raise HTTPException(403, f"O plano {GB_TIER_NAMES[T.GB_TIER]} permite {lim} unidade. Várias unidades: plano Premium.")
        old_ids = {u.id for u in T.UNITS}
        units, used = [], set()
        for u in data.units:
            name = " ".join((u.name or "").split())
            if len(name) < 2: raise HTTPException(400, "Informe o nome de cada unidade")
            uid = u.id if u.id in old_ids and u.id not in used else _slug(name)
            base, n = uid, 2
            while uid in used: uid = f"{base}-{n}"; n += 1
            used.add(uid)
            units.append({"id": uid, "name": name, "address": " ".join((u.address or "").split())[:160],
                          "phone": " ".join((u.phone or "").split())[:30]})
        for gone in old_ids - used:
            em_uso = (await db.barbers.count_documents({"unit_id": gone}) +
                      await db.users.count_documents({"unit_id": gone, "role": "recepcionista"}))
            if em_uso:
                raise HTTPException(400, f"A unidade {T.UNIT_INDEX[gone].name} tem barbeiros ou recepção. Mova a equipe antes de excluir.")
        upd["units"] = units
    t = {**cur, **upd}
    await db.settings.update_one({"id": "tenant"}, {"$set": {**{k: t[k] for k in TENANT_DEFAULT}, "updated_at": now_iso()}}, upsert=True)
    apply_tenant(t)
    await audit(master, "editar_marca_regras", {"campos": sorted(upd)})
    return {**_tenant_public(), "pix": {**(t.get("pix") or {}), "key": T.PIX_KEY}}



# =====================================================================
# ---------------- GestorBarber: teste grátis (demo) e painel Master ----------------
# Na instalação de demonstração (GB_DEMO=1 ou DB_NAME começando com "gb_demo") qualquer dono de barbearia
# cria uma conta de teste, escolhe o plano e entra no painel com os recursos daquele plano.
# O Master GestorBarber (ADMIN_EMAIL / SUPPORT_EMAILS) recebe um e-mail a cada cadastro e pedido, vê as
# atividades de cada teste, troca o plano, libera recursos, prorroga ou bloqueia.
# =====================================================================
T.GB_DEMO = (os.environ.get("GB_DEMO") or "").strip() in ("1", "true", "sim") or os.environ.get("DB_NAME", "").startswith("gb_demo")
GB_TRIAL_DAYS = int(os.environ.get("GB_TRIAL_DIAS") or 14)
GB_ALERT_EMAIL = (os.environ.get("GB_ALERT_EMAIL") or T.ADMIN_EMAIL).strip().lower()
GB_SUPORTE_WHATSAPP = re.sub(r"\D", "", os.environ.get("GB_SUPORTE_WHATSAPP") or "81988671017")
# Mensalidades (dez/2026), alinhadas ao mercado: Booksy R$ 99,99, Trinks R$ 110 (1-2 prof.), AppBarber R$ 109,90 (2-5 prof.),
# Belasis Pro R$ 189, BestBarbers a partir de R$ 299.
GB_PRICES = {"essential": 89.90, "professional": 149.90, "premium": 249.90, "teste": 1}
GB_FEATURE_LABELS = {
    "agenda": "Agenda online", "fila": "Fila com senha", "tv": "Painel de TV que chama o cliente",
    "comandas": "Comandas", "caixa": "Caixa e fechamento do dia", "clientes": "Cadastro de clientes",
    "importar_clientes": "Importar clientes", "servicos": "Serviços e preços", "equipe": "Equipe e barbeiros",
    "pesquisa": "Pesquisa de satisfação", "planos_assinatura": "Planos de assinatura (clube)",
    "comissoes": "Comissões e fichas", "repasse": "Repasse aos barbeiros", "estoque": "Estoque e venda de produtos",
    "descontos": "Descontos com senha", "multiunidade": "Várias unidades", "pagamento_online": "Pagamento online",
    "auditoria": "Histórico de alterações", "backup": "Backup e restauração",
}
GB_PLAN_PITCH = {"essential": "Para quem quer sair do caderno: agenda, fila e caixa.",
                 "professional": "Para crescer com planos de assinatura, comissões e estoque.",
                 "premium": "Para redes: várias unidades, pagamento online e controle total.",
                 "teste": "Plano temporário de R$ 1 para testar o pagamento (tudo do Premium)."}

# Ações que o teste não pode fazer (a demonstração é compartilhada entre os testes)
_GB_TRIAL_DENY = [
    (None, re.compile(r"^/api/admin/(restore|test-data/clear|team/import|tv/senha|audit/[^/]+/restore|email/)")),
    (("PATCH",), re.compile(r"^/api/users/[^/]+/role")),
    (("DELETE",), re.compile(r"^/api/clients/")),
    (("POST",), re.compile(r"^/api/clients/[^/]+/reset-password")),
    (("POST",), re.compile(r"^/api/billing/(charge-all|run-now)")),
    (("POST",), re.compile(r"^/api/clients/[^/]+/charge-email")),   # cobrança por e-mail: só o Master GestorBarber
    (None, re.compile(r"^/api/admin/backup")),
]
# Liberado mesmo com o teste encerrado ou bloqueado
_GB_TRIAL_OPEN = re.compile(r"^/api/(auth/|tenant$|gb/)")
_GB_USER_CACHE: Dict[str, tuple] = {}


def gb_is_super(user: Optional[dict]) -> bool:
    """Master GestorBarber (você): e-mail de instalação/suporte e sem conta de teste."""
    return (_cur().PLATFORM and _HOSTKIND.get() != "site" and bool(user) and not user.get("trial")
            and (user.get("email") or "").lower() in T.MASTER_EMAILS)


def _trial_features(trial: dict) -> set:
    tier = trial.get("plan") if trial.get("plan") in GB_TIERS else "essential"
    return set(GB_FEATURES[tier]) | {f for f in (trial.get("extra_features") or []) if f in GB_FEATURE_LABELS}


def _trial_state(trial: dict) -> dict:
    """Situação do teste: ativo, encerrado (prazo) ou bloqueado (pelo Master)."""
    try:
        fim = datetime.fromisoformat(trial.get("expires_at"))
        dias = (fim - datetime.now(timezone.utc)).total_seconds() / 86400
    except Exception:
        dias = 0
    status = trial.get("status") or "ativo"
    pago = False
    try:
        pago = datetime.fromisoformat(trial.get("paid_until")) > datetime.now(timezone.utc)
    except Exception:
        pass
    if status == "ativo" and pago: status = "assinante"
    elif status == "ativo" and dias <= 0: status = "encerrado"
    return {"status": status, "dias_restantes": max(0, int(dias + 0.999))}


def _trial_public(trial: dict) -> dict:
    tier = trial.get("plan") if trial.get("plan") in GB_TIERS else "essential"
    return {"plan": tier, "plan_name": GB_TIER_NAMES[tier], "price": GB_PRICES[tier], "shop_name": trial.get("shop_name"),
            "expires_at": trial.get("expires_at"), "extra_features": trial.get("extra_features") or [],
            "suporte_whatsapp": GB_SUPORTE_WHATSAPP, "paid_until": trial.get("paid_until"),
            "paid_plan": trial.get("paid_plan"), "checkout": bool(MP_ACCESS_TOKEN),
            "recorrente": (trial.get("recorrente") or {}).get("status"),
            "shop_url": _shop_site(trial["shop_slug"]) if trial.get("shop_slug") else None,
            "teste_url": _shop_site(trial["shop_slug_teste"]) if trial.get("shop_slug_teste") else None, **_trial_state(trial)}


async def _gb_user_from_request(request: Request) -> Optional[dict]:
    """Usuário do token (sem validar troca de senha), com cache curto para não pesar o banco."""
    token = request.cookies.get("access_token")
    auth = request.headers.get("Authorization", "")
    if auth.startswith("Bearer "): token = auth[7:] or token
    if not token: return None
    try:
        payload = jwt.decode(token, T.JWT_KEY, algorithms=[JWT_ALGORITHM])
    except Exception:
        return None
    uid = payload.get("sub")
    if not uid: return None
    hit = _GB_USER_CACHE.get(uid)
    if hit and hit[0] > _time.time(): return hit[1]
    u = await db.users.find_one({"id": uid}, {"_id": 0, "id": 1, "email": 1, "name": 1, "role": 1, "trial": 1})
    if len(_GB_USER_CACHE) > 2000: _GB_USER_CACHE.clear()
    _GB_USER_CACHE[uid] = (_time.time() + 15, u)
    return u


async def gb_activity(user: Optional[dict], kind: str, detail: str = "", extra: Optional[dict] = None):
    try:
        await db.gb_activity.insert_one({"id": str(uuid.uuid4()), "at": now_iso(), "user_id": (user or {}).get("id"),
                                         "email": (user or {}).get("email"), "kind": kind, "detail": detail[:300],
                                         **(extra or {})})
    except Exception as e:
        logger.warning(f"gb_activity: {e}")


_GB_ACT_LABELS = [
    (r"^/api/appointments", "Agendamentos"), (r"^/api/queue", "Fila"), (r"^/api/comandas", "Comandas"),
    (r"^/api/(finance|cash-closing)", "Caixa"), (r"^/api/(services)", "Serviços"), (r"^/api/barbers", "Barbeiros"),
    (r"^/api/(clients|front/clients|users)", "Clientes"), (r"^/api/(inventory|sales)", "Estoque"),
    (r"^/api/(plans|subscriptions|billing)", "Planos de assinatura"), (r"^/api/repasse", "Repasse"),
    (r"^/api/feedback", "Pesquisa"), (r"^/api/units", "Unidades"),
]
_GB_ACT_LABELS_RE = [(re.compile(p), l) for p, l in _GB_ACT_LABELS]
_GB_METHOD_PT = {"POST": "criou/registrou", "PUT": "editou", "PATCH": "alterou", "DELETE": "excluiu"}


def _gb_email_box(titulo: str, linhas: List[tuple], botao: Optional[tuple] = None, nota: str = "") -> str:
    import html as _h
    rows = "".join(f'<tr><td style="padding:6px 12px 6px 0;color:#8E929A;font-size:13px;white-space:nowrap">{_h.escape(k)}</td>'
                   f'<td style="padding:6px 0;color:#111;font-size:14px"><b>{_h.escape(str(v))}</b></td></tr>' for k, v in linhas)
    btn = ""
    if botao and botao[1].startswith("https://"):
        btn = (f'<p style="margin:22px 0 0"><a href="{_h.escape(botao[1])}" style="background:#111;color:#fff;'
               f'text-decoration:none;padding:12px 20px;border-radius:999px;font-size:14px">{_h.escape(botao[0])}</a></p>')
    return (f'<div style="font-family:Arial,sans-serif;max-width:560px;margin:0 auto;padding:24px">'
            f'<div style="font-size:12px;letter-spacing:3px;color:#8E929A">GESTORBARBER</div>'
            f'<h2 style="margin:8px 0 18px;color:#111">{_h.escape(titulo)}</h2><table>{rows}</table>{btn}'
            f'{f"<p style=color:#555;font-size:13px;margin-top:18px>{_h.escape(nota)}</p>" if nota else ""}</div>')


async def _gb_alert(subject: str, html: str, kind: str):
    try:
        await send_email(to=GB_ALERT_EMAIL, subject=subject, html=html, kind=kind)
    except Exception as e:
        logger.error(f"Alerta GestorBarber não enviado: {e}")


@api.get("/gb/plans")
async def gb_plans():
    """Planos GestorBarber com preço, recursos e limites (tela de teste grátis)."""
    out = []
    for t in GB_TIERS_PUBLIC:
        lim = GB_LIMITS[t]
        out.append({"id": t, "name": GB_TIER_NAMES[t], "price": GB_PRICES[t], "pitch": GB_PLAN_PITCH[t],
                    "features": [{"id": f, "label": GB_FEATURE_LABELS.get(f, f)} for f in GB_FEATURES[t]],
                    "barbeiros": lim.get("barbeiros") or None, "unidades": lim.get("unidades") or None})
    return {"demo": T.GB_DEMO, "trial_days": GB_TRIAL_DAYS, "plans": out, "suporte_whatsapp": GB_SUPORTE_WHATSAPP,
            "feature_labels": GB_FEATURE_LABELS}


class TrialIn(BaseModel):
    name: str
    shop_name: str
    cpf: str = ""
    email: str
    phone: str
    password: str
    plan: str
    city: Optional[str] = ""


_GB_SIGNUP_HITS: Dict[str, List[float]] = {}


@api.post("/gb/trial")
async def gb_trial_signup(data: TrialIn, request: Request, response: Response, background: BackgroundTasks):
    if not T.GB_DEMO: raise HTTPException(404, "Teste grátis disponível só na demonstração do GestorBarber")
    ip = (request.headers.get("x-forwarded-for") or (request.client.host if request.client else "")).split(",")[0].strip()
    hits = [t for t in _GB_SIGNUP_HITS.get(ip, []) if t > _time.time() - 3600]
    if len(hits) >= 5: raise HTTPException(429, "Muitos cadastros seguidos. Tente de novo em alguns minutos.")
    _GB_SIGNUP_HITS[ip] = hits + [_time.time()]
    name = " ".join(data.name.split())[:80]
    shop = " ".join(data.shop_name.split())[:80]
    email = data.email.strip().lower()
    city = " ".join((data.city or "").split())[:60]
    if len(name) < 3: raise HTTPException(400, "Informe seu nome")
    if len(shop) < 2: raise HTTPException(400, "Informe o nome da sua barbearia")
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[a-z]{2,}", email): raise HTTPException(400, "E-mail inválido")
    ph = re.sub(r"\D", "", data.phone)
    if ph.startswith("55") and len(ph) > 11: ph = ph[2:]
    if len(ph) not in (10, 11): raise HTTPException(400, "Informe o WhatsApp com DDD")
    phone = f"({ph[:2]}) {ph[2:-4]}-{ph[-4:]}"
    if len(data.password) < 8: raise HTTPException(400, "A senha precisa ter pelo menos 8 caracteres")
    cpf_d = re.sub(r"\D", "", data.cpf or "")
    if not cpf_valido(cpf_d): raise HTTPException(400, "CPF inválido. Confira os números.")
    if await db.users.find_one({"trial.cpf_digits": cpf_d}, {"_id": 1}):
        raise HTTPException(400, "Este CPF já tem cadastro no GestorBarber. Entre com o e-mail do primeiro cadastro ou fale com a gente.")
    plan = data.plan.strip().lower()
    if plan not in GB_TIERS_PUBLIC: raise HTTPException(400, "Escolha um plano")
    if email in T.MASTER_EMAILS or await db.users.find_one({"email": email}, {"_id": 1}):
        raise HTTPException(400, "Este e-mail já tem conta. Entre com ele ou use outro e-mail.")
    uid = str(uuid.uuid4())
    started = datetime.now(timezone.utc)
    trial = {"plan": plan, "shop_name": shop, "city": city, "status": "ativo", "extra_features": [],
             "cpf": _cpf_fmt(cpf_d), "cpf_digits": cpf_d,
             "started_at": started.isoformat(), "expires_at": (started + timedelta(days=GB_TRIAL_DAYS)).isoformat(),
             "ip": ip, "last_seen": started.isoformat()}
    await db.users.insert_one({"id": uid, "email": email, "name": name, "phone": phone, "role": "master", "trial": trial,
                               "password_hash": hash_password(data.password), "registered_at": today_local().isoformat(),
                               "created_at": now_iso(), "source": "teste_gratis"})
    user = {"id": uid, "email": email, "name": name}
    await gb_activity(user, "cadastro", f"Criou a conta de teste e escolheu o plano {GB_TIER_NAMES[plan]}")
    painel = f"{_gb_main_site()}/admin?aba=gbmaster" if _gb_main_site() else ""
    html = _gb_email_box("Alguém está testando o GestorBarber", [
        ("Nome", name), ("CPF", _cpf_fmt(cpf_d)), ("E-mail", email), ("WhatsApp", phone), ("Barbearia", shop), ("Cidade", city or "-"),
        ("Plano escolhido", f"{GB_TIER_NAMES[plan]} · {_brl(GB_PRICES[plan])}/mês"),
        ("Teste até", (started + timedelta(days=GB_TRIAL_DAYS)).astimezone(_TZ).strftime("%d/%m/%Y"))],
        ("Abrir painel Master", painel) if painel else None,
        "Dica: chame no WhatsApp ainda hoje. Quem é atendido no primeiro dia fecha muito mais.")
    background.add_task(_gb_alert, f"Novo teste: {shop} ({email})", html, "gb_teste")
    try:
        reg = await _gb_provision_trial_shop(uid)
        await gb_activity(user, "barbearia", f"Barbearia de teste criada em {_shop_site(reg['slug'])}")
        trial = (await db.users.find_one({"id": uid}, {"_id": 0, "trial": 1}))["trial"]
        return {"id": uid, "name": name, "email": email, "phone": phone, "role": "master", "token": None,
                "trial": _trial_public(trial), "super": False, "go_to": await _gb_handoff_url(reg["slug"], email)}
    except Exception as e:   # sem barbearia própria: segue no teste compartilhado, como antes
        logger.error(f"barbearia de teste de {email}: {e}")
    access = create_access_token(uid, email); refresh = create_refresh_token(uid)
    set_auth_cookies(response, access, refresh)
    return {"id": uid, "name": name, "email": email, "phone": phone, "role": "master", "token": access,
            "trial": _trial_public(trial), "super": False}


@api.get("/gb/me")
async def gb_me(user: dict = Depends(get_current_user)):
    full = await db.users.find_one({"id": user["id"]}, {"_id": 0, "trial": 1})
    trial = (full or {}).get("trial")
    reqs = await db.gb_requests.find({"user_id": user["id"]}, {"_id": 0}).sort("at", -1).to_list(50) if trial else []
    return {"super": gb_is_super(user), "trial": _trial_public(trial) if trial else None, "requests": reqs}


class GbActivityIn(BaseModel):
    detail: str


@api.post("/gb/activity")
async def gb_activity_page(data: GbActivityIn, user: dict = Depends(get_current_user)):
    """Telas abertas pelo teste (o painel Master mostra a linha do tempo)."""
    if user.get("trial"):
        await gb_activity(user, "tela", " ".join(data.detail.split())[:120])
    return {"ok": True}


class GbRequestIn(BaseModel):
    feature: Optional[str] = None
    message: str = ""


@api.post("/gb/requests")
async def gb_request_create(data: GbRequestIn, background: BackgroundTasks, user: dict = Depends(get_current_user)):
    full = await db.users.find_one({"id": user["id"]}, {"_id": 0, "trial": 1, "phone": 1})
    trial = (full or {}).get("trial")
    if not trial: raise HTTPException(403, "Só contas de teste fazem pedidos por aqui")
    feat = data.feature if data.feature in GB_FEATURE_LABELS else None
    msg = " ".join((data.message or "").split())[:800]
    if not feat and len(msg) < 3: raise HTTPException(400, "Escreva o que você precisa")
    if await db.gb_requests.count_documents({"user_id": user["id"], "status": "pendente"}) >= 10:
        raise HTTPException(429, "Você já tem 10 pedidos aguardando. Aguarde a resposta.")
    doc = {"id": str(uuid.uuid4()), "at": now_iso(), "user_id": user["id"], "email": user["email"], "name": user["name"],
           "shop_name": trial.get("shop_name"), "feature": feat, "feature_label": GB_FEATURE_LABELS.get(feat) if feat else None,
           "message": msg, "status": "pendente"}
    await db.gb_requests.insert_one(dict(doc))
    await gb_activity(user, "pedido", f"Pediu: {doc['feature_label'] or msg[:80]}")
    painel = f"{_gb_main_site()}/admin?aba=gbmaster" if _gb_main_site() else ""
    html = _gb_email_box("Novo pedido de um teste", [
        ("Barbearia", trial.get("shop_name") or "-"), ("Nome", user["name"]), ("E-mail", user["email"]),
        ("WhatsApp", (full or {}).get("phone") or "-"), ("Recurso", doc["feature_label"] or "-"), ("Mensagem", msg or "-")],
        ("Responder no painel Master", painel) if painel else None)
    background.add_task(_gb_alert, f"Pedido de {trial.get('shop_name') or user['email']}: {doc['feature_label'] or 'mensagem'}", html, "gb_pedido")
    return doc


async def require_gb_super(user: dict = Depends(get_current_user)) -> dict:
    if not gb_is_super(user): raise HTTPException(403, "Acesso restrito ao Master GestorBarber")
    return user


@api.get("/gb/master/trials")
async def gb_master_trials(master: dict = Depends(require_gb_super)):
    users = await db.users.find({"trial": {"$exists": True}}, {"_id": 0, "password_hash": 0}).sort("created_at", -1).to_list(2000)
    pend = {}
    async for r in db.gb_requests.find({"status": "pendente"}, {"_id": 0, "user_id": 1}):
        pend[r["user_id"]] = pend.get(r["user_id"], 0) + 1
    out = []
    for u in users:
        t = u["trial"]
        n_act = await db.gb_activity.count_documents({"user_id": u["id"]})
        out.append({"id": u["id"], "name": u.get("name"), "email": u.get("email"), "phone": u.get("phone"), "cpf": t.get("cpf"),
                    "created_at": u.get("created_at"), "last_seen": t.get("last_seen"), "city": t.get("city"),
                    "atividades": n_act, "pedidos_pendentes": pend.get(u["id"], 0), **_trial_public(t)})
    resumo = {"total": len(out), "ativos": sum(1 for o in out if o["status"] == "ativo"),
              "pedidos_pendentes": sum(pend.values()),
              "por_plano": {t: sum(1 for o in out if o["plan"] == t) for t in GB_TIERS}}
    return {"trials": out, "resumo": resumo, "email_ok": T.EMAIL_ENABLED, "alert_email": GB_ALERT_EMAIL,
            "mp_ok": bool(MP_ACCESS_TOKEN),
            "feature_labels": GB_FEATURE_LABELS, "plans": {t: sorted(GB_FEATURES[t]) for t in GB_TIERS}}


@api.get("/gb/master/activity")
async def gb_master_activity(user_id: Optional[str] = None, limit: int = 200, master: dict = Depends(require_gb_super)):
    q = {"user_id": user_id} if user_id else {"user_id": {"$ne": None}}
    return await db.gb_activity.find(q, {"_id": 0}).sort("at", -1).to_list(max(1, min(limit, 1000)))


@api.get("/gb/master/requests")
async def gb_master_requests(master: dict = Depends(require_gb_super)):
    return await db.gb_requests.find({}, {"_id": 0}).sort("at", -1).to_list(1000)


class GbTrialUpdateIn(BaseModel):
    plan: Optional[str] = None
    extra_features: Optional[List[str]] = None
    status: Optional[str] = None
    extend_days: Optional[int] = None


@api.delete("/gb/master/trials/{uid}")
async def gb_master_delete_trial(uid: str, confirmar: str = "", master: dict = Depends(require_gb_super)):
    """Exclui de vez um cliente em teste: conta, barbearia de teste (banco inteiro), pedidos e atividades.
    Quem já assinou não sai por aqui (bloqueie a barbearia). Pagamentos ficam guardados como registro financeiro."""
    u = await platform_db.users.find_one({"id": uid}, {"_id": 0, "email": 1, "trial": 1, "name": 1})
    if not u or not u.get("trial"): raise HTTPException(404, "Conta de teste não encontrada")
    if (confirmar or "").strip().lower() != (u.get("email") or "").lower():
        raise HTTPException(400, "Para excluir, digite o e-mail do cliente")
    t = u["trial"]
    regs = await platform_db.gb_shops.find({"owner_user_id": uid, "deleted": {"$ne": True}}, {"_id": 0}).to_list(10)
    if t.get("shop_slug") or any(r.get("status") != "teste" for r in regs):
        raise HTTPException(400, "Esse cliente já assinou e tem barbearia no ar. Use Bloquear na barbearia.")
    if (t.get("recorrente") or {}).get("status") == "authorized":
        raise HTTPException(400, "Cancele antes a cobrança automática no cartão desse cliente.")
    apagados = []
    for reg in regs:
        cli = trial_client if reg.get("cluster") == "teste" else client
        await cli.drop_database(reg["db_name"])
        await platform_db.gb_shops.delete_one({"slug": reg["slug"]})
        await platform_db.gb_shop_aliases.delete_many({"to": reg["slug"]})
        _SHOPS.pop(reg["slug"], None)
        apagados.append(reg["db_name"])
    r1 = await platform_db.gb_requests.delete_many({"user_id": uid})
    r2 = await platform_db.gb_activity.delete_many({"user_id": uid})
    await platform_db.users.delete_one({"id": uid})
    _GB_USER_CACHE.pop(uid, None)
    logger.info(f"Master {master.get('email')} excluiu o teste {u.get('email')} (bancos: {apagados})")
    return {"ok": True, "email": u.get("email"), "bancos_apagados": apagados,
            "pedidos": r1.deleted_count, "atividades": r2.deleted_count}


@api.put("/gb/master/trials/{uid}")
async def gb_master_trial_update(uid: str, data: GbTrialUpdateIn, master: dict = Depends(require_gb_super)):
    u = await db.users.find_one({"id": uid, "trial": {"$exists": True}}, {"_id": 0, "trial": 1, "email": 1, "name": 1})
    if not u: raise HTTPException(404, "Teste não encontrado")
    t = dict(u["trial"]); feito = []
    if data.plan is not None:
        if data.plan not in GB_TIERS: raise HTTPException(400, "Plano inválido")
        t["plan"] = data.plan; feito.append(f"plano {GB_TIER_NAMES[data.plan]}")
    if data.extra_features is not None:
        t["extra_features"] = sorted({f for f in data.extra_features if f in GB_FEATURE_LABELS})
        feito.append("recursos liberados: " + (", ".join(GB_FEATURE_LABELS[f] for f in t["extra_features"]) or "nenhum"))
    if data.extend_days:
        if not 1 <= data.extend_days <= 365: raise HTTPException(400, "Prorrogue de 1 a 365 dias")
        try:
            base = max(datetime.fromisoformat(t["expires_at"]), datetime.now(timezone.utc))
        except Exception:
            base = datetime.now(timezone.utc)
        t["expires_at"] = (base + timedelta(days=data.extend_days)).isoformat(); t["status"] = "ativo"
        feito.append(f"+{data.extend_days} dias")
    if data.status is not None:
        if data.status not in ("ativo", "bloqueado"): raise HTTPException(400, "Status inválido")
        t["status"] = data.status; feito.append("bloqueado" if data.status == "bloqueado" else "reativado")
    await db.users.update_one({"id": uid}, {"$set": {"trial": t}})
    _GB_USER_CACHE.pop(uid, None)
    await gb_activity({"id": uid, "email": u["email"]}, "master", "Master: " + "; ".join(feito), {"by": master["email"]})
    return {"ok": True, **_trial_public(t)}


async def _gb_send_owner_charge(u: dict) -> dict:
    """E-mail de cobrança para o DONO da barbearia (cliente do GestorBarber), conforme a situação do teste/mensalidade."""
    t = u.get("trial") or {}
    st = _trial_state(t)
    tier = t.get("paid_plan") or t.get("plan")
    if tier not in GB_TIERS_PUBLIC: tier = "essential"
    preco = f"{_brl(GB_PRICES[tier])} por mês"
    fmt = lambda iso: datetime.fromisoformat(iso).astimezone(_TZ).strftime("%d/%m/%Y")
    loja = t.get("shop_name") or "sua barbearia"
    if st["status"] == "assinante":
        venc = fmt(t["paid_until"])
        assunto, titulo = f"GestorBarber: sua mensalidade vence em {venc}", "Lembrete da sua mensalidade"
        linhas = [("Barbearia", loja), ("Plano", GB_TIER_NAMES[tier]), ("Valor", preco), ("Vencimento", venc)]
        nota = "Pague antes do vencimento para o sistema continuar funcionando sem interrupção. Se já pagou, desconsidere."
    elif st["status"] == "ativo":
        dias = st["dias_restantes"]
        assunto = f"GestorBarber: seu teste grátis termina em {dias} {'dia' if dias == 1 else 'dias'}"
        titulo = "Seu teste grátis está acabando"
        linhas = [("Barbearia", loja), ("Plano em teste", GB_TIER_NAMES[tier]), ("Valor", preco), ("Dias restantes", dias)]
        nota = "Para continuar usando sem perder nada do que você cadastrou, entre no painel e clique em Contratar."
    elif t.get("paid_until"):
        assunto, titulo = "GestorBarber: mensalidade em aberto", "Não identificamos o pagamento da sua mensalidade"
        linhas = [("Barbearia", loja), ("Plano", GB_TIER_NAMES[tier]), ("Valor", preco), ("Venceu em", fmt(t["paid_until"]))]
        nota = "Seu acesso está pausado. Entre com seu e-mail e senha e pague pelo Pix, cartão ou boleto para voltar a usar na hora."
    else:
        assunto, titulo = "GestorBarber: seu teste grátis terminou", "Seu teste grátis terminou"
        linhas = [("Barbearia", loja), ("Plano", GB_TIER_NAMES[tier]), ("Valor", preco)]
        nota = "Tudo o que você cadastrou continua salvo. Entre com seu e-mail e senha e contrate para continuar usando."
    botao = ("Abrir o GestorBarber e pagar", f"{_gb_trial_site()}/login") if _gb_trial_site().startswith("https://") else None
    html = _gb_email_box(titulo, linhas, botao, nota)
    if not T.EMAIL_ENABLED: raise HTTPException(400, "E-mail de envio não configurado. Preencha em Marca e regras > E-mail de envio (SMTP).")
    try:
        mid = await send_email(to=u["email"], subject=assunto, html=html, kind="gb_cobranca")
    except Exception as e:
        logger.error(f"cobrança GestorBarber {u.get('email')}: {e}")
        mid = None
    if not mid: raise HTTPException(400, "O provedor de e-mail recusou o envio. Confira o e-mail de envio e o domínio no Resend.")
    return {"ok": True, "to": u["email"], "situacao": st["status"], "assunto": assunto}


@api.post("/gb/master/trials/{uid}/charge-email")
async def gb_master_charge_email(uid: str, master: dict = Depends(require_gb_super)):
    """Master GestorBarber: envia o e-mail de cobrança para o dono da barbearia (teste acabando, encerrado ou mensalidade)."""
    u = await db.users.find_one({"id": uid, "trial": {"$exists": True}}, {"_id": 0, "id": 1, "email": 1, "name": 1, "trial": 1})
    if not u: raise HTTPException(404, "Conta não encontrada")
    res = await _gb_send_owner_charge(u)
    await gb_activity({"id": uid, "email": u["email"]}, "master", f"Master: e-mail de cobrança enviado ({res['assunto']})", {"by": master["email"]})
    return res


class GbRequestAnswerIn(BaseModel):
    status: str
    reply: Optional[str] = ""
    liberar: bool = True


@api.put("/gb/master/requests/{rid}")
async def gb_master_request_answer(rid: str, data: GbRequestAnswerIn, background: BackgroundTasks,
                                   master: dict = Depends(require_gb_super)):
    r = await db.gb_requests.find_one({"id": rid}, {"_id": 0})
    if not r: raise HTTPException(404, "Pedido não encontrado")
    if data.status not in ("atendido", "recusado"): raise HTTPException(400, "Status inválido")
    reply = " ".join((data.reply or "").split())[:800]
    await db.gb_requests.update_one({"id": rid}, {"$set": {"status": data.status, "reply": reply,
                                                            "answered_at": now_iso(), "answered_by": master["email"]}})
    if data.status == "atendido" and data.liberar and r.get("feature"):
        await db.users.update_one({"id": r["user_id"]}, {"$addToSet": {"trial.extra_features": r["feature"]}})
        _GB_USER_CACHE.pop(r["user_id"], None)
    await gb_activity({"id": r["user_id"], "email": r["email"]}, "master",
                      f"Master {'atendeu' if data.status == 'atendido' else 'recusou'}: {r.get('feature_label') or r.get('message', '')[:60]}",
                      {"by": master["email"]})
    titulo = "Seu pedido foi atendido" if data.status == "atendido" else "Resposta ao seu pedido"
    linhas = [("Pedido", r.get("feature_label") or r.get("message") or "-")]
    if data.status == "atendido" and r.get("feature") and data.liberar: linhas.append(("Liberado", "já disponível no seu painel"))
    if reply: linhas.append(("Resposta", reply))
    site = f"{_gb_trial_site()}/admin" if _gb_trial_site() else ""
    background.add_task(send_email, to=r["email"], subject=f"GestorBarber: {titulo.lower()}",
                        html=_gb_email_box(titulo, linhas, ("Abrir meu painel", site) if site else None), kind="gb_resposta")
    return {"ok": True}



# ---------------- GestorBarber: mensalidade pelo Mercado Pago ----------------
# O dono que está testando clica em Contratar, paga no checkout do Mercado Pago (Pix, cartão ou boleto)
# e o dinheiro cai na conta Mercado Pago do GestorBarber (MP_ACCESS_TOKEN). Cada pagamento aprovado
# libera 1 mês (pago_ate), vira "assinante" e avisa o Master por e-mail.
MP_ACCESS_TOKEN = (os.environ.get("MP_ACCESS_TOKEN") or "").strip()
MP_API = "https://api.mercadopago.com"


class GbCheckoutIn(BaseModel):
    plan: Optional[str] = None
    meses: int = 1


@api.post("/gb/checkout")
async def gb_checkout(data: GbCheckoutIn, user: dict = Depends(get_current_user)):
    full = await db.users.find_one({"id": user["id"]}, {"_id": 0, "trial": 1, "phone": 1})
    trial = (full or {}).get("trial")
    if not trial: raise HTTPException(403, "Só contas do GestorBarber contratam por aqui")
    if not MP_ACCESS_TOKEN: raise HTTPException(503, "Pagamento online ainda não configurado. Fale com a gente no WhatsApp.")
    plan = data.plan if data.plan in GB_TIERS_PUBLIC else (trial.get("plan") if trial.get("plan") in GB_TIERS_PUBLIC else "essential")
    meses = data.meses if data.meses in (1, 3, 6, 12) else 1
    total = round(GB_PRICES[plan] * meses, 2)
    base = T.SITE_URL or ""
    pref = {
        "items": [{"id": f"gestorbarber-{plan}", "title": f"GestorBarber {GB_TIER_NAMES[plan]} · {meses} {'mês' if meses == 1 else 'meses'}",
                   "description": f"Sistema de gestão para barbearias · {trial.get('shop_name') or ''}"[:250],
                   "quantity": 1, "currency_id": "BRL", "unit_price": float(total)}],
        "payer": {"name": user["name"], "email": user["email"]},
        "external_reference": f"gb:{user['id']}:{plan}:{meses}",
        "statement_descriptor": "GESTORBARBER",
        "metadata": {"gb_user": user["id"], "plan": plan, "meses": meses},
    }
    if base.startswith("https://"):
        pref["back_urls"] = {s: f"{base}/admin?pagamento={s}" for s in ("success", "pending", "failure")}
        pref["auto_return"] = "approved"
        pref["notification_url"] = f"{_PLATFORM.SITE_URL or base}/api/gb/mp/webhook"   # aviso do pagamento vai sempre para a plataforma
    async with httpx.AsyncClient(timeout=30) as c:
        r = await c.post(f"{MP_API}/checkout/preferences", json=pref,
                         headers={"Authorization": f"Bearer {MP_ACCESS_TOKEN}", "X-Idempotency-Key": str(uuid.uuid4())})
    if r.status_code >= 300:
        logger.error(f"Mercado Pago preferência: {r.status_code} {r.text[:300]}")
        raise HTTPException(502, "Não foi possível abrir o pagamento agora. Tente de novo em instantes.")
    pj = r.json()
    await gb_activity(user, "checkout", f"Abriu o pagamento do plano {GB_TIER_NAMES[plan]} ({meses} {'mês' if meses == 1 else 'meses'}, R$ {total})")
    return {"url": pj.get("init_point"), "id": pj.get("id"), "total": total, "plan": plan, "meses": meses}


async def _gb_mp_apply_payment(pid: str, ref_padrao: str = "") -> dict:
    """Busca o pagamento no Mercado Pago (fonte da verdade) e aplica se aprovado. Idempotente.
    Referências: gb:<uid>:<plano>:<meses> (avulso) ou gbsub:<uid>:<plano> (cobrança automática mensal)."""
    async with httpx.AsyncClient(timeout=30) as c:
        r = await c.get(f"{MP_API}/v1/payments/{pid}", headers={"Authorization": f"Bearer {MP_ACCESS_TOKEN}"})
    if r.status_code >= 300: return {"ok": False, "motivo": f"MP {r.status_code}"}
    p = r.json()
    ref = str(p.get("external_reference") or ref_padrao or "")
    recorrente = ref.startswith("gbsub:")
    if not (ref.startswith("gb:") or recorrente): return {"ok": True, "ignorado": "não é do GestorBarber"}
    try:
        if recorrente:
            _, uid, plan = ref.split(":"); meses = 1
        else:
            _, uid, plan, meses = ref.split(":")
            meses = int(meses)
    except Exception:
        return {"ok": False, "motivo": "referência inválida"}
    status = p.get("status")
    if plan == "teste_master": meses = 0
    doc = {"id": str(p.get("id")), "user_id": uid, "plan": plan, "meses": meses, "status": status,
           "status_detail": p.get("status_detail"), "valor": p.get("transaction_amount"),
           "liquido": (p.get("transaction_details") or {}).get("net_received_amount"),
           "metodo": p.get("payment_type_id"), "at": p.get("date_approved") or p.get("date_created"), "updated_at": now_iso(),
           "recorrente": recorrente}
    prev = await db.gb_payments.find_one({"id": doc["id"]}, {"_id": 0, "status": 1, "aplicado": 1})
    await db.gb_payments.update_one({"id": doc["id"]}, {"$set": doc}, upsert=True)
    if status != "approved" or (prev or {}).get("aplicado"): return {"ok": True, "status": status}
    if plan == "teste_master":   # pagamento de teste do Master: só confirma o caminho, não mexe em plano
        await db.gb_payments.update_one({"id": doc["id"]}, {"$set": {"aplicado": True, "teste": True}})
        await _gb_alert(f"Teste de pagamento aprovado: R$ {doc['valor']}", _gb_email_box(
            "Mercado Pago funcionando", [("Valor", f"R$ {doc['valor']}"), ("Forma", doc["metodo"] or "-"),
                                         ("Líquido", f"R$ {doc['liquido']}" if doc.get("liquido") is not None else "-"),
                                         ("ID do pagamento", doc["id"])],
            nota="O pagamento chegou, foi confirmado na API do Mercado Pago e registrado. Os clientes já podem contratar."), "gb_pagamento")
        return {"ok": True, "status": status, "teste": True}
    u = await db.users.find_one({"id": uid}, {"_id": 0, "trial": 1, "email": 1, "name": 1, "phone": 1})
    if not u or not u.get("trial"): return {"ok": False, "motivo": "conta não encontrada"}
    t = dict(u["trial"])
    try:
        base = max(datetime.fromisoformat(t.get("paid_until")), datetime.now(timezone.utc))
    except Exception:
        base = datetime.now(timezone.utc)
    t["paid_until"] = (base + timedelta(days=30 * meses)).isoformat()
    t["paid_plan"] = plan if plan in GB_TIERS else t.get("plan")
    t["plan"] = t["paid_plan"]
    if t.get("status") == "bloqueado": t["status"] = "ativo"
    await db.users.update_one({"id": uid}, {"$set": {"trial": t}})
    await db.gb_payments.update_one({"id": doc["id"]}, {"$set": {"aplicado": True}})
    _GB_USER_CACHE.pop(uid, None)
    await _gb_shop_after_payment(uid)
    nome_plano = GB_TIER_NAMES.get(plan, plan)
    await gb_activity({"id": uid, "email": u["email"]}, "pagamento", f"Pagou R$ {doc['valor']} · {nome_plano} · {meses} {'mês' if meses == 1 else 'meses'} ({doc['metodo']}{' · cobrança automática' if recorrente else ''})")
    ate = datetime.fromisoformat(t["paid_until"]).astimezone(_TZ).strftime("%d/%m/%Y")
    painel = f"{_gb_main_site()}/admin?aba=gbmaster" if _gb_main_site() else ""
    await _gb_alert(f"Pagamento aprovado: {t.get('shop_name') or u['email']} · R$ {doc['valor']}", _gb_email_box(
        "Novo cliente pagante no GestorBarber", [
            ("Barbearia", t.get("shop_name") or "-"), ("Nome", u.get("name")), ("E-mail", u["email"]), ("WhatsApp", u.get("phone") or "-"),
            ("Plano", f"{nome_plano} · {meses} {'mês' if meses == 1 else 'meses'}"), ("Valor", f"R$ {doc['valor']}"),
            ("Forma", doc["metodo"] or "-"), ("Pago até", ate)],
        ("Abrir painel Master", painel) if painel else None,
        "Na 1ª mensalidade a barbearia própria é criada sozinha (você recebe outro e-mail com o endereço)."), "gb_pagamento")
    try:
        await send_email(to=u["email"], subject="GestorBarber: pagamento confirmado", kind="gb_pagamento_cliente",
                         html=_gb_email_box("Pagamento confirmado. Bem-vindo ao GestorBarber!", [
                             ("Plano", nome_plano), ("Valor", f"R$ {doc['valor']}"), ("Válido até", ate)],
                             ("Abrir meu painel", f"{_gb_trial_site()}/admin") if _gb_trial_site().startswith("https://") else None,
                             "Na primeira mensalidade, o sistema exclusivo da sua barbearia (endereço, banco de dados e TV só seus) é criado na hora: o endereço e o acesso chegam em outro e-mail."))
    except Exception as e:
        logger.warning(f"email pagamento cliente: {e}")
    return {"ok": True, "status": status, "aplicado": True}


@api.post("/gb/mp/webhook")
async def gb_mp_webhook(request: Request):
    """Aviso do Mercado Pago. Não confiamos no corpo: consultamos o pagamento na API com o nosso token."""
    if not MP_ACCESS_TOKEN: return {"ok": False}
    try:
        body = await request.json()
    except Exception:
        body = {}
    q = request.query_params
    tipo = body.get("type") or body.get("topic") or q.get("type") or q.get("topic")
    pid = str((body.get("data") or {}).get("id") or q.get("data.id") or q.get("id") or "")
    try:
        if tipo in ("subscription_preapproval", "preapproval") and pid:
            return await _gb_mp_sync_preapproval(pid)
        if tipo in ("subscription_authorized_payment", "authorized_payment") and pid:
            return await _gb_mp_authorized_payment(pid)
    except Exception as e:
        logger.error(f"Webhook Mercado Pago assinatura {tipo} {pid}: {e}")
        raise HTTPException(500, "erro ao processar")
    if tipo != "payment" or not pid.isdigit(): return {"ok": True}
    try:
        return await _gb_mp_apply_payment(pid)
    except Exception as e:
        logger.error(f"Webhook Mercado Pago {pid}: {e}")
        raise HTTPException(500, "erro ao processar")


@api.post("/gb/mp/confirm")
async def gb_mp_confirm(payment_id: str, user: dict = Depends(get_current_user)):
    """Volta do checkout: confirma na hora (caso o aviso do Mercado Pago atrase)."""
    if not MP_ACCESS_TOKEN or not payment_id.isdigit(): return {"ok": False}
    p = await db.gb_payments.find_one({"id": payment_id}, {"_id": 0, "user_id": 1})
    res = await _gb_mp_apply_payment(payment_id)
    if p and p.get("user_id") != user["id"]: return {"ok": False}
    return res


@api.post("/gb/master/test-payment")
async def gb_master_test_payment(master: dict = Depends(require_gb_super)):
    """Link de R$ 1 para o Master conferir o Mercado Pago em produção."""
    if not MP_ACCESS_TOKEN: raise HTTPException(503, "Coloque o MP_ACCESS_TOKEN no servidor primeiro")
    base = T.SITE_URL or ""
    pref = {"items": [{"id": "gestorbarber-teste", "title": "GestorBarber · teste de pagamento", "quantity": 1,
                       "currency_id": "BRL", "unit_price": 1.0}],
            "external_reference": f"gb:{master['id']}:teste_master:0", "statement_descriptor": "GESTORBARBER"}
    if base.startswith("https://"):
        pref["back_urls"] = {s: f"{base}/admin?aba=gbmaster&pagamento={s}" for s in ("success", "pending", "failure")}
        pref["auto_return"] = "approved"
        pref["notification_url"] = f"{_PLATFORM.SITE_URL or base}/api/gb/mp/webhook"   # aviso do pagamento vai sempre para a plataforma
    async with httpx.AsyncClient(timeout=30) as c:
        r = await c.post(f"{MP_API}/checkout/preferences", json=pref,
                         headers={"Authorization": f"Bearer {MP_ACCESS_TOKEN}", "X-Idempotency-Key": str(uuid.uuid4())})
    if r.status_code >= 300:
        logger.error(f"Mercado Pago teste: {r.status_code} {r.text[:300]}")
        raise HTTPException(502, f"Mercado Pago recusou ({r.status_code}). Confira o MP_ACCESS_TOKEN.")
    return {"url": r.json().get("init_point")}


@api.get("/gb/master/payments")
async def gb_master_payments(master: dict = Depends(require_gb_super)):
    return await db.gb_payments.find({}, {"_id": 0}).sort("updated_at", -1).to_list(1000)


# ---------------- GestorBarber: acesso barrado sem pagamento e troca de plano no teste ----------------
async def _gb_pagamento_pendente(uid: str) -> bool:
    desde = (datetime.now(timezone.utc) - timedelta(days=7)).isoformat()
    return bool(await db.gb_payments.find_one({"user_id": uid, "status": {"$in": ["pending", "in_process", "authorized"]},
                                               "updated_at": {"$gte": desde}}, {"_id": 1}))


async def _gb_login_block(user: dict) -> Optional[dict]:
    """Teste encerrado ou mensalidade vencida/não reconhecida: não entra. Bloqueado pelo Master: só suporte."""
    t = user.get("trial") or {}
    st = _trial_state(t)["status"]
    if st in ("ativo", "assinante"): return None
    pendente = await _gb_pagamento_pendente(user["id"])
    if st == "bloqueado":
        msg, pode_pagar = "Seu acesso ao GestorBarber está suspenso. Fale com o suporte para regularizar.", False
    elif pendente:
        msg, pode_pagar = "Recebemos seu pagamento e ele está em análise no Mercado Pago. Assim que for aprovado, seu acesso volta sozinho.", False
    elif t.get("paid_until"):
        msg, pode_pagar = "Não identificamos o pagamento da sua mensalidade. Pague para voltar a usar o sistema.", True
    else:
        msg, pode_pagar = "Seu período de teste terminou. Contrate um plano para continuar usando o sistema.", True
    pay = jwt.encode({"sub": user["id"], "type": "gb_pay", "exp": datetime.now(timezone.utc) + timedelta(hours=2)},
                     T.JWT_KEY, algorithm=JWT_ALGORITHM) if pode_pagar and MP_ACCESS_TOKEN else None
    tier = t.get("paid_plan") or t.get("plan")
    if tier not in GB_TIERS_PUBLIC: tier = "essential"
    return {"motivo": st if not pendente else "pagamento_em_analise", "mensagem": msg, "pode_pagar": bool(pay),
            "pay_token": pay, "plan": tier if tier in GB_TIERS else "essential", "nome": user.get("name"),
            "shop_name": t.get("shop_name"), "suporte_whatsapp": GB_SUPORTE_WHATSAPP, "pendente": pendente,
            "email": user.get("email")}


class GbBlockedCheckoutIn(BaseModel):
    pay_token: str
    plan: Optional[str] = None
    meses: int = 1


@api.post("/gb/checkout/blocked")
async def gb_checkout_blocked(data: GbBlockedCheckoutIn):
    """Pagamento a partir da tela de acesso barrado (sem entrar no sistema)."""
    try:
        payload = jwt.decode(data.pay_token, T.JWT_KEY, algorithms=[JWT_ALGORITHM])
        if payload.get("type") != "gb_pay": raise ValueError()
    except Exception:
        raise HTTPException(401, "Link de pagamento expirado. Entre de novo para gerar outro.")
    u = await db.users.find_one({"id": payload["sub"]}, {"_id": 0, "password_hash": 0})
    if not u or not u.get("trial"): raise HTTPException(404, "Conta não encontrada")
    return await gb_checkout(GbCheckoutIn(plan=data.plan, meses=data.meses), user=u)


class GbPlanChangeIn(BaseModel):
    plan: str


@api.put("/gb/plan")
async def gb_change_plan(data: GbPlanChangeIn, user: dict = Depends(get_current_user)):
    """Durante o teste o dono pode trocar de plano quantas vezes quiser."""
    full = await db.users.find_one({"id": user["id"]}, {"_id": 0, "trial": 1})
    t = (full or {}).get("trial")
    if not t: raise HTTPException(403, "Só contas de teste")
    if _trial_state(t)["status"] != "ativo": raise HTTPException(400, "A troca de plano é feita durante o teste")
    if data.plan not in GB_TIERS_PUBLIC: raise HTTPException(400, "Plano inválido")
    if data.plan == t.get("plan"): return {"ok": True, **_trial_public(t)}
    antes = GB_TIER_NAMES.get(t.get("plan"), t.get("plan"))
    await db.users.update_one({"id": user["id"]}, {"$set": {"trial.plan": data.plan}})
    _GB_USER_CACHE.pop(user["id"], None)
    t["plan"] = data.plan
    await gb_activity(user, "plano", f"Trocou o plano de {antes} para {GB_TIER_NAMES[data.plan]}")
    return {"ok": True, **_trial_public(t)}


# ---------------- GestorBarber: "Marca e regras" de cada teste ----------------
_GB_TRIAL_BRAND_KEYS = ("name", "slogan", "about", "logo", "hero_image", "about_image", "accent", "accent2", "font_display", "font_body",
                        "whatsapp", "instagram", "city", "hours")


def _gb_trial_tenant_overlay(out: dict, trial: dict) -> dict:
    """Aplica a personalização do teste por cima da demo (só para ele)."""
    ov = trial.get("tenant") or {}
    for k in _GB_TRIAL_BRAND_KEYS:
        if k in ov: out[k] = ov[k]
    if ov.get("rules"): out["rules"] = {**out.get("rules", {}), **ov["rules"]}
    if ov.get("units"):   # só renomeia as unidades existentes (os ids da agenda continuam os mesmos)
        nomes = {u["id"]: u for u in ov["units"]}
        out["units"] = [{**u, **{k: nomes[u["id"]][k] for k in ("name", "address", "phone") if u["id"] in nomes}} for u in out.get("units", [])]
    if "pix" in out or "pix" in ov: out["pix"] = ov.get("pix") or {"key": "", "merchant": "", "city": ""}
    return out


async def _gb_trial_tenant_put(data: "TenantIn", user: dict) -> dict:
    full = await db.users.find_one({"id": user["id"]}, {"_id": 0, "trial": 1})
    trial = (full or {}).get("trial") or {}
    ov = dict(trial.get("tenant") or {})
    for k in ("name", "slogan", "about", "whatsapp", "instagram", "city", "hours"):
        v = getattr(data, k)
        if v is not None: ov[k] = " ".join(v.split())[:600 if k == "about" else 120]
    if "name" in ov and len(ov["name"]) < 2: raise HTTPException(400, "Informe o nome da barbearia")
    if data.logo is not None: ov["logo"] = _img_ok(data.logo, "Logo")
    if data.hero_image is not None: ov["hero_image"] = _img_ok(data.hero_image, "Foto de capa")
    if data.about_image is not None: ov["about_image"] = _img_ok(data.about_image, "Foto da barbearia")
    if data.accent is not None:
        if not re.fullmatch(r"#[0-9a-fA-F]{6}", data.accent.strip()): raise HTTPException(400, "Cor inválida (use #RRGGBB)")
        ov["accent"] = data.accent.strip().upper()
    _tenant_estilo(data, ov)
    if data.rules is not None:
        rules = {**TENANT_RULES_DEFAULT, **(ov.get("rules") or {})}
        for k, v in data.rules.items():
            if k not in TENANT_RULES_RANGE: continue
            lo, hi = TENANT_RULES_RANGE[k]
            if not lo <= float(v) <= hi: raise HTTPException(400, f"Valor fora do limite em {k} ({lo} a {hi})")
            rules[k] = int(v) if isinstance(TENANT_RULES_DEFAULT[k], int) else float(v)
        ov["rules"] = rules
    if data.units is not None:
        ids = {u.id for u in T.UNITS}
        ov["units"] = [{"id": u.id, "name": " ".join((u.name or "").split())[:80] or T.UNIT_INDEX[u.id].name,
                        "address": " ".join((u.address or "").split())[:160], "phone": " ".join((u.phone or "").split())[:30]}
                       for u in data.units if u.id in ids]
    if data.pix is not None:
        ov["pix"] = {k: (data.pix.get(k) or "").strip()[:77] for k in ("key", "merchant", "city")}
    await db.users.update_one({"id": user["id"]}, {"$set": {"trial.tenant": ov}})
    _GB_USER_CACHE.pop(user["id"], None)
    await gb_activity(user, "acao", "Personalizou a marca e as regras")
    trial["tenant"] = ov
    out = _gb_trial_tenant_overlay(_tenant_public(), trial)
    tier = trial.get("plan") if trial.get("plan") in GB_TIERS else "essential"
    out.update({"plan_tier": tier, "plan_name": GB_TIER_NAMES[tier], "features": sorted(_trial_features(trial)),
                "limits": GB_LIMITS[tier], "trial": _trial_public(trial), "demo_signup": T.GB_DEMO})
    out.setdefault("pix", {"key": "", "merchant": "", "city": ""})
    return out


# ---------------- E-mail de envio (SMTP) configurado pelo painel ----------------
# O dono preenche servidor, porta, e-mail e senha em Painel > Marca e regras. Vale por cima das variáveis
# SMTP_* do servidor. A senha fica criptografada no banco e nunca volta para a tela.
_SMTP_ENV = {"host": T.SMTP_HOST, "port": T.SMTP_PORT, "user": T.SMTP_USER, "password": T.SMTP_PASSWORD, "from": T.SMTP_FROM,
             "reply_to": T.EMAIL_REPLY_TO}
T.SMTP_SOURCE = "servidor" if T.SMTP_HOST else "nenhum"


def _smtp_env() -> dict:
    """E-mail do servidor (variáveis SMTP_*) vale só para a plataforma; cada barbearia usa o que configurar no painel."""
    if _cur().PLATFORM: return _SMTP_ENV
    return {"host": "", "port": 587, "user": "", "password": "", "from": "", "reply_to": ""}


def _smtp_cipher():
    import base64, hashlib
    from cryptography.fernet import Fernet
    return Fernet(base64.urlsafe_b64encode(hashlib.sha256(("smtp:" + JWT_SECRET).encode()).digest()))


def _apply_smtp(cfg: Optional[dict]):
    """Aplica a configuração do painel (ou volta para a do servidor)."""
    pass  # (config por barbearia: T.*)
    if cfg and cfg.get("host"):
        try:
            pwd = _smtp_cipher().decrypt(cfg["password_enc"].encode()).decode() if cfg.get("password_enc") else ""
        except Exception:
            pwd = ""
            logger.error("Senha SMTP do painel não pôde ser lida (JWT_SECRET mudou?). Salve de novo no painel.")
        T.SMTP_HOST, T.SMTP_PORT, T.SMTP_USER, T.SMTP_PASSWORD = cfg["host"], int(cfg.get("port") or 587), cfg.get("user") or "", pwd
        T.SMTP_FROM = cfg.get("from_email") or T.SMTP_USER
        T.EMAIL_REPLY_TO = cfg.get("reply_to") or _smtp_env()["reply_to"]
        T.SMTP_SOURCE = "painel"
    else:
        env = _smtp_env()
        T.SMTP_HOST, T.SMTP_PORT, T.SMTP_USER = env["host"], env["port"], env["user"]
        T.SMTP_PASSWORD, T.SMTP_FROM, T.EMAIL_REPLY_TO = env["password"], env["from"], env["reply_to"]
        T.SMTP_SOURCE = "servidor" if T.SMTP_HOST else "nenhum"
    T.EMAIL_ENABLED = bool(T.SMTP_HOST or RESEND_API_KEY or EMAIL_KEY)


async def load_smtp():
    try:
        _apply_smtp(await db.settings.find_one({"id": "smtp"}, {"_id": 0}))
    except Exception as e:
        logger.error(f"load_smtp: {e}")



def _smtp_check(host: str, port: int, user: str, password: str):
    """Conecta e faz login para conferir antes de salvar."""
    import smtplib, ssl
    if port == 465:
        with smtplib.SMTP_SSL(host, port, timeout=20, context=ssl.create_default_context()) as c:
            if user: c.login(user, password)
    else:
        with smtplib.SMTP(host, port, timeout=20) as c:
            c.starttls(context=ssl.create_default_context())
            if user: c.login(user, password)


def _smtp_public() -> dict:
    return {"source": T.SMTP_SOURCE, "host": T.SMTP_HOST if T.SMTP_SOURCE == "painel" else ("" if T.SMTP_SOURCE == "nenhum" else T.SMTP_HOST),
            "port": T.SMTP_PORT, "user": T.SMTP_USER, "from_email": T.SMTP_FROM, "reply_to": T.EMAIL_REPLY_TO,
            "has_password": bool(T.SMTP_PASSWORD), "provider": email_provider(), "enabled": T.EMAIL_ENABLED}


@api.get("/admin/email/smtp")
async def smtp_get(master: dict = Depends(require_master)):
    return _smtp_public()


class SmtpIn(BaseModel):
    host: str
    port: int = 587
    user: str
    password: Optional[str] = ""
    from_email: Optional[str] = ""
    reply_to: Optional[str] = ""


@api.put("/admin/email/smtp")
async def smtp_put(data: SmtpIn, master: dict = Depends(require_master)):
    host = data.host.strip().lower()
    if not re.fullmatch(r"[a-z0-9.-]+\.[a-z]{2,}", host): raise HTTPException(400, "Servidor SMTP inválido (ex.: smtp.gmail.com)")
    if data.port not in (25, 465, 587, 2525): raise HTTPException(400, "Porta inválida. Use 587 (mais comum) ou 465.")
    user = data.user.strip()
    if not user: raise HTTPException(400, "Informe o usuário (normalmente o próprio e-mail)")
    cur = await db.settings.find_one({"id": "smtp"}, {"_id": 0}) or {}
    pwd = (data.password or "").replace(" ", "") if "gmail" in host else (data.password or "")
    if not pwd:
        if not cur.get("password_enc"): raise HTTPException(400, "Informe a senha (no Gmail, a senha de app de 16 letras)")
        try:
            pwd = _smtp_cipher().decrypt(cur["password_enc"].encode()).decode()
        except Exception:
            raise HTTPException(400, "Digite a senha de novo")
    from_email = (data.from_email or "").strip().lower() or (user if "@" in user else "")
    reply_to = (data.reply_to or "").strip().lower()
    for v, nome in ((from_email, "E-mail remetente"), (reply_to, "Responder para")):
        if v and not re.fullmatch(r"[^@\s]+@[^@\s]+\.[a-z]{2,}", v): raise HTTPException(400, f"{nome} inválido")
    import asyncio
    try:
        await asyncio.to_thread(_smtp_check, host, data.port, user, pwd)
    except Exception as e:
        msg = str(e)
        if "535" in msg or "Username and Password" in msg or "authentication" in msg.lower():
            dica = "Usuário ou senha recusados. No Gmail, use uma senha de app (myaccount.google.com/apppasswords), não a senha normal."
        elif "timed out" in msg.lower() or "Connection" in msg or "getaddrinfo" in msg or "Name or service" in msg:
            dica = "Não foi possível conectar ao servidor. Confira o endereço e a porta."
        else:
            dica = f"O servidor recusou: {msg[:160]}"
        raise HTTPException(400, dica)
    doc = {"id": "smtp", "host": host, "port": data.port, "user": user, "password_enc": _smtp_cipher().encrypt(pwd.encode()).decode(),
           "from_email": from_email, "reply_to": reply_to, "updated_at": now_iso(), "updated_by": master["email"]}
    await db.settings.update_one({"id": "smtp"}, {"$set": doc}, upsert=True)
    _apply_smtp(doc)
    logger.info(f"SMTP configurado pelo painel por {master['email']}: {host}:{data.port} {user}")
    return _smtp_public()


@api.delete("/admin/email/smtp")
async def smtp_delete(master: dict = Depends(require_master)):
    await db.settings.delete_one({"id": "smtp"})
    _apply_smtp(None)
    return _smtp_public()


# ---------------- GestorBarber: cobrança automática no cartão (Assinaturas do Mercado Pago) ----------------
# O dono cadastra o cartão uma vez; o Mercado Pago cobra todo mês e avisa o webhook (tópicos
# "Planos e assinaturas" no painel do Mercado Pago). Cada cobrança aprovada soma 30 dias, como o Pix avulso.
_GB_SUB_STATUS_PT = {"pending": "aguardando cartão", "authorized": "ativa", "paused": "pausada", "cancelled": "cancelada"}


async def _gb_mp(method: str, path: str, body: Optional[dict] = None) -> dict:
    async with httpx.AsyncClient(timeout=30) as c:
        r = await c.request(method, f"{MP_API}{path}", json=body,
                            headers={"Authorization": f"Bearer {MP_ACCESS_TOKEN}", "X-Idempotency-Key": str(uuid.uuid4())})
    if r.status_code >= 300:
        logger.error(f"Mercado Pago {method} {path}: {r.status_code} {r.text[:400]}")
        try:
            msg = (r.json() or {}).get("message") or ""
        except Exception:
            msg = ""
        raise HTTPException(502, "O Mercado Pago recusou a assinatura" + (f": {msg}" if msg else ". Tente de novo em instantes."))
    return r.json()


async def _gb_mp_sync_preapproval(pre_id: str) -> dict:
    """Atualiza a situação da cobrança automática do dono (ativa, pausada, cancelada)."""
    pr = await _gb_mp("GET", f"/preapproval/{pre_id}")
    ref = str(pr.get("external_reference") or "")
    if not ref.startswith("gbsub:"): return {"ok": True, "ignorado": True}
    _, uid, plan = ref.split(":")
    u = await db.users.find_one({"id": uid}, {"_id": 0, "trial": 1, "email": 1, "name": 1})
    if not u or not u.get("trial"): return {"ok": False, "motivo": "conta não encontrada"}
    antes = ((u["trial"].get("recorrente") or {}).get("status"))
    rec = {"id": pr.get("id"), "status": pr.get("status"), "plan": plan,
           "valor": (pr.get("auto_recurring") or {}).get("transaction_amount"),
           "proxima": pr.get("next_payment_date"), "payer_email": pr.get("payer_email"), "updated_at": now_iso()}
    await db.users.update_one({"id": uid}, {"$set": {"trial.recorrente": rec}})
    _GB_USER_CACHE.pop(uid, None)
    if antes != rec["status"]:
        st = _GB_SUB_STATUS_PT.get(rec["status"], rec["status"])
        await gb_activity({"id": uid, "email": u["email"]}, "assinatura", f"Cobrança automática no cartão: {st}")
        if rec["status"] in ("authorized", "cancelled", "paused"):
            t = u["trial"]
            await _gb_alert(f"Cobrança automática {st}: {t.get('shop_name') or u['email']}", _gb_email_box(
                f"Cobrança automática {st}", [("Barbearia", t.get("shop_name") or "-"), ("E-mail", u["email"]),
                                              ("Plano", GB_TIER_NAMES.get(plan, plan)), ("Valor mensal", f"R$ {rec['valor']}")]), "gb_assinatura")
    return {"ok": True, "status": rec["status"]}


async def _gb_mp_authorized_payment(ap_id: str) -> dict:
    """Cada cobrança mensal da assinatura: aplica o pagamento ligado a ela (idempotente pelo id do pagamento)."""
    ap = await _gb_mp("GET", f"/authorized_payments/{ap_id}")
    pay = ap.get("payment") or {}
    ref = str(ap.get("external_reference") or "")
    if ap.get("preapproval_id"):
        try:
            pr = await _gb_mp("GET", f"/preapproval/{ap['preapproval_id']}")
            ref = ref or str(pr.get("external_reference") or "")
        except Exception:
            pass
    if pay.get("id"):
        return await _gb_mp_apply_payment(str(pay["id"]), ref_padrao=ref)
    return {"ok": True, "status": ap.get("status")}


class GbSubscribeIn(BaseModel):
    plan: Optional[str] = None
    payer_email: Optional[str] = None


async def _gb_subscribe(user: dict, data: GbSubscribeIn) -> dict:
    if not MP_ACCESS_TOKEN: raise HTTPException(503, "Pagamento online ainda não configurado. Fale com a gente no WhatsApp.")
    full = await db.users.find_one({"id": user["id"]}, {"_id": 0, "trial": 1})
    trial = (full or {}).get("trial")
    if not trial: raise HTTPException(403, "Só contas do GestorBarber assinam por aqui")
    rec = trial.get("recorrente") or {}
    if rec.get("status") == "authorized": raise HTTPException(400, "Sua cobrança automática já está ativa.")
    plan = data.plan if data.plan in GB_TIERS_PUBLIC else (trial.get("plan") if trial.get("plan") in GB_TIERS_PUBLIC else "essential")
    email = (data.payer_email or user["email"]).strip().lower()
    if not re.fullmatch(r"[^@\s]+@[^@\s]+\.[a-z]{2,}", email): raise HTTPException(400, "E-mail inválido")
    if rec.get("id") and rec.get("status") == "pending":   # link antigo sem cartão: cancela antes de criar outro
        try: await _gb_mp("PUT", f"/preapproval/{rec['id']}", {"status": "cancelled"})
        except Exception: pass
    base = T.SITE_URL if (T.SITE_URL or "").startswith("https://") else "https://gestorbarber.onrender.com"
    pr = await _gb_mp("POST", "/preapproval", {
        "reason": f"GestorBarber {GB_TIER_NAMES[plan]} · mensal", "external_reference": f"gbsub:{user['id']}:{plan}",
        "payer_email": email, "back_url": f"{base}/admin?assinatura=ok", "status": "pending",
        "auto_recurring": {"frequency": 1, "frequency_type": "months", "transaction_amount": float(GB_PRICES[plan]), "currency_id": "BRL"}})
    await db.users.update_one({"id": user["id"]}, {"$set": {"trial.recorrente": {
        "id": pr.get("id"), "status": pr.get("status") or "pending", "plan": plan, "valor": GB_PRICES[plan],
        "payer_email": email, "updated_at": now_iso()}}})
    _GB_USER_CACHE.pop(user["id"], None)
    await gb_activity(user, "checkout", f"Abriu a cobrança automática no cartão: {GB_TIER_NAMES[plan]} ({_brl(GB_PRICES[plan])}/mês)")
    return {"url": pr.get("init_point"), "plan": plan, "valor": GB_PRICES[plan]}


@api.post("/gb/subscribe")
async def gb_subscribe(data: GbSubscribeIn, user: dict = Depends(get_current_user)):
    return await _gb_subscribe(user, data)


class GbSubscribeBlockedIn(GbSubscribeIn):
    pay_token: str


@api.post("/gb/subscribe/blocked")
async def gb_subscribe_blocked(data: GbSubscribeBlockedIn):
    try:
        payload = jwt.decode(data.pay_token, T.JWT_KEY, algorithms=[JWT_ALGORITHM])
        if payload.get("type") != "gb_pay": raise ValueError()
    except Exception:
        raise HTTPException(401, "Link de pagamento expirado. Entre de novo para gerar outro.")
    u = await db.users.find_one({"id": payload["sub"]}, {"_id": 0, "password_hash": 0})
    if not u or not u.get("trial"): raise HTTPException(404, "Conta não encontrada")
    return await _gb_subscribe(u, data)


@api.post("/gb/subscribe/sync")
async def gb_subscribe_sync(user: dict = Depends(get_current_user)):
    """Volta do Mercado Pago: confere a assinatura na hora (caso o aviso atrase)."""
    full = await db.users.find_one({"id": user["id"]}, {"_id": 0, "trial": 1})
    rid = ((full or {}).get("trial") or {}).get("recorrente", {}).get("id")
    if not rid or not MP_ACCESS_TOKEN: return {"ok": False}
    return await _gb_mp_sync_preapproval(rid)


@api.post("/gb/master/trials/{uid}/recorrencia/cancelar")
async def gb_master_cancel_sub(uid: str, master: dict = Depends(require_gb_super)):
    u = await db.users.find_one({"id": uid}, {"_id": 0, "trial": 1})
    rid = ((u or {}).get("trial") or {}).get("recorrente", {}).get("id")
    if not rid: raise HTTPException(404, "Esse dono não tem cobrança automática")
    await _gb_mp("PUT", f"/preapproval/{rid}", {"status": "cancelled"})
    res = await _gb_mp_sync_preapproval(rid)
    return {"ok": True, **res}


# =====================================================================
# ---------------- Multi-barbearia: cadastro das barbearias, endereço e criação no pagamento ----------------
# Cada barbearia paga fica em platform_db.gb_shops: {slug, db_name, owner_user_id, owner_email, shop_name, plan,
# status, paid_until}. Ela responde em https://<slug>.gestorbarber.app.br com banco próprio (gbs_<slug>).
# =====================================================================
GB_SHOP_DOMAIN = (os.environ.get("GB_SHOP_DOMAIN") or "gestorbarber.app.br").strip().lower().strip(".")
GB_TRIAL_HOST = f"demo.{GB_SHOP_DOMAIN}"   # área do teste grátis: sessão separada da do Master, mesmo banco
GB_ADMIN_HOST = f"admin.{GB_SHOP_DOMAIN}"  # painel do Master GestorBarber (só você)
GB_TRIAL_SUFFIX = "-teste"                 # barbearia em teste: nome-teste.gestorbarber.app.br
GB_TRIAL_PURGE_DAYS = int(os.environ.get("GB_TRIAL_PURGE_DAYS") or 30)   # teste encerrado sem assinar: apaga depois de N dias


def _gb_main_site() -> str:
    """Endereço do painel do Master GestorBarber."""
    s = _PLATFORM.SITE_URL or ""
    return f"https://{GB_ADMIN_HOST}" if s.endswith("." + GB_SHOP_DOMAIN) else s


def _shop_trial_for(user: Optional[dict]) -> Optional[dict]:
    """Na barbearia em teste, o dono (master dela) vê a barra do teste: dias, plano, contratar."""
    st = _cur()
    if st.PLATFORM or st.TRIAL is None or not user or user.get("role") not in ("master", "admin"): return None
    if (user.get("email") or "").lower() != ((st.REGISTRY or {}).get("owner_email") or "").lower(): return None
    return _trial_public(st.TRIAL)


_HANDOFF_USED: Dict[str, float] = {}


async def _gb_handoff_url(slug: str, email: str, nxt: str = "/admin") -> str:
    """Link de entrada automática (vale 2 minutos, uma vez) na barbearia (slug) ou no painel Master (slug "")."""
    tok = jwt.encode({"email": email.lower(), "slug": slug, "type": "handoff", "jti": uuid.uuid4().hex,
                      "exp": datetime.now(timezone.utc) + timedelta(minutes=2)}, os.environ["JWT_SECRET"] + "::handoff", algorithm=JWT_ALGORITHM)
    base = _shop_site(slug) if slug else f"https://{GB_ADMIN_HOST}"
    return f"{base}/api/auth/handoff?t={tok}&next={nxt}"


async def _gb_login_destino(user: dict) -> Optional[str]:
    """Na plataforma: dono com barbearia em teste entra nela; o Master GestorBarber entra pelo painel (admin.)."""
    if not _cur().PLATFORM or _BRIDGE.get(): return None
    t = user.get("trial") or {}
    if t.get("shop_slug_teste") and not t.get("shop_slug"):
        if await platform_db.gb_shops.find_one({"slug": t["shop_slug_teste"], "status": "teste", "deleted": {"$ne": True}}, {"_id": 1}):
            return await _gb_handoff_url(t["shop_slug_teste"], user["email"])
    if not t and _HOSTKIND.get() == "site" and (user.get("email") or "").lower() in T.MASTER_EMAILS:
        return await _gb_handoff_url("", user["email"])
    return None


@api.get("/auth/handoff")
async def auth_handoff(t: str, next: str = "/admin"):
    """Entrada automática vinda do cadastro do teste ou do login no site principal."""
    from fastapi.responses import RedirectResponse
    destino = next if next.startswith("/") and not next.startswith("//") else "/admin"
    try:
        p = jwt.decode(t, os.environ["JWT_SECRET"] + "::handoff", algorithms=[JWT_ALGORITHM])
    except Exception:
        return RedirectResponse("/login?expirado=1", status_code=302)
    if p.get("type") != "handoff" or p.get("slug", "") != (T.SLUG or "") or p.get("jti") in _HANDOFF_USED:
        return RedirectResponse("/login", status_code=302)
    if _cur().PLATFORM and _HOSTKIND.get() == "site":
        return RedirectResponse("/login", status_code=302)
    agora = _time.time()
    for k, v in list(_HANDOFF_USED.items()):
        if v < agora: _HANDOFF_USED.pop(k, None)
    _HANDOFF_USED[p["jti"]] = agora + 300
    user = await db.users.find_one({"email": p["email"]}, {"_id": 0, "id": 1, "email": 1})
    if not user: return RedirectResponse(f"/login?email={p['email']}", status_code=302)
    resp = RedirectResponse(destino, status_code=302)
    set_auth_cookies(resp, create_access_token(user["id"], user["email"]), create_refresh_token(user["id"]))
    return resp


def _gb_trial_site() -> str:
    """Endereço da área de teste (links enviados para quem está testando)."""
    s = _PLATFORM.SITE_URL or ""
    return f"https://{GB_TRIAL_HOST}" if s.endswith("." + GB_SHOP_DOMAIN) else s
GB_SHOP_RESERVED = {"sistema", "dev", "links", "www", "api", "app", "admin", "mail", "email", "smtp", "suporte",
                    "status", "docs", "blog", "static", "tv", "painel", "master", "gestorbarber", "demo", "teste",
                    "homolog", "staging", "cdn", "assets", "img", "ajuda", "contato", "financeiro", "pagamento"}
_SHOP_VARS = ["TOLERANCIA_CHEGADA_MIN", "PLAN_DIAS_POR_SEMANA", "PLAN_PRODUCT_DISCOUNT", "PRODUCT_COMMISSION_PCT",
              "REMINDER_DAYS_BEFORE", "PIX_KEY", "PIX_MERCHANT", "PIX_CITY", "DEFAULT_BARBER_PCT", "EMAIL_FROM_NAME",
              "GB_TIER", "SMTP_HOST", "SMTP_PORT", "SMTP_USER", "SMTP_PASSWORD", "SMTP_FROM", "EMAIL_REPLY_TO",
              "EMAIL_ENABLED", "SMTP_SOURCE", "SITE_URL", "TENANT", "UNITS", "UNIT_INDEX", "ADMIN_EMAIL",
              "MASTER_EMAILS", "GB_DEMO", "PAGARME_SECRET_KEY", "PAGARME_PUBLIC_KEY", "INFINITEPAY_HANDLE"]
_SHOPS: Dict[str, ShopState] = {}
_SHOP_LOCKS: Dict[str, "asyncio.Lock"] = {}
# Pagamento de clientes da barbearia com chaves da plataforma (Stripe): fechado nas barbearias
_SHOP_DENY = re.compile(r"^/api/(payments/|stripe/|appointments/[^/]+/pay$|clients/[^/]+/charge-email$)")


def _host_slug(host: str) -> Optional[str]:
    """nome.gestorbarber.app.br -> "nome". Outros endereços (sistema., dev., onrender) -> None = plataforma."""
    h = (host or "").split(":")[0].strip().lower().rstrip(".")
    suf = "." + GB_SHOP_DOMAIN
    if not h.endswith(suf): return None
    sub = h[: -len(suf)]
    if not sub or "." in sub or sub in GB_SHOP_RESERVED: return None
    return sub


def _shop_site(slug: str) -> str:
    return f"https://{slug}.{GB_SHOP_DOMAIN}"


def _new_shop_state(reg: dict) -> ShopState:
    st = ShopState(reg["slug"], reg["db_name"], cli=trial_client if reg.get("cluster") == "teste" else client)
    for n in _SHOP_VARS:   # parte das configurações da plataforma, depois troca o que é da barbearia
        v = getattr(_PLATFORM, n)
        setattr(st, n, (dict(v) if isinstance(v, dict) else list(v) if isinstance(v, list) else v))
    st.TENANT = {}
    st.UNITS = [Unit(id="principal", name="Unidade principal", address="", phone="")]
    st.UNIT_INDEX = {u.id: u for u in st.UNITS}
    st.GB_DEMO = False
    st.SITE_URL = _shop_site(reg["slug"])
    st.ADMIN_EMAIL = reg["owner_email"]
    st.MASTER_EMAILS = (reg["owner_email"],)
    st.EMAIL_FROM_NAME = reg.get("shop_name") or "Minha Barbearia"
    st.PIX_KEY = st.PIX_MERCHANT = st.PIX_CITY = ""
    st.PAGARME_SECRET_KEY = st.PAGARME_PUBLIC_KEY = st.INFINITEPAY_HANDLE = ""
    st.SMTP_HOST = st.SMTP_USER = st.SMTP_PASSWORD = st.SMTP_FROM = st.EMAIL_REPLY_TO = ""
    st.SMTP_PORT = 587
    st.SMTP_SOURCE = "nenhum"
    st.EMAIL_ENABLED = bool(RESEND_API_KEY or EMAIL_KEY)   # e-mails da barbearia saem pela plataforma até ela ter o dela
    st.REGISTRY = reg
    return st


def _shop_sync_registry(st: ShopState, reg: dict, trial: Optional[dict] = None):
    st.REGISTRY = reg
    st.reg_at = _time.time()
    st.TRIAL = (trial or {}) if reg.get("status") == "teste" else None
    if st.TRIAL is not None and st.TRIAL.get("plan") in GB_TIERS: reg = {**reg, "plan": st.TRIAL["plan"]}
    st.GB_TIER = reg.get("plan") if reg.get("plan") in GB_TIERS else "essential"
    st.ADMIN_EMAIL = reg["owner_email"]
    st.MASTER_EMAILS = (reg["owner_email"],)


async def _shop_state(slug: str, fresh: bool = False) -> Optional[ShopState]:
    import asyncio
    st = _SHOPS.get(slug)
    if st and st.loaded and not fresh and _time.time() - getattr(st, "reg_at", 0) < 60: return st
    lock = _SHOP_LOCKS.setdefault(slug, asyncio.Lock())
    async with lock:
        st = _SHOPS.get(slug)
        reg = await platform_db.gb_shops.find_one({"slug": slug, "deleted": {"$ne": True}}, {"_id": 0})
        if not reg:
            _SHOPS.pop(slug, None)
            return None
        if not st:
            st = _new_shop_state(reg)
        trial = None
        if reg.get("status") == "teste":
            u = await platform_db.users.find_one({"id": reg.get("owner_user_id")}, {"_id": 0, "trial": 1})
            trial = (u or {}).get("trial") or {"status": "bloqueado"}
        _shop_sync_registry(st, reg, trial)
        if not st.loaded:
            tok = _SHOP.set(st)
            try:
                await load_tenant()
                await load_smtp()
                st.loaded = True
            finally:
                _SHOP.reset(tok)
        _SHOPS[slug] = st
        return st


def _shop_suspended(st: ShopState) -> Optional[dict]:
    reg = st.REGISTRY or {}
    if reg.get("status") == "teste":   # barbearia em teste: vale o prazo do teste (o dono ainda entra para contratar)
        situ = _trial_state(st.TRIAL or {})["status"]
        if situ in ("ativo", "assinante"): return None
        return {"motivo": "teste_" + situ, "teste": True,
                "mensagem": "Seu teste foi pausado pelo suporte GestorBarber." if situ == "bloqueado"
                            else "Seu período de teste terminou. Contrate um plano para continuar usando sua barbearia."}
    if reg.get("status") == "bloqueado":
        return {"motivo": "bloqueado", "mensagem": "O acesso a este sistema foi suspenso. O responsável deve falar com o suporte GestorBarber."}
    try:
        if datetime.fromisoformat(reg.get("paid_until")) < datetime.now(timezone.utc):
            return {"motivo": "vencido", "mensagem": "A mensalidade do sistema está em aberto. Assim que o pagamento for feito, tudo volta a funcionar."}
    except Exception:
        return {"motivo": "vencido", "mensagem": "A mensalidade do sistema está em aberto."}
    return None


class _ShopRouter:
    """Middleware de fora: descobre a barbearia pelo endereço e liga o banco e as configurações dela."""
    def __init__(self, app):
        self.app = app

    async def __call__(self, scope, receive, send):
        if scope["type"] not in ("http", "websocket"):
            return await self.app(scope, receive, send)
        host = ""
        for k, v in scope.get("headers") or []:
            if k == b"host": host = v.decode("latin-1"); break
        h = host.split(":")[0].strip().lower().rstrip(".")
        if h == GB_TRIAL_HOST:
            tok = _SITE.set(f"https://{GB_TRIAL_HOST}"); tk = _HOSTKIND.set("site")
            try:
                return await self.app(scope, receive, send)
            finally:
                _SITE.reset(tok); _HOSTKIND.reset(tk)
        slug = _host_slug(host)
        if slug is None:
            kind = "admin" if h == GB_ADMIN_HOST else ("site" if h == GB_SHOP_DOMAIN or h.endswith("." + GB_SHOP_DOMAIN) else "")
            tk = _HOSTKIND.set(kind)
            try:
                return await self.app(scope, receive, send)
            finally:
                _HOSTKIND.reset(tk)
        path = scope.get("path") or ""
        if path == "/health" or path.startswith("/api/gb/mp/webhook"):
            return await self.app(scope, receive, send)
        try:
            st = await _shop_state(slug)
        except Exception as e:
            logger.error(f"barbearia {slug}: {e}")
            return await _asgi_json(send, 503, {"detail": "Sistema indisponível no momento. Tente de novo em instantes."})
        if st is None:
            novo = await platform_db.gb_shop_aliases.find_one({"slug": slug}, {"_id": 0, "to": 1})
            if novo:   # o teste virou assinatura: a barbearia mudou de endereço
                if path.startswith("/api/"):
                    return await _asgi_json(send, 410, {"detail": f"Sua barbearia mudou para {novo['to']}.{GB_SHOP_DOMAIN}. Entre por lá.",
                                                        "mudou_para": _shop_site(novo["to"])})
                qs = scope.get("query_string") or b""
                return await _asgi_redirect(send, _shop_site(novo["to"]) + path + (("?" + qs.decode("latin-1")) if qs else ""))
            if path.startswith("/api/"):
                return await _asgi_json(send, 404, {"detail": "Barbearia não encontrada"})
            return await _asgi_html(send, 404, "Barbearia não encontrada",
                                    f"O endereço {slug}.{GB_SHOP_DOMAIN} não está cadastrado no GestorBarber.")
        if path.startswith("/api/") and _SHOP_DENY.match(path):
            return await _asgi_json(send, 403, {"detail": "Pagamento online por cartão ainda não está disponível nesta barbearia."})
        if st.TRIAL is not None and path.startswith("/api/gb/") and not path.startswith(("/api/gb/master/", "/api/gb/trial", "/api/gb/mp/webhook")):
            return await _gb_bridge(st, scope, receive, send, self.app)
        susp = _shop_suspended(st)
        if susp and susp.get("teste") and path.startswith("/api/"):
            if not _GB_TRIAL_OPEN.match(path):
                return await _asgi_json(send, 403, {"detail": susp["mensagem"], "trial_status": susp["motivo"].replace("teste_", "")})
            susp = None
        if susp and path.startswith("/api/") and path not in ("/api/tenant", "/api/auth/logout"):
            return await _asgi_json(send, 402, {"detail": susp["mensagem"], "barbearia_suspensa": {
                **susp, "pagar_em": f"{_gb_trial_site() or 'https://sistema.' + GB_SHOP_DOMAIN}/login"}})
        tok = _SHOP.set(st)
        try:
            return await self.app(scope, receive, send)
        finally:
            _SHOP.reset(tok)


async def _gb_bridge(st: ShopState, scope, receive, send, app):
    """/api/gb/* de dentro da barbearia em teste (plano, contratar, pedidos): roda na plataforma como o dono.
    Só o dono (master da barbearia, mesmo e-mail do cadastro) passa."""
    token = ""
    for k, v in scope.get("headers") or []:
        if k == b"authorization" and v.startswith(b"Bearer "): token = v[7:].decode("latin-1")
        elif k == b"cookie" and not token:
            for part in v.decode("latin-1").split(";"):
                n, _, val = part.strip().partition("=")
                if n == "access_token": token = val
    uid = ""
    try:
        p = jwt.decode(token, st.JWT_KEY, algorithms=[JWT_ALGORITHM])
        if p.get("type") == "access":
            u = await st.db.users.find_one({"id": p.get("sub")}, {"_id": 0, "email": 1, "role": 1})
            reg = st.REGISTRY or {}
            if u and u.get("role") in ("master", "admin") and (u.get("email") or "").lower() == (reg.get("owner_email") or "").lower():
                uid = reg.get("owner_user_id") or ""
    except Exception:
        uid = ""
    path = scope.get("path") or ""
    if not uid and path != "/api/gb/plans":
        return await _asgi_json(send, 401 if not token else 403, {"detail": "Só o dono da barbearia acessa o plano e o pagamento."})
    t1, t2 = _BRIDGE.set(uid), _SITE.set(_shop_site(st.SLUG))
    try:
        return await app(scope, receive, send)
    finally:
        _BRIDGE.reset(t1); _SITE.reset(t2)


async def _asgi_redirect(send, url: str):
    await send({"type": "http.response.start", "status": 302,
                "headers": [(b"location", url.encode("latin-1", "ignore")), (b"content-length", b"0")]})
    await send({"type": "http.response.body", "body": b""})


async def _asgi_json(send, status: int, body: dict):
    import json as _json
    data = _json.dumps(body, ensure_ascii=False).encode()
    await send({"type": "http.response.start", "status": status,
                "headers": [(b"content-type", b"application/json; charset=utf-8"), (b"content-length", str(len(data)).encode())]})
    await send({"type": "http.response.body", "body": data})


async def _asgi_html(send, status: int, title: str, msg: str):
    import html as _h
    page = (f"<!doctype html><html lang=pt-BR><meta charset=utf-8><meta name=viewport content='width=device-width,initial-scale=1'>"
            f"<title>{_h.escape(title)}</title><body style='margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;"
            f"background:#0b0b0d;color:#e6e8ec;font-family:system-ui,sans-serif;text-align:center;padding:24px'>"
            f"<div><div style='letter-spacing:.3em;font-size:12px;color:#8e929a'>GESTORBARBER</div><h1 style='font-weight:700'>{_h.escape(title)}</h1>"
            f"<p style='color:#b9bcc3'>{_h.escape(msg)}</p><p><a style='color:#fff' href='https://sistema.{GB_SHOP_DOMAIN}'>Conhecer o GestorBarber</a></p></div></body></html>").encode()
    await send({"type": "http.response.start", "status": status,
                "headers": [(b"content-type", b"text/html; charset=utf-8"), (b"content-length", str(len(page)).encode())]})
    await send({"type": "http.response.body", "body": page})


async def _active_shops() -> List[ShopState]:
    out = []
    async for reg in platform_db.gb_shops.find({"deleted": {"$ne": True}}, {"_id": 0, "slug": 1}):
        try:
            st = await _shop_state(reg["slug"])
            if st and not _shop_suspended(st): out.append(st)
        except Exception as e:
            logger.error(f"carregar barbearia {reg.get('slug')}: {e}")
    return out


async def _for_each_shop(fn, nome: str):
    """Roda uma rotina (lembretes, tolerância...) na plataforma e em cada barbearia, cada uma no seu banco."""
    for st in [_PLATFORM] + await _active_shops():
        tok = _SHOP.set(st)
        try:
            await fn()
        except Exception as e:
            logger.error(f"{nome} [{st.SLUG or 'plataforma'}]: {e}")
        finally:
            _SHOP.reset(tok)


async def _shop_slug_livre(base: str) -> str:
    base = re.sub(r"-+", "-", _slug(base)).strip("-")[:30] or "barbearia"
    if base in GB_SHOP_RESERVED: base = f"{base}-barbearia"
    slug, n = base, 2
    while (await platform_db.gb_shops.find_one({"slug": slug}, {"_id": 1})
           or await platform_db.gb_shop_aliases.find_one({"slug": slug}, {"_id": 1})):
        slug = f"{base}-{n}"; n += 1
    return slug


async def _shop_criar(reg: dict, u: dict, t: dict) -> ShopState:
    """Cria o banco da barbearia: dono (master) com o mesmo e-mail e senha do cadastro, marca e dados iniciais."""
    await platform_db.gb_shops.create_index("slug", unique=True)
    await platform_db.gb_shops.create_index("owner_user_id", unique=True, partialFilterExpression={"deleted": False})
    reg["deleted"] = False
    st = _new_shop_state(reg)
    if await st.db.users.count_documents({}) > 0:
        raise HTTPException(409, f"O banco {reg['db_name']} já tem dados. Escolha outro endereço.")
    await platform_db.gb_shops.insert_one(dict(reg))
    _shop_sync_registry(st, reg, t if reg.get("status") == "teste" else None)
    tok = _SHOP.set(st)
    try:
        await db.users.insert_one({"id": str(uuid.uuid4()), "email": u["email"], "name": u.get("name"), "phone": u.get("phone"),
                                   "password_hash": u["password_hash"], "role": "master", "must_change_password": False,
                                   "created_at": now_iso(), "source": "gestorbarber"})
        marca = {k: v for k, v in (t.get("tenant") or {}).items() if k in TENANT_DEFAULT and k not in ("units", "pix")}
        await db.settings.update_one({"id": "tenant"}, {"$set": {"id": "tenant", **{**TENANT_DEFAULT, **marca},
                                     "name": marca.get("name") or reg["shop_name"], "whatsapp": marca.get("whatsapp") or u.get("phone") or "",
                                     "city": marca.get("city") or t.get("city") or "", "created_at": now_iso()}}, upsert=True)
        await load_tenant()
        await seed()
        await seed_plans()
        await load_smtp()
        st.loaded = True
    finally:
        _SHOP.reset(tok)
    _SHOPS[reg["slug"]] = st
    return st


async def _gb_provision_trial_shop(uid: str) -> dict:
    """Teste grátis: barbearia própria e vazia em nome-teste.gestorbarber.app.br (ninguém vê o teste de ninguém)."""
    if not _cur().PLATFORM: raise RuntimeError("provisionamento só na plataforma")
    u = await platform_db.users.find_one({"id": uid}, {"_id": 0})
    if not u or not u.get("trial"): raise HTTPException(404, "Conta de teste não encontrada")
    t = u["trial"]
    ja = await platform_db.gb_shops.find_one({"owner_user_id": uid, "deleted": {"$ne": True}}, {"_id": 0})
    if ja: return ja
    base = re.sub(r"-+", "-", _slug(t.get("shop_name") or u.get("name") or "barbearia")).strip("-")[:30 - len(GB_TRIAL_SUFFIX)] or "barbearia"
    slug = await _shop_slug_livre(base + GB_TRIAL_SUFFIX)
    reg = {"slug": slug, "db_name": f"gbt_{slug.replace('-', '_')}"[:60], "owner_user_id": uid, "owner_email": u["email"],
           "owner_name": u.get("name"), "shop_name": t.get("shop_name") or u.get("name"), "plan": t.get("plan"),
           "status": "teste", "paid_until": None, "created_at": now_iso(),
           "cluster": "teste" if trial_client is not client else ""}
    st = await _shop_criar(reg, u, t)
    await platform_db.users.update_one({"id": uid}, {"$set": {"trial.shop_slug_teste": slug}})
    if st.TRIAL is not None: st.TRIAL["shop_slug_teste"] = slug
    _GB_USER_CACHE.pop(uid, None)
    return reg


async def _copiar_banco(origem, destino):
    """Copia todas as coleções (dados e índices) de um banco para outro (teste em outro cluster -> principal)."""
    for nome in await origem.list_collection_names():
        docs = await origem[nome].find({}).to_list(None)
        if docs: await destino[nome].insert_many(docs)
        for iname, info in (await origem[nome].index_information()).items():
            if iname == "_id_": continue
            opts = {k: v for k, v in info.items() if k in ("unique", "sparse", "partialFilterExpression", "expireAfterSeconds")}
            try:
                await destino[nome].create_index(info["key"], name=iname, **opts)
            except Exception as e:
                logger.warning(f"índice {nome}.{iname}: {e}")


async def _gb_promote_trial_shop(uid: str, reg: dict, slug_pedido: Optional[str] = None) -> dict:
    """Assinou: a barbearia do teste muda para o endereço definitivo (nome.gestorbarber.app.br) com tudo que foi cadastrado."""
    u = await platform_db.users.find_one({"id": uid}, {"_id": 0})
    t = (u or {}).get("trial") or {}
    velho = reg["slug"]
    base = slug_pedido or (velho[: -len(GB_TRIAL_SUFFIX)] if velho.endswith(GB_TRIAL_SUFFIX) else velho)
    novo = await _shop_slug_livre(base)
    upd = {"slug": novo, "status": "ativo", "paid_until": t.get("paid_until") or now_iso(),
           "plan": t.get("paid_plan") or t.get("plan") or reg.get("plan"), "promovida_em": now_iso(), "slug_teste": velho}
    # Dados do teste vão para o banco de produção (gbs_<nome>) e a cópia do teste é apagada
    cli_teste = trial_client if reg.get("cluster") == "teste" else client
    db_novo = f"gbs_{novo.replace('-', '_')}"[:60]
    if await client[db_novo].list_collection_names():
        raise HTTPException(409, f"O banco {db_novo} já existe. Escolha outro endereço.")
    await _copiar_banco(cli_teste[reg["db_name"]], client[db_novo])
    for nome in await cli_teste[reg["db_name"]].list_collection_names():   # confere antes de apagar o teste
        if await client[db_novo][nome].count_documents({}) != await cli_teste[reg["db_name"]][nome].count_documents({}):
            raise HTTPException(500, f"Cópia incompleta em {nome}; o teste não foi apagado.")
    upd.update({"db_name": db_novo, "cluster": "", "db_teste_apagado": reg["db_name"]})
    await platform_db.gb_shops.update_one({"slug": velho, "deleted": {"$ne": True}}, {"$set": upd})
    await platform_db.gb_shop_aliases.update_one({"slug": velho}, {"$set": {"slug": velho, "to": novo, "at": now_iso()}}, upsert=True)
    _SHOPS.pop(velho, None)
    try:
        await cli_teste.drop_database(reg["db_name"])
    except Exception as e:
        logger.warning(f"apagar banco do teste {reg['db_name']}: {e}")
    _SHOPS.pop(velho, None)
    await platform_db.users.update_one({"id": uid}, {"$set": {"trial.shop_slug": novo}, "$unset": {"trial.shop_slug_teste": ""}})
    _GB_USER_CACHE.pop(uid, None)
    novo_reg = await platform_db.gb_shops.find_one({"slug": novo}, {"_id": 0})
    st = await _shop_state(novo, fresh=True)
    if st:   # o endereço do site e dos e-mails passa a ser o definitivo
        tok = _SHOP.set(st)
        try:
            await load_tenant()
        finally:
            _SHOP.reset(tok)
    await gb_activity({"id": uid, "email": u["email"]}, "barbearia", f"Assinou: barbearia mudou de {_shop_site(velho)} para {_shop_site(novo)}")
    await _gb_email_pronta(u, novo, teste=True)
    return novo_reg


async def _gb_email_pronta(u: dict, slug: str, teste: bool = False):
    site = _shop_site(slug)
    try:
        await send_email(to=u["email"], subject="Sua barbearia no GestorBarber está pronta", kind="gb_barbearia_pronta",
                         html=_gb_email_box("Sua barbearia está no ar!", [
                             ("Endereço", site), ("Login", u["email"]), ("Senha", "a mesma do teste grátis")],
                             ("Abrir minha barbearia", f"{site}/login"),
                             ("Tudo o que você cadastrou no teste veio junto: equipe, serviços, clientes e marca. "
                              "O endereço do teste para de funcionar e leva para o novo." if teste else
                              "Na primeira entrada, cadastre sua equipe e os serviços. Qualquer dúvida, chame no WhatsApp.")))
    except Exception as e:
        logger.error(f"e-mail barbearia pronta: {e}")


async def _gb_provision_shop(uid: str, slug_pedido: Optional[str] = None) -> dict:
    """Cria a barbearia de quem pagou: banco próprio e vazio, dono com o mesmo e-mail e senha, marca do teste.
    Se ele já tem a barbearia de teste, ela só muda para o endereço definitivo, com os dados."""
    if not _cur().PLATFORM: raise RuntimeError("provisionamento só na plataforma")
    u = await platform_db.users.find_one({"id": uid}, {"_id": 0})
    if not u or not u.get("trial"): raise HTTPException(404, "Conta de teste não encontrada")
    t = u["trial"]
    ja = await platform_db.gb_shops.find_one({"owner_user_id": uid, "deleted": {"$ne": True}}, {"_id": 0})
    if ja and ja.get("status") == "teste": return await _gb_promote_trial_shop(uid, ja, slug_pedido)
    if ja: return ja
    slug = await _shop_slug_livre(slug_pedido or t.get("shop_name") or u.get("name") or "barbearia")
    reg = {"slug": slug, "db_name": f"gbs_{slug.replace('-', '_')}"[:60], "owner_user_id": uid, "owner_email": u["email"],
           "owner_name": u.get("name"), "shop_name": t.get("shop_name") or u.get("name"), "plan": t.get("paid_plan") or t.get("plan"),
           "status": "ativo", "paid_until": t.get("paid_until") or now_iso(), "created_at": now_iso()}
    await _shop_criar(reg, u, t)
    await platform_db.users.update_one({"id": uid}, {"$set": {"trial.shop_slug": slug}})
    _GB_USER_CACHE.pop(uid, None)
    await gb_activity({"id": uid, "email": u["email"]}, "barbearia", f"Barbearia criada em {_shop_site(slug)}")
    await _gb_email_pronta(u, slug)
    site = _shop_site(slug)
    await _gb_alert(f"Barbearia criada: {reg['shop_name']} ({site})", _gb_email_box("Barbearia criada automaticamente", [
        ("Barbearia", reg["shop_name"]), ("Endereço", site), ("Dono", u["email"]), ("Plano", GB_TIER_NAMES.get(reg["plan"], reg["plan"]))]), "gb_barbearia")
    return reg


_PROVISION_LOCKS: Dict[str, "asyncio.Lock"] = {}


async def _gb_trial_purge() -> int:
    """Teste encerrado há mais de GB_TRIAL_PURGE_DAYS dias sem assinar: apaga o banco da barbearia de teste
    (cada barbearia ocupa umas 20 coleções; o plano grátis do MongoDB Atlas aguenta 500)."""
    n = 0
    async for reg in platform_db.gb_shops.find({"status": "teste", "deleted": {"$ne": True}}, {"_id": 0}):
        u = await platform_db.users.find_one({"id": reg.get("owner_user_id")}, {"_id": 0, "trial": 1})
        t = (u or {}).get("trial") or {}
        try:
            fim = datetime.fromisoformat(t.get("expires_at"))
        except Exception:
            continue
        if _trial_state(t)["status"] != "encerrado" or fim + timedelta(days=GB_TRIAL_PURGE_DAYS) > datetime.now(timezone.utc):
            continue
        cli = trial_client if reg.get("cluster") == "teste" else client
        await cli.drop_database(reg["db_name"])
        await platform_db.gb_shops.update_one({"slug": reg["slug"]}, {"$set": {"deleted": True, "status": "apagada", "apagada_em": now_iso()}})
        await platform_db.users.update_one({"id": reg.get("owner_user_id")}, {"$unset": {"trial.shop_slug_teste": ""}})
        _SHOPS.pop(reg["slug"], None)
        await gb_activity({"id": reg.get("owner_user_id"), "email": reg.get("owner_email")}, "barbearia",
                          f"Barbearia de teste apagada ({GB_TRIAL_PURGE_DAYS} dias após o fim do teste sem assinar)")
        n += 1
    return n


async def _gb_trial_purge_loop():
    import asyncio
    await asyncio.sleep(300)
    while True:
        try:
            await _gb_trial_purge()
        except Exception as e:
            logger.error(f"limpeza de testes: {e}")
        await asyncio.sleep(12 * 3600)


async def _gb_shop_after_payment(uid: str):
    """Pagamento aprovado: cria a barbearia na 1ª vez; nas próximas, só renova o "pago até" e o plano.
    Trava por dono: o aviso do pagamento e o da assinatura podem chegar juntos."""
    import asyncio
    async with _PROVISION_LOCKS.setdefault(uid, asyncio.Lock()):
        await _gb_shop_after_payment_locked(uid)


async def _gb_shop_after_payment_locked(uid: str):
    u = await platform_db.users.find_one({"id": uid}, {"_id": 0, "trial": 1})
    t = (u or {}).get("trial") or {}
    reg = await platform_db.gb_shops.find_one({"owner_user_id": uid, "deleted": {"$ne": True}}, {"_id": 0})
    if not reg or reg.get("status") == "teste":   # 1º pagamento: cria a barbearia ou muda a do teste para o endereço definitivo
        try:
            await _gb_provision_shop(uid)
        except Exception as e:
            logger.error(f"criar barbearia de {uid}: {e}")
            await _gb_alert("Falha ao criar barbearia", _gb_email_box("Não consegui criar a barbearia sozinho",
                            [("Conta", uid), ("Erro", str(e)[:200])], nota="Abra o painel Master e use Criar barbearia."), "gb_barbearia")
        return
    upd = {"paid_until": t.get("paid_until"), "plan": t.get("paid_plan") or t.get("plan") or reg.get("plan")}
    if reg.get("status") == "bloqueado" and t.get("status") != "bloqueado": upd["status"] = "ativo"
    await platform_db.gb_shops.update_one({"slug": reg["slug"]}, {"$set": upd})
    if reg["slug"] in _SHOPS: await _shop_state(reg["slug"], fresh=True)


@api.get("/gb/master/shops")
async def gb_master_shops(master: dict = Depends(require_gb_super)):
    shops = await platform_db.gb_shops.find({"deleted": {"$ne": True}}, {"_id": 0}).sort("created_at", -1).to_list(2000)
    for s_ in shops:
        s_["url"] = _shop_site(s_["slug"])
        st = _SHOPS.get(s_["slug"])
        s_["suspensa"] = bool(_shop_suspended(st)) if st else None
    return shops


class GbShopCreateIn(BaseModel):
    slug: Optional[str] = None


@api.post("/gb/master/trials/{uid}/shop")
async def gb_master_create_shop(uid: str, data: GbShopCreateIn, master: dict = Depends(require_gb_super)):
    """Criar a barbearia na mão (ex.: cliente pagou por fora ou cortesia). Sem pagamento, vale por 30 dias."""
    u = await platform_db.users.find_one({"id": uid}, {"_id": 0, "trial": 1})
    if not u or not u.get("trial"): raise HTTPException(404, "Conta de teste não encontrada")
    if data.slug:
        sl = _slug(data.slug)
        if sl in GB_SHOP_RESERVED or len(sl) < 3: raise HTTPException(400, "Endereço inválido ou reservado")
        if (await platform_db.gb_shops.find_one({"slug": sl}, {"_id": 1})
                or await platform_db.gb_shop_aliases.find_one({"slug": sl}, {"_id": 1})): raise HTTPException(400, "Esse endereço já está em uso")
    t = u["trial"]
    if not t.get("paid_until"):
        await platform_db.users.update_one({"id": uid}, {"$set": {"trial.paid_until": (datetime.now(timezone.utc) + timedelta(days=30)).isoformat(),
                                                               "trial.paid_plan": t.get("plan")}})
    import asyncio
    async with _PROVISION_LOCKS.setdefault(uid, asyncio.Lock()):
        reg = await _gb_provision_shop(uid, data.slug)
    return {**reg, "url": _shop_site(reg["slug"])}


class GbShopUpdateIn(BaseModel):
    status: Optional[str] = None
    plan: Optional[str] = None
    extend_days: Optional[int] = None


@api.put("/gb/master/shops/{slug}")
async def gb_master_update_shop(slug: str, data: GbShopUpdateIn, master: dict = Depends(require_gb_super)):
    reg = await platform_db.gb_shops.find_one({"slug": slug, "deleted": {"$ne": True}}, {"_id": 0})
    if not reg: raise HTTPException(404, "Barbearia não encontrada")
    upd = {}
    if data.status is not None:
        if data.status not in ("ativo", "bloqueado"): raise HTTPException(400, "Status inválido")
        upd["status"] = data.status
    if data.plan is not None:
        if data.plan not in GB_TIERS_PUBLIC: raise HTTPException(400, "Plano inválido")
        upd["plan"] = data.plan
    if data.extend_days:
        if not 1 <= data.extend_days <= 365: raise HTTPException(400, "Prorrogue de 1 a 365 dias")
        try:
            base = max(datetime.fromisoformat(reg.get("paid_until")), datetime.now(timezone.utc))
        except Exception:
            base = datetime.now(timezone.utc)
        upd["paid_until"] = (base + timedelta(days=data.extend_days)).isoformat()
    if upd:
        await platform_db.gb_shops.update_one({"slug": slug}, {"$set": upd})
        tu = {"trial." + {"paid_until": "paid_until", "plan": "paid_plan"}[k]: v for k, v in upd.items() if k in ("paid_until", "plan")}
        if tu: await platform_db.users.update_one({"id": reg["owner_user_id"]}, {"$set": tu})
        await _shop_state(slug, fresh=True)
        await gb_activity({"id": reg["owner_user_id"], "email": reg["owner_email"]}, "master", f"Master na barbearia {slug}: {upd}")
    return {"ok": True}

# ---------------- Metas personalizadas: o master cria, cada um acompanha as suas ----------------
# Quantidades e, para comissão de serviços e de produtos, valores em R$. Barbeiros: atendimentos, fichas,
# serviço específico, produtos e comissões. Recepção: produtos, planos e comissão de produtos.
# A meta vale para uma unidade, várias ou todas (geral); o master escolhe ver o andamento por unidade ou no geral.
# Recepção: produtos vendidos e planos vendidos. A meta pode ser de uma pessoa, de um cargo ou coletiva da unidade.
METAS_INDICADORES = {
    "atendimentos": {"nome": "Atendimentos", "para": ["barbeiro"], "ajuda": "comandas finalizadas"},
    "fichas": {"nome": "Fichas de plano", "para": ["barbeiro"],
               "ajuda": "serviços inclusos no plano do cliente; valor da ficha = fundo da quinzena ÷ fichas da equipe"},
    "comissao_servicos": {"nome": "Comissão de serviços (R$)", "para": ["barbeiro"], "formato": "brl",
                          "ajuda": "% do barbeiro sobre os serviços pagos (plano não gera comissão, só ficha)"},
    "comissao_produtos": {"nome": "Comissão de produtos (R$)", "para": ["barbeiro", "recepcionista"], "formato": "brl",
                          "ajuda": "% de cada produto vendido (comanda ou balcão)"},
    "servico": {"nome": "Serviço específico", "para": ["barbeiro"], "ajuda": "quantas vezes o serviço escolhido foi feito"},
    "produtos": {"nome": "Produtos vendidos", "para": ["barbeiro", "recepcionista"], "ajuda": "unidades vendidas (comanda ou balcão)"},
    "planos": {"nome": "Planos vendidos", "para": ["recepcionista"], "ajuda": "novos assinantes cadastrados na recepção"},
}
METAS_PERIODOS = {"dia": "Por dia", "semana": "Por semana", "quinzena": "Por quinzena", "mes": "Por mês"}
METAS_ALVOS = ("pessoa", "barbeiros", "recepcionistas", "unidade")


def _metas_inds() -> dict:
    """Indicadores liberados (no GestorBarber, comissão só no plano com comissões)."""
    gf = globals().get("gb_features")
    if gf:
        try:
            if "comissoes" not in gf():
                return {k: v for k, v in METAS_INDICADORES.items() if not k.startswith("comissao_")}
        except Exception:
            pass
    return METAS_INDICADORES


def _meta_uids(m: dict, U: dict) -> list:
    """Unidades da meta (vazio = geral). Metas antigas tinham uma unidade só (unit_id)."""
    ids = m.get("unit_ids") or ([m["unit_id"]] if m.get("unit_id") else [])
    return [u for u in ids if u in U]


def _metas_unidades() -> dict:
    t = globals().get("T")
    if t is not None and hasattr(t, "UNIT_INDEX"): return t.UNIT_INDEX
    return globals().get("UNIT_INDEX") or {}


def _metas_ref(ref: Optional[str]):
    if not ref: return today_local()
    try:
        return datetime.strptime(ref[:10], "%Y-%m-%d").date()
    except Exception:
        raise HTTPException(400, "Data inválida")


def _periodo_bounds(periodo: str, ref) -> tuple:
    import calendar
    if periodo == "dia": return ref.isoformat(), ref.isoformat()
    if periodo == "semana":
        ini = ref - timedelta(days=ref.weekday())
        return ini.isoformat(), (ini + timedelta(days=6)).isoformat()
    last = calendar.monthrange(ref.year, ref.month)[1]
    m = ref.strftime("%Y-%m")
    if periodo == "quinzena":
        return (f"{m}-01", f"{m}-15") if ref.day <= 15 else (f"{m}-16", f"{m}-{last:02d}")
    return f"{m}-01", f"{m}-{last:02d}"


async def _metas_pessoas() -> list:
    """Quem pode ter meta: barbeiros (b:<id>) e recepcionistas (u:<id>)."""
    U = _metas_unidades()
    out = []
    for b in await db.barbers.find({}, {"_id": 0}).sort("name", 1).to_list(500):
        if b.get("active") is False: continue
        out.append({"key": f"b:{b['id']}", "name": b.get("name"), "papel": "barbeiro", "unit_id": b.get("unit_id"),
                    "unit_name": U[b["unit_id"]].name if b.get("unit_id") in U else None, "photo": b.get("photo"),
                    "user_id": b.get("user_id"), "dono": bool(b.get("dono"))})
    for u in await db.users.find({"role": "recepcionista"}, {"_id": 0, "id": 1, "name": 1, "unit_id": 1, "photo": 1}).sort("name", 1).to_list(200):
        out.append({"key": f"u:{u['id']}", "name": u.get("name"), "papel": "recepcionista", "unit_id": u.get("unit_id"),
                    "unit_name": U[u["unit_id"]].name if u.get("unit_id") in U else None, "photo": u.get("photo"),
                    "user_id": u["id"], "dono": False})
    return out


async def _metas_contar(ind: str, servico: Optional[str], ini: str, fim: str) -> dict:
    """{chave da pessoa: quantidade} no período (datas AAAA-MM-DD, inclusive)."""
    out: dict = {}

    def soma(k, n=1):
        if k and not k.endswith(":None") and not k.endswith(":"): out[k] = out.get(k, 0) + int(n or 0)
    rng = {"$gte": ini, "$lte": fim}
    feitas = {"status": {"$in": ["awaiting_payment", "paid"]}, "date": rng}
    if ind == "atendimentos":
        async for c in db.comandas.find(feitas, {"_id": 0, "barber_id": 1}):
            soma(f"b:{c.get('barber_id')}")
        async for a in db.appointments.find({"status": "completed", "comanda_id": {"$exists": False}, "date": rng}, {"_id": 0, "barber_id": 1}):
            soma(f"b:{a.get('barber_id')}")
        async for q in db.queue.find({"status": "done", "comanda_id": {"$exists": False}, "appointment_id": {"$in": [None, ""]},
                                      "date": rng}, {"_id": 0, "barber_id": 1}):
            soma(f"b:{q.get('barber_id')}")
    elif ind == "fichas":
        fp = globals().get("_fichas_periodo")
        if fp:   # mesma conta das fichas do repasse
            for bid, r in (await fp(ini, fim)).items():
                soma(f"b:{bid}", r.get("fichas") or 0)
        else:
            async for c in db.comandas.find(feitas, {"_id": 0, "barber_id": 1, "items": 1}):
                for i in c.get("items") or []:
                    if i.get("kind") == "service" and i.get("included"): soma(f"b:{c.get('barber_id')}", i.get("qty") or 1)
    elif ind == "servico":
        alvo = _norm(servico or "")
        if not alvo: return out
        async for c in db.comandas.find(feitas, {"_id": 0, "barber_id": 1, "items": 1}):
            for i in c.get("items") or []:
                if i.get("kind") != "service": continue
                partes = [_norm(p) for p in (i.get("name") or "").split("+")]
                if _norm(i.get("name")) == alvo or alvo in partes: soma(f"b:{c.get('barber_id')}", i.get("qty") or 1)
    elif ind == "produtos":
        async for v in db.product_sales.find({"date": rng}, {"_id": 0, "barber_id": 1, "seller_id": 1, "quantity": 1}):
            k = f"b:{v['barber_id']}" if v.get("barber_id") else (f"u:{v['seller_id']}" if v.get("seller_id") else None)
            soma(k, v.get("quantity") or 1)
    elif ind == "planos":
        por_email = {u["email"]: u["id"] for u in await db.users.find({"role": {"$in": ["recepcionista", "master", "admin"]}},
                                                                       {"_id": 0, "id": 1, "email": 1}).to_list(500) if u.get("email")}
        async for a in db.audit_log.find({"action": "cadastro_plano_recepcao", "at": {"$gte": f"{ini}T00:00:00", "$lte": f"{fim}T23:59:59.999999+99:99"}},
                                         {"_id": 0, "by": 1}):
            uid = por_email.get(a.get("by"))
            soma(f"u:{uid}" if uid else None)
    elif ind in ("comissao_servicos", "comissao_produtos"):
        for r in await _commission_rows(ini=ini, fim=fim):
            bid = str(r.get("barber_id") or "")
            k = f"u:{bid[9:]}" if bid.startswith("vendedor:") else f"b:{bid}"
            v = round(float(r.get(ind) or 0), 2)
            if bid and v: out[k] = round(out.get(k, 0) + v, 2)
    return out


def _meta_nome(m: dict) -> str:
    ind = METAS_INDICADORES.get(m.get("indicador"), {}).get("nome", "Meta")
    return (m.get("nome") or "").strip() or (f"{ind} · {m['servico']}" if m.get("servico") else ind)


async def _metas_progresso(metas: list, ref) -> list:
    pessoas = await _metas_pessoas()
    P = {p["key"]: p for p in pessoas}
    U = _metas_unidades()
    cache: dict = {}
    # a meta de uma pessoa substitui a do cargo (mesmo indicador, serviço e período) para ela
    indiv = {(m.get("pessoa"), m["indicador"], _norm(m.get("servico") or ""), m["periodo"])
             for m in metas if m.get("alvo") == "pessoa" and m.get("ativa", True)}
    out = []
    for m in metas:
        ini, fim = _periodo_bounds(m["periodo"], ref)
        ck = (m["indicador"], _norm(m.get("servico") or ""), ini, fim)
        if ck not in cache: cache[ck] = await _metas_contar(m["indicador"], m.get("servico"), ini, fim)
        cont = cache[ck]
        para = METAS_INDICADORES[m["indicador"]]["para"]
        uids = _meta_uids(m, U)
        base = {**m, "titulo": _meta_nome(m), "ini": ini, "fim": fim, "unit_ids": uids,
                "unit_name": ", ".join(U[u].name for u in uids) if uids else None,
                "formato": METAS_INDICADORES[m["indicador"]].get("formato", "num")}
        if m["alvo"] == "unidade":
            membros = [p for p in pessoas if (not uids or p["unit_id"] in uids) and p["papel"] in para]
        elif m["alvo"] == "pessoa":
            membros = [P[m["pessoa"]]] if m.get("pessoa") in P else []
        else:
            papel = "barbeiro" if m["alvo"] == "barbeiros" else "recepcionista"
            membros = [p for p in pessoas if p["papel"] == papel and (not uids or p["unit_id"] in uids)
                       and (p["key"], m["indicador"], _norm(m.get("servico") or ""), m["periodo"]) not in indiv]
        if m["indicador"] == "fichas": membros = [p for p in membros if not p.get("dono")]
        linhas = [{"key": p["key"], "name": p["name"], "papel": p["papel"], "unit_id": p.get("unit_id"), "unit_name": p.get("unit_name"),
                   "photo": p.get("photo"), "valor": cont.get(p["key"], 0)} for p in membros]
        linhas.sort(key=lambda x: (-x["valor"], x["name"] or ""))
        if m["alvo"] == "unidade":
            por_un = {}
            for x in linhas:
                g = por_un.setdefault(x.get("unit_id") or "", {"unit_id": x.get("unit_id"), "unit_name": x.get("unit_name") or "Sem unidade", "valor": 0})
                g["valor"] = round(g["valor"] + x["valor"], 2)
            out.append({**base, "coletiva": True, "valor": round(sum(x["valor"] for x in linhas), 2), "pessoas": linhas,
                        "por_unidade": sorted(por_un.values(), key=lambda g: g["unit_name"])})
        else:
            out.append({**base, "coletiva": False, "pessoas": linhas})
    return out


class MetaIn(BaseModel):
    nome: Optional[str] = None
    indicador: str
    servico: Optional[str] = None
    periodo: str = "mes"
    alvo: str                          # pessoa | barbeiros | recepcionistas | unidade
    pessoa: Optional[str] = None       # b:<barbeiro> | u:<recepcionista>
    unit_id: Optional[str] = None      # (antigo) uma unidade só
    unit_ids: List[str] = []           # unidades da meta: uma, várias ou nenhuma (= geral, todas)
    quantidade: float
    ativa: bool = True


async def _meta_valida(d: dict) -> dict:
    ind = _metas_inds().get(d.get("indicador"))
    if not ind: raise HTTPException(400, "Escolha o que a meta vai medir")
    if d.get("periodo") not in METAS_PERIODOS: raise HTTPException(400, "Escolha o período da meta")
    if d.get("indicador") == "servico":
        if not (d.get("servico") or "").strip(): raise HTTPException(400, "Escolha o serviço da meta")
    else:
        d["servico"] = None
    if d.get("alvo") not in METAS_ALVOS: raise HTTPException(400, "Escolha para quem é a meta")
    if d["alvo"] == "pessoa":
        p = next((x for x in await _metas_pessoas() if x["key"] == d.get("pessoa")), None)
        if not p: raise HTTPException(400, "Escolha a pessoa")
        if p["papel"] not in ind["para"]: raise HTTPException(400, f"{ind['nome']} não vale para {p['papel']}")
        d["unit_id"] = None; d["unit_ids"] = []
    else:
        d["pessoa"] = None
        U = _metas_unidades()
        uids = list(dict.fromkeys(list(d.get("unit_ids") or []) + ([d["unit_id"]] if d.get("unit_id") else [])))
        if any(u not in U for u in uids): raise HTTPException(400, "Unidade inválida")
        if len(uids) == len(U): uids = []   # todas marcadas = geral
        d["unit_ids"] = uids
        d["unit_id"] = uids[0] if len(uids) == 1 else None
        if d["alvo"] == "barbeiros" and "barbeiro" not in ind["para"]: raise HTTPException(400, f"{ind['nome']} não vale para barbeiros")
        if d["alvo"] == "recepcionistas" and "recepcionista" not in ind["para"]:
            raise HTTPException(400, f"{ind['nome']} não vale para recepcionistas")
    try:
        q = float(d.get("quantidade") or 0)
    except Exception:
        raise HTTPException(400, "Informe a meta com números")
    if ind.get("formato") == "brl":
        d["quantidade"] = round(q, 2)
    else:
        if q != int(q): raise HTTPException(400, "Use um número inteiro na meta")
        d["quantidade"] = int(q)
    if d["quantidade"] <= 0: raise HTTPException(400, "Informe a quantidade da meta")
    d["nome"] = (d.get("nome") or "").strip() or None
    return d


async def _metas_migrar():
    """Metas fixas antigas (atendimentos por dia/mês e fichas por quinzena) viram metas personalizadas iguais."""
    antigo = await db.settings.find_one({"id": "metas"}, {"_id": 0})
    if not antigo or not await _claim("metas_personalizadas_v84"): return
    mapa = {"dia": ("atendimentos", "dia"), "mes": ("atendimentos", "mes"), "fichas_quinzena": ("fichas", "quinzena")}
    padrao = antigo.get("padrao") or {}
    for k, (ind, per) in mapa.items():
        try: q = int(padrao.get(k) or 0)
        except Exception: q = 0
        if q > 0:
            await db.metas_equipe.insert_one({"id": str(uuid.uuid4()), "indicador": ind, "servico": None, "periodo": per,
                                              "alvo": "barbeiros", "pessoa": None, "unit_id": None, "quantidade": q,
                                              "nome": None, "ativa": True, "created_at": now_iso(), "origem": "metas fixas"})
        for bid, v in (antigo.get("barbeiros") or {}).items():
            try: qb = int((v or {}).get(k) or 0)
            except Exception: qb = 0
            if qb > 0 and qb != q:
                await db.metas_equipe.insert_one({"id": str(uuid.uuid4()), "indicador": ind, "servico": None, "periodo": per,
                                                  "alvo": "pessoa", "pessoa": f"b:{bid}", "unit_id": None, "quantidade": qb,
                                                  "nome": None, "ativa": True, "created_at": now_iso(), "origem": "metas fixas"})


@api.get("/metas")
async def metas_painel(ref: Optional[str] = None, master: dict = Depends(require_master)):
    await _metas_migrar()
    d = _metas_ref(ref)
    metas = await db.metas_equipe.find({}, {"_id": 0}).sort("created_at", 1).to_list(500)
    U = _metas_unidades()
    servicos = [s.get("name") for s in await db.services.find({}, {"_id": 0, "name": 1}).sort("name", 1).to_list(200) if s.get("name")]
    pessoas = [{k: p.get(k) for k in ("key", "name", "papel", "unit_id", "unit_name")} for p in await _metas_pessoas()]
    ativas = [m for m in metas if m.get("ativa", True)]
    prog = {m["id"]: m for m in await _metas_progresso(ativas, d)}
    visao = ((await db.settings.find_one({"id": "metas_visao"}, {"_id": 0})) or {}).get("visao") or "geral"
    return {"ref": d.isoformat(), "indicadores": _metas_inds(), "periodos": METAS_PERIODOS, "visao": visao,
            "unidades": [{"id": k, "name": u.name} for k, u in U.items()], "servicos": servicos, "pessoas": pessoas,
            "metas": [prog.get(m["id"]) or {**m, "titulo": _meta_nome(m), "pessoas": []} for m in metas]}


class MetasVisaoIn(BaseModel):
    visao: str   # geral | unidade


@api.put("/metas/visao")
async def metas_visao(data: MetasVisaoIn, master: dict = Depends(require_master)):
    """O dono escolhe se o andamento das metas aparece no geral ou separado por unidade."""
    if data.visao not in ("geral", "unidade"): raise HTTPException(400, "Escolha geral ou por unidade")
    await db.settings.update_one({"id": "metas_visao"}, {"$set": {"id": "metas_visao", "visao": data.visao, "updated_at": now_iso()}}, upsert=True)
    return {"visao": data.visao}


@api.post("/metas/item")
async def metas_criar(data: MetaIn, master: dict = Depends(require_master)):
    d = await _meta_valida(data.model_dump())
    d.update({"id": str(uuid.uuid4()), "created_at": now_iso(), "created_by": master.get("name")})
    await db.metas_equipe.insert_one(d); d.pop("_id", None)
    await audit(master, "meta_criada", {"target": _meta_nome(d), "quantidade": d["quantidade"], "periodo": d["periodo"], "alvo": d["alvo"]})
    return d


@api.put("/metas/item/{mid}")
async def metas_editar(mid: str, data: MetaIn, master: dict = Depends(require_master)):
    if not await db.metas_equipe.find_one({"id": mid}, {"_id": 1}): raise HTTPException(404, "Meta não encontrada")
    d = await _meta_valida(data.model_dump())
    d["updated_at"] = now_iso()
    await db.metas_equipe.update_one({"id": mid}, {"$set": d})
    await audit(master, "meta_editada", {"target": _meta_nome(d), "quantidade": d["quantidade"]})
    return await db.metas_equipe.find_one({"id": mid}, {"_id": 0})


@api.delete("/metas/item/{mid}")
async def metas_excluir(mid: str, master: dict = Depends(require_master)):
    m = await db.metas_equipe.find_one({"id": mid}, {"_id": 0})
    if not m: raise HTTPException(404, "Meta não encontrada")
    await db.metas_equipe.delete_one({"id": mid})
    await audit(master, "meta_excluida", {"target": _meta_nome(m), "snapshot": m})
    return {"ok": True}


@api.get("/metas/minha")
async def metas_minha(ref: Optional[str] = None, user: dict = Depends(get_current_user)):
    """Metas do próprio barbeiro ou recepcionista: só os números dele (e o total da unidade nas coletivas)."""
    if user.get("role") not in ("barbeiro", "recepcionista", "master", "admin"): raise HTTPException(403, "Acesso restrito")
    await _metas_migrar()
    d = _metas_ref(ref)
    b = await db.barbers.find_one({"user_id": user["id"]}, {"_id": 0, "id": 1})
    chave = f"b:{b['id']}" if b else f"u:{user['id']}"
    eu = next((p for p in await _metas_pessoas() if p["key"] == chave), None)
    ativas = await db.metas_equipe.find({"ativa": {"$ne": False}}, {"_id": 0}).sort("created_at", 1).to_list(500)
    minhas = []
    for m in await _metas_progresso(ativas, d):
        linha = next((x for x in m["pessoas"] if x["key"] == chave), None)
        if not linha: continue
        item = {k: m.get(k) for k in ("id", "titulo", "indicador", "servico", "periodo", "ini", "fim", "quantidade", "coletiva", "unit_name", "formato")}
        item["ajuda"] = METAS_INDICADORES[m["indicador"]]["ajuda"]
        if m["coletiva"]:
            item.update({"valor": m["valor"], "meu": linha["valor"], "participantes": len(m["pessoas"])})
        else:
            item["valor"] = linha["valor"]
        minhas.append(item)
    return {"ref": d.isoformat(), "pessoa": eu, "periodos": METAS_PERIODOS, "metas": minhas}



# ---------------- Fichas: escopo e marca do PDF ----------------
# Resultado sempre geral: todas as unidades que o dono cadastrou, somadas, com um único valor da ficha.
FICHAS_INICIO = ""
FICHAS_ESCOPO_ESPECIAL: dict = {}


async def FECHAMENTO_MARCA() -> tuple:
    """Nome, cor e logo do PDF: os que o dono cadastrou em Painel > Marca e regras."""
    t = T.TENANT or {}
    return (t.get("name") or T.EMAIL_FROM_NAME or "Barbearia"), (t.get("accent") or "#C7CAD0"), (t.get("logo") or "")


# =====================================================================
# ---------------- Fechamento da quinzena (PDF para os barbeiros) -----
# Entradas: comissão de serviços + comissão de produtos + repasse das fichas.
# Saídas: vales / adiantamentos. Total a receber = entradas − saídas.
# Dias trabalhados = dias com atendimento finalizado; os demais dias de
# segunda a sábado do período (até hoje) contam como folga.
# =====================================================================
DIAS_SEMANA = ["seg", "ter", "qua", "qui", "sex", "sáb", "dom"]


def _fichas_escopo(month: str, q: int) -> dict:
    """Período e unidades que entram nas fichas e no fechamento da quinzena."""
    U = _metas_unidades()
    ini, fim = _quinzena(month, q)
    if FICHAS_INICIO and fim < FICHAS_INICIO:
        raise HTTPException(400, f"O sistema de fichas começou em {FICHAS_INICIO[8:10]}/{FICHAS_INICIO[5:7]}/{FICHAS_INICIO[:4]}")
    if FICHAS_INICIO and ini < FICHAS_INICIO: ini = FICHAS_INICIO
    unit_ids = [u for u in (FICHAS_ESCOPO_ESPECIAL.get(f"{month}-{q}") or []) if u in U] or None
    if unit_ids:
        nota = f"Nesta quinzena as fichas valem só para a unidade {', '.join(U[u].name for u in unit_ids)}."
    else:
        nota = "Resultado geral: todas as unidades somadas, com um único valor da ficha."
    return {"inicio": ini, "fim": fim, "unit_ids": unit_ids, "nota": nota}


def _in_units(unit_ids, rec_unit, barber: Optional[dict]) -> bool:
    if not unit_ids: return True
    return (rec_unit or (barber or {}).get("unit_id")) in unit_ids


async def _quinzena_detalhe(ini: str, fim: str, barbers: dict, unit_ids=None) -> dict:
    """Movimento de cada barbeiro no período, dia a dia (mesmas fontes da comissão)."""
    rng = {"$gte": ini, "$lte": fim}
    acc = {}

    def row(bid):
        return acc.setdefault(bid, {"dias": {}, "vales": [], "produtos": []})

    def dia(bid, d):
        return row(bid)["dias"].setdefault(d, {"data": d, "atendimentos": 0, "receita": 0.0, "plano": 0, "fichas": 0})

    async for a in db.appointments.find({"date": rng, "status": "completed"}, {"_id": 0}):
        bid = a.get("barber_id")
        if not bid or not a.get("date") or not _in_units(unit_ids, a.get("unit_id"), barbers.get(bid)): continue
        x = dia(bid, a["date"]); x["atendimentos"] += 1; x["receita"] += float(a.get("service_price") or 0)
    async for a in db.queue.find({"date": rng, "status": "done", "barber_id": {"$ne": None}}, {"_id": 0}):
        bid = a.get("barber_id")
        if not a.get("date") or not _in_units(unit_ids, a.get("unit_id"), barbers.get(bid)): continue
        x = dia(bid, a["date"]); x["atendimentos"] += 1; x["receita"] += float(a.get("service_price") or 0)
    async for c in db.comandas.find({"status": {"$in": ["awaiting_payment", "paid"]}, "date": rng}, {"_id": 0}):
        bid = c.get("barber_id")
        if not bid or not c.get("date") or not _in_units(unit_ids, c.get("unit_id"), barbers.get(bid)): continue
        n = sum(1 for i in c.get("items") or [] if i.get("kind") == "service" and i.get("included"))
        if n: dia(bid, c["date"])["plano"] += n
    async for s in db.product_sales.find({"date": rng, "barber_id": {"$ne": None}}, {"_id": 0}):
        bid = s["barber_id"]
        if not _in_units(unit_ids, s.get("unit_id"), barbers.get(bid)): continue
        row(bid)["produtos"].append({"data": s.get("date"), "produto": s.get("item_name"), "qtd": int(s.get("quantity") or 0),
                                     "total": round(float(s.get("total") or 0), 2), "comissao": round(float(s.get("commission") or 0), 2)})
    async for v in db.finance.find({"date": rng, "kind": "expense", "category": VALE_CATEGORY, "barber_id": {"$ne": None}}, {"_id": 0}):
        bid = v["barber_id"]
        if not _in_units(unit_ids, v.get("unit_id"), barbers.get(bid)): continue
        row(bid)["vales"].append({"data": v.get("date"), "descricao": v.get("description"), "valor": round(float(v.get("amount") or 0), 2)})
    return acc


def _dias_uteis(ini: str, fim: str) -> list:
    """Segunda a sábado do período, até hoje (dias que ainda não chegaram não contam como folga)."""
    d0 = datetime.strptime(ini, "%Y-%m-%d").date()
    d1 = min(datetime.strptime(fim, "%Y-%m-%d").date(), today_local())
    out = []
    while d0 <= d1:
        if d0.weekday() != 6: out.append(d0.isoformat())
        d0 += timedelta(days=1)
    return out


async def _fechamento(month: str, q: int, barber_id: Optional[str] = None) -> dict:
    if q not in (1, 2): raise HTTPException(400, "Quinzena inválida")
    try:
        datetime.strptime(month, "%Y-%m")
    except Exception:
        raise HTTPException(400, "Mês inválido")
    U = _metas_unidades()
    esc = _fichas_escopo(month, q)
    ini, fim, unit_ids = esc["inicio"], esc["fim"], esc["unit_ids"]
    cfg = await _repasse_cfg()
    barbers = {b["id"]: b for b in await db.barbers.find({}, {"_id": 0}).to_list(500)}
    acc_f = await _fichas_periodo(ini, fim, cfg, barbers, unit_ids=unit_ids)
    assinantes = await db.subscriptions.count_documents({"status": "regular"})
    rep = _repasse_montar(month, q, ini, fim, cfg, barbers, acc_f, assinantes)
    det = await _quinzena_detalhe(ini, fim, barbers, unit_ids)
    com = {r["barber_id"]: r for r in await _commission_rows(ini=ini, fim=fim, unit_ids=unit_ids)}
    fichas = {r["barber_id"]: r for r in rep["barbeiros"]}
    uteis = _dias_uteis(ini, fim)

    ids = set(det) | set(fichas) | {k for k in com if not str(k).startswith("vendedor:")}
    for bid, b in barbers.items():   # quem é das unidades do fechamento aparece mesmo sem movimento
        if b.get("active") is False: continue
        if not unit_ids or b.get("unit_id") in unit_ids: ids.add(bid)

    rows = []
    for bid in ids:
        if bid not in barbers: continue
        b = barbers[bid]; c = com.get(bid) or {}; f = fichas.get(bid) or {}
        a = det.get(bid) or {"dias": {}, "vales": [], "produtos": []}
        for d, n in (f.get("por_dia") or {}).items():
            a["dias"].setdefault(d, {"data": d, "atendimentos": 0, "receita": 0.0, "plano": 0, "fichas": 0})["fichas"] += n
        dias = sorted(a["dias"].values(), key=lambda x: x["data"])
        for x in dias: x["receita"] = round(x["receita"], 2)
        trabalhados = [x["data"] for x in dias if x["atendimentos"] or x["plano"] or x["fichas"]]
        ja = set(trabalhados)
        folgas = [d for d in uteis if d not in ja]
        com_serv = round(float(c.get("comissao_servicos") or 0), 2)
        com_prod = round(float(c.get("comissao_produtos") or 0), 2)
        repasse = round(float(f.get("repasse") or 0), 2)
        vales = round(sum(v["valor"] for v in a["vales"]), 2)
        entradas = round(com_serv + com_prod + repasse, 2)
        rows.append({
            "barber_id": bid, "barber_name": b.get("name"), "photo": b.get("photo"), "dono": bool(b.get("dono")),
            "unit_name": U[b["unit_id"]].name if b.get("unit_id") in U else None,
            "commission_pct": float(b.get("commission_pct", 40.0)),
            "dias_trabalhados": len(trabalhados), "datas_trabalhadas": trabalhados,
            "folgas": len(folgas), "datas_folga": folgas,
            "atendimentos": int(c.get("atendimentos") or 0), "atend_plano": int(c.get("atend_plano") or 0),
            "receita_servicos": round(float(c.get("receita") or 0), 2),
            "produtos_qtd": int(c.get("produtos_qtd") or 0), "produtos_receita": round(float(c.get("produtos_receita") or 0), 2),
            "comissao_servicos": com_serv, "comissao_produtos": com_prod,
            "fichas": int(f.get("fichas") or 0), "fichas_por_servico": f.get("por_servico") or {},
            "repasse_fichas": repasse, "entradas": entradas, "vales": vales, "saidas": vales,
            "total": round(entradas - vales, 2),
            "dias": dias, "lista_vales": sorted(a["vales"], key=lambda v: v["data"] or ""),
            "lista_produtos": sorted(a["produtos"], key=lambda v: v["data"] or "")})
    rows.sort(key=lambda r: (r["unit_name"] or "", r["barber_name"] or ""))
    if barber_id:
        rows = [r for r in rows if r["barber_id"] == barber_id]
        if not rows: raise HTTPException(404, "Barbeiro sem fechamento nesta quinzena")
    tot = {k: round(sum(r[k] for r in rows), 2) for k in
           ("comissao_servicos", "comissao_produtos", "repasse_fichas", "entradas", "vales", "total", "fichas")}
    return {"month": month, "quinzena": q, "inicio": ini, "fim": fim, "nota": esc["nota"],
            "unidades": [U[u].name for u in unit_ids] if unit_ids else [u.name for u in U.values()],
            "geral": not unit_ids, "dias_uteis": len(uteis),
            "fundo": rep["fundo"], "total_fichas": rep["total_fichas"], "valor_ficha": rep["valor_ficha"],
            "fund_mode": cfg["fund_mode"], "barbeiros": rows, "totais": tot}


@api.get("/repasse/fechamento")
async def repasse_fechamento(month: Optional[str] = None, q: int = 1, master: dict = Depends(require_master)):
    """Fechamento da quinzena de cada barbeiro: entradas, saídas, vales, fichas, valor da ficha e dias trabalhados."""
    return await _fechamento(month or today_local().strftime("%Y-%m"), q)


def _brl(v) -> str:
    return f"R$ {float(v or 0):,.2f}".replace(",", "X").replace(".", ",").replace("X", ".")


def _dbr(d: Optional[str]) -> str:
    return f"{d[8:10]}/{d[5:7]}" if d and len(d) >= 10 else (d or "-")


async def _marca_pdf() -> dict:
    """Nome, cor e logo da barbearia para o PDF (sem logo se não der para carregar)."""
    import base64
    nome, cor, logo = await FECHAMENTO_MARCA()
    dados = None
    try:
        if logo.startswith("data:image/"):
            dados = base64.b64decode(logo.split(",", 1)[1])
        elif logo.startswith("https://"):
            async with httpx.AsyncClient(timeout=6, follow_redirects=True) as cli:
                r = await cli.get(logo)
                if r.status_code == 200: dados = r.content
        elif logo:
            dados = Path(logo).read_bytes()
    except Exception as e:  # a logo é enfeite: o PDF sai mesmo sem ela
        logger.warning(f"PDF fechamento: logo não carregou ({e})")
    if not re.fullmatch(r"#[0-9a-fA-F]{6}", cor or ""): cor = "#D4AF37"
    return {"nome": nome, "cor": cor, "logo": dados}


def _fechamento_pdf(f: dict, marca: dict) -> bytes:
    import io
    from reportlab.lib import colors
    from reportlab.lib.pagesizes import A4
    from reportlab.lib.styles import getSampleStyleSheet, ParagraphStyle
    from reportlab.lib.units import mm
    from reportlab.platypus import SimpleDocTemplate, Paragraph, Spacer, Table, TableStyle, PageBreak, KeepTogether

    loja = marca["nome"]
    hx = marca["cor"].lstrip("#"); rgb = [int(hx[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    lum = 0.2126 * rgb[0] + 0.7152 * rgb[1] + 0.0722 * rgb[2]
    MARCA = colors.Color(*rgb)                                            # cor da barbearia
    SOBRE = colors.black if lum > 0.55 else colors.white                  # texto legível sobre a cor
    FORTE = colors.Color(*[c * 0.6 for c in rgb]) if lum > 0.55 else MARCA  # versão legível sobre o branco
    CLARA = colors.Color(*[c * 0.25 + 0.75 for c in rgb])                 # fundo das linhas de total
    LIGHT = colors.Color(*[c * 0.08 + 0.92 for c in rgb])                 # linhas alternadas

    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4, leftMargin=14 * mm, rightMargin=14 * mm, topMargin=14 * mm, bottomMargin=14 * mm,
                            title=f"Fechamento {f['quinzena']}ª quinzena {f['month'][5:7]}/{f['month'][:4]}", author=loja)
    ss = getSampleStyleSheet()
    h1 = ParagraphStyle("h1", parent=ss["Title"], fontSize=17, spaceAfter=2, alignment=0, leading=20)
    h2 = ParagraphStyle("h2", parent=ss["Heading2"], fontSize=12.5, spaceBefore=8, spaceAfter=4)
    p = ParagraphStyle("p", parent=ss["BodyText"], fontSize=9, leading=12)
    small = ParagraphStyle("s", parent=p, fontSize=8, textColor=colors.HexColor("#555555"))

    logo = None
    if marca.get("logo"):
        try:
            from reportlab.lib.utils import ImageReader
            from reportlab.platypus import Image as RLImage
            w, h = ImageReader(io.BytesIO(marca["logo"])).getSize()

            def logo(alt):  # mantém a proporção, no máximo 60 mm de largura
                larg = min(alt * w / h, 60 * mm)
                return RLImage(io.BytesIO(marca["logo"]), width=larg, height=larg * h / w)
            logo.largura = lambda alt: min(alt * w / h, 60 * mm)
        except Exception as e:
            logger.warning(f"PDF fechamento: logo inválida ({e})")
            logo = None

    def topo(titulo, sub, alt=16 * mm):
        """Cabeçalho escuro como o site (as logos são feitas para fundo escuro), com a faixa na cor da barbearia."""
        txt = [Paragraph(titulo, ParagraphStyle("ht", parent=h1, textColor=colors.white)),
               Paragraph(sub, ParagraphStyle("hs", parent=p, textColor=colors.HexColor("#C9CBD0")))]
        t = Table([[logo(alt), txt]] if logo else [[txt]], colWidths=[logo.largura(alt) + 10 * mm, None] if logo else [None])
        t.setStyle(TableStyle([("VALIGN", (0, 0), (-1, -1), "MIDDLE"), ("BACKGROUND", (0, 0), (-1, -1), colors.HexColor("#141518")),
                               ("LEFTPADDING", (0, 0), (-1, -1), 8), ("TOPPADDING", (0, 0), (-1, -1), 7),
                               ("BOTTOMPADDING", (0, 0), (-1, -1), 7), ("LINEBELOW", (0, 0), (-1, -1), 3, MARCA)]))
        return t

    def tabela(data, widths, total_row=False, align_right_from=1):
        t = Table(data, colWidths=widths, repeatRows=1)
        st = [("BACKGROUND", (0, 0), (-1, 0), MARCA), ("TEXTCOLOR", (0, 0), (-1, 0), SOBRE),
              ("FONTNAME", (0, 0), (-1, 0), "Helvetica-Bold"), ("FONTSIZE", (0, 0), (-1, -1), 8),
              ("ALIGN", (align_right_from, 0), (-1, -1), "RIGHT"), ("VALIGN", (0, 0), (-1, -1), "MIDDLE"),
              ("GRID", (0, 0), (-1, -1), 0.25, colors.HexColor("#CCCCCC")),
              ("ROWBACKGROUNDS", (0, 1), (-1, -1), [colors.white, LIGHT]),
              ("TOPPADDING", (0, 0), (-1, -1), 3), ("BOTTOMPADDING", (0, 0), (-1, -1), 3)]
        if total_row:
            st += [("FONTNAME", (0, -1), (-1, -1), "Helvetica-Bold"), ("BACKGROUND", (0, -1), (-1, -1), CLARA)]
        t.setStyle(TableStyle(st)); return t

    sem = lambda d: DIAS_SEMANA[datetime.strptime(d, "%Y-%m-%d").weekday()]
    periodo = f"{_dbr(f['inicio'])} a {_dbr(f['fim'])}/{f['month'][:4]}"
    cab = f"{loja} · Fechamento da {f['quinzena']}ª quinzena · {periodo}"
    fundo_txt = "valor fixo por quinzena" if f.get("fund_mode") == "fixo" else "por assinante em dia (metade do mês)"
    el = []

    # ---- Página 1: resumo da equipe
    el += [topo(f"Fechamento da {f['quinzena']}ª quinzena", f"{loja} · {periodo} · Unidades: {', '.join(f['unidades'])}"),
           Spacer(1, 4), Paragraph(f.get("nota") or "", small), Spacer(1, 6)]
    el.append(tabela([["Fundo das fichas", "Fichas da equipe", "Valor da ficha", "Dias úteis no período"],
                      [_brl(f["fundo"]), str(f["total_fichas"]), _brl(f["valor_ficha"]), str(f["dias_uteis"])]],
                     [45 * mm] * 4, align_right_from=0))
    el += [Paragraph(f"Valor da ficha = fundo ({fundo_txt}) ÷ total de fichas da equipe.", small), Spacer(1, 8)]
    data = [["Barbeiro", "Unidade", "Dias", "Folgas", "Com. serv.", "Com. prod.", "Fichas", "Repasse", "Vales", "A receber"]]
    for r in f["barbeiros"]:
        data.append([r["barber_name"], r["unit_name"] or "-", str(r["dias_trabalhados"]), str(r["folgas"]),
                     _brl(r["comissao_servicos"]), _brl(r["comissao_produtos"]), str(r["fichas"]),
                     _brl(r["repasse_fichas"]), _brl(r["vales"]), _brl(r["total"])])
    t = f["totais"]
    data.append(["Total", "", "", "", _brl(t["comissao_servicos"]), _brl(t["comissao_produtos"]), str(int(t["fichas"])),
                 _brl(t["repasse_fichas"]), _brl(t["vales"]), _brl(t["total"])])
    el.append(tabela(data, [33 * mm, 20 * mm, 12 * mm, 13 * mm, 19 * mm, 18 * mm, 12 * mm, 18 * mm, 17 * mm, 20 * mm], total_row=True, align_right_from=2))
    el.append(Paragraph("Entradas = comissão de serviços + comissão de produtos + repasse das fichas. Saídas = vales/adiantamentos. "
                        "Dias trabalhados = dias com atendimento finalizado; os outros dias de segunda a sábado contam como folga.", small))

    # ---- Uma página por barbeiro (para mandar a cada um)
    for r in f["barbeiros"]:
        el.append(PageBreak())
        el += [topo(r["barber_name"], f"{cab} · Unidade {r['unit_name'] or '-'}", 13 * mm), Spacer(1, 8)]
        calc = [["Cálculo da quinzena", "Valor"],
                [f"(+) Comissão de serviços: {r['commission_pct']:.0f}% de {_brl(r['receita_servicos'])} ({r['atendimentos']} atendimentos)", _brl(r["comissao_servicos"])],
                [f"(+) Comissão de produtos: {r['produtos_qtd']} un. vendidas, {_brl(r['produtos_receita'])}", _brl(r["comissao_produtos"])],
                [f"(+) Fichas: {r['fichas']} × {_brl(f['valor_ficha'])} (valor da ficha)" + (" · dono não entra nas fichas" if r.get("dono") else ""), _brl(r["repasse_fichas"])],
                ["= Total de entradas", _brl(r["entradas"])],
                [f"(−) Saídas: vales / adiantamentos ({len(r['lista_vales'])})", "- " + _brl(r["saidas"])],
                ["= VALOR A RECEBER NA QUINZENA", _brl(r["total"])]]
        tc = tabela(calc, [140 * mm, 42 * mm], total_row=True)
        tc.setStyle(TableStyle([("FONTNAME", (0, 4), (-1, 4), "Helvetica-Bold"), ("FONTSIZE", (0, -1), (-1, -1), 10),
                                ("TEXTCOLOR", (1, -1), (1, -1), FORTE if r["total"] >= 0 else colors.red)]))
        el.append(tc)
        if r["fichas_por_servico"]:
            el.append(Paragraph("Fichas por serviço do plano: " + " · ".join(f"{k}: {v}" for k, v in r["fichas_por_servico"].items()), small))

        el.append(Paragraph(f"Dias trabalhados: {r['dias_trabalhados']} · Folgas: {r['folgas']}", h2))
        fmt = lambda ds: ", ".join(f"{_dbr(d)} ({sem(d)})" for d in ds) or "-"
        el += [Paragraph(f"<b>Trabalhou:</b> {fmt(r['datas_trabalhadas'])}", p),
               Paragraph(f"<b>Folgou (sem atendimento):</b> {fmt(r['datas_folga'])}", p)]

        if r["dias"]:
            el.append(Paragraph("Movimento dia a dia", h2))
            dd = [["Dia", "Atendimentos pagos", "Receita serviços", "Atend. do plano", "Fichas"]]
            for x in r["dias"]:
                dd.append([f"{_dbr(x['data'])} ({sem(x['data'])})", str(x["atendimentos"]), _brl(x["receita"]), str(x["plano"]), str(x["fichas"])])
            dd.append(["Total", str(sum(x["atendimentos"] for x in r["dias"])), _brl(sum(x["receita"] for x in r["dias"])),
                       str(sum(x["plano"] for x in r["dias"])), str(sum(x["fichas"] for x in r["dias"]))])
            el.append(tabela(dd, [40 * mm, 36 * mm, 38 * mm, 36 * mm, 32 * mm], total_row=True))

        if r["lista_vales"]:
            vv = [["Data", "Vale / adiantamento", "Valor"]] + [[_dbr(v["data"]), v["descricao"] or "-", _brl(v["valor"])] for v in r["lista_vales"]]
            vv.append(["Total", "", _brl(r["vales"])])
            el.append(KeepTogether([Paragraph("Vales (saídas)", h2), tabela(vv, [25 * mm, 115 * mm, 42 * mm], total_row=True, align_right_from=2)]))
        if r["lista_produtos"]:
            pp = [["Data", "Produto", "Qtd", "Venda", "Comissão"]] + [[_dbr(v["data"]), v["produto"] or "-", str(v["qtd"]), _brl(v["total"]), _brl(v["comissao"])] for v in r["lista_produtos"]]
            pp.append(["Total", "", str(r["produtos_qtd"]), _brl(r["produtos_receita"]), _brl(r["comissao_produtos"])])
            el.append(KeepTogether([Paragraph("Produtos vendidos", h2), tabela(pp, [25 * mm, 85 * mm, 18 * mm, 27 * mm, 27 * mm], total_row=True, align_right_from=2)]))
        el += [Spacer(1, 14), Paragraph("Conferido por: ______________________________    Barbeiro: ______________________________", p)]

    def rodape(c, d):
        c.saveState(); c.setFillColor(MARCA); c.rect(0, A4[1] - 4 * mm, A4[0], 4 * mm, stroke=0, fill=1)
        c.setFont("Helvetica", 7); c.setFillColor(colors.HexColor("#777777"))
        c.drawString(14 * mm, 8 * mm, cab)
        c.drawRightString(A4[0] - 14 * mm, 8 * mm, f"Página {d.page} · gerado em {datetime.now(_TZ).strftime('%d/%m/%Y %H:%M')}")
        c.restoreState()

    doc.build(el, onFirstPage=rodape, onLaterPages=rodape)
    return buf.getvalue()


@api.get("/repasse/fechamento.pdf")
async def repasse_fechamento_pdf(month: Optional[str] = None, q: int = 1, barber_id: Optional[str] = None,
                                 master: dict = Depends(require_master)):
    """PDF do fechamento: resumo da equipe + uma página por barbeiro (ou só um, com barber_id)."""
    from fastapi.responses import Response as FastResponse
    month = month or today_local().strftime("%Y-%m")
    f = await _fechamento(month, q, barber_id)
    marca = await _marca_pdf()
    try:
        pdf = _fechamento_pdf(f, marca)
    except ImportError:
        raise HTTPException(500, "Gerador de PDF não instalado no servidor (reportlab). Publique a atualização de novo.")
    nome = f"fechamento-{month}-q{q}" + (f"-{_norm(f['barbeiros'][0]['barber_name']).replace(' ', '-')}" if barber_id else "") + ".pdf"
    return FastResponse(pdf, media_type="application/pdf", headers={"Content-Disposition": f'attachment; filename="{nome}"'})



app.include_router(api)


@app.get("/health")
async def health():
    return {"status": "ok"}


# ----- Site (React) servido pelo próprio sistema: um único serviço, mesmo domínio -----
from fastapi.middleware.gzip import GZipMiddleware
from fastapi.responses import FileResponse

app.add_middleware(GZipMiddleware, minimum_size=1024)
STATIC_DIR = Path(os.environ.get("STATIC_DIR") or (ROOT_DIR / "static_site")).resolve()

if (STATIC_DIR / "index.html").is_file():
    @app.get("/{full_path:path}", include_in_schema=False)
    async def site(full_path: str):
        if full_path.startswith("api/") or full_path == "api":
            raise HTTPException(404, "Não encontrado")
        if full_path:
            f = (STATIC_DIR / full_path).resolve()
            if f.is_file() and STATIC_DIR in f.parents:
                cache = "public, max-age=31536000, immutable" if full_path.startswith("static/") else "public, max-age=3600"
                return FileResponse(f, headers={"Cache-Control": cache})
        if full_path.rstrip("/") == "tv":   # TV do chamador: instala como app próprio, abrindo direto no chamador
            html = (STATIC_DIR / "index.html").read_text(encoding="utf-8")
            html = (html.replace('href="/manifest.json?v=1"', 'href="/manifest-tv.json?v=1"')
                        .replace('content="GestorBarber" />', 'content="Chamador" />'))
            return Response(html, media_type="text/html", headers={"Cache-Control": "no-cache"})
        return FileResponse(STATIC_DIR / "index.html", headers={"Cache-Control": "no-cache"})

# CORS: o site e a API estão no mesmo endereço, então só o próprio site (SITE_URL) e os endereços extras de
# CORS_ORIGINS podem chamar a API com o login de quem está navegando. Antes era "*", o que deixava outro site
# qualquer ler dados de quem estivesse logado.
_CORS = [o.strip().rstrip("/") for o in ([T.SITE_URL] + (os.environ.get("CORS_ORIGINS") or "").split(",")) if o and o.strip() and o.strip() != "*"]
app.add_middleware(
    CORSMiddleware,
    allow_credentials=True,
    allow_origins=_CORS,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ---------------- Seeding ----------------
async def seed():
    await db.users.create_index("email", unique=True)
    await db.services.create_index("id", unique=True)
    await db.barbers.create_index("id", unique=True)
    await db.appointments.create_index("id", unique=True)
    await db.appointments.create_index([("barber_id", 1), ("date", 1), ("time", 1)])
    await db.queue.create_index("id", unique=True)
    await db.finance.create_index("id", unique=True)
    await db.inventory.create_index("id", unique=True)
    # Estoque por unidade: saldo antigo (sem unidade) vai para a primeira unidade
    async for it in db.inventory.find({"stock": {"$exists": False}}, {"_id": 0}):
        q = int(it.get("quantity") or 0)
        await db.inventory.update_one({"id": it["id"]}, {"$set": {
            "stock": {u: (q if u == T.UNITS[0].id else 0) for u in T.UNIT_INDEX}, "legacy_quantity": q}})
    await db.payment_transactions.create_index("session_id", unique=True)

    # Senha inicial SÓ é usada para criar a conta do dono quando ela ainda não existe.
    initial_pwd = os.environ.get("ADMIN_PASSWORD") or secrets.token_urlsafe(12)
    await db.users.update_many({"role": "admin"}, {"$set": {"role": "master"}})
    await db.users.update_many({"role": "client"}, {"$set": {"role": "cliente"}})
    for mem in T.MASTER_EMAILS:
        existing = await db.users.find_one({"email": mem})
        if not existing:
            await db.users.insert_one({
                "id": str(uuid.uuid4()), "email": mem,
                "name": os.environ.get("ADMIN_NAME", "Dono") if mem == T.ADMIN_EMAIL else "Suporte GestorBarber",
                "password_hash": hash_password(initial_pwd), "role": "master", "must_change_password": True,
                "phone": None, "created_at": now_iso()})
            logger.warning(f"Conta master criada para {mem}. Defina ADMIN_PASSWORD no .env; a troca de senha é pedida no 1º acesso.")
        elif existing.get("role") != "master":
            await db.users.update_one({"email": mem}, {"$set": {"role": "master"}})

    # Services (overwrite names + attach lookup_keys for prepay)
    seed_svcs = [dict(name=n, description=d, duration_min=m, price=p, lookup_key=None, image=None, category=c)
                 for c, lst in (("principal", MAIN_SERVICES), ("extra", NEW_SERVICES)) for n, d, m, p in lst]
    if await db.services.count_documents({}) == 0:
        for s in seed_svcs:
            await db.services.insert_one(Service(**s).model_dump())

    # Seed inventory sample if empty
    if await db.inventory.count_documents({}) == 0:
        samples = estoque_padrao() if VZ else [
            {"name": "Pomada Modeladora 100g", "category": "revenda", "quantity": 24, "min_qty": 5, "unit_cost": 18.0, "sale_price": 45.0},
            {"name": "Shampoo Masculino 250ml", "category": "revenda", "quantity": 18, "min_qty": 5, "unit_cost": 22.0, "sale_price": 55.0},
            {"name": "Óleo para Barba 30ml", "category": "revenda", "quantity": 10, "min_qty": 4, "unit_cost": 25.0, "sale_price": 60.0},
            {"name": "Lâminas descartáveis (cx)", "category": "uso", "quantity": 6, "min_qty": 3, "unit_cost": 30.0, "sale_price": 0.0},
            {"name": "Pente de madeira", "category": "uso", "quantity": 12, "min_qty": 2, "unit_cost": 6.0, "sale_price": 0.0},
            {"name": "Toalha de algodão", "category": "uso", "quantity": 20, "min_qty": 10, "unit_cost": 12.0, "sale_price": 0.0},
            {"name": "Papel higiênico (fardo)", "category": "geral", "quantity": 3, "min_qty": 1, "unit_cost": 35.0, "sale_price": 0.0},
        ]
        for it in samples:
            doc = InventoryItem(**it).model_dump()
            doc["stock"] = {u: (doc["quantity"] if u == T.UNITS[0].id else 0) for u in T.UNIT_INDEX}
            await db.inventory.insert_one(doc)

    # Ensure existing barbers have commission_pct
    await db.barbers.update_many({"commission_pct": {"$exists": False}}, {"$set": {"commission_pct": 40.0}})



@app.on_event("startup")
async def _startup():
    await load_tenant()
    await load_smtp()
    await seed()
    await seed_plans()
    import asyncio
    asyncio.create_task(_billing_loop())
    asyncio.create_task(_tolerancia_loop())
    asyncio.create_task(_gb_trial_purge_loop())


@app.on_event("shutdown")
async def _shutdown():
    client.close()


# Por último = mais de fora: escolhe a barbearia antes de qualquer outra coisa
app.add_middleware(_ShopRouter)
