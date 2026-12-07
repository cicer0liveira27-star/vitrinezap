"""Diagnóstico rápido do banco (prévia). Uso: cd /app/backend && python diagnostico.py email@exemplo.com"""
import os
import sys
from pathlib import Path

from dotenv import load_dotenv
from pymongo import MongoClient

load_dotenv(Path(__file__).parent / ".env")
db = MongoClient(os.environ["MONGO_URL"])[os.environ["DB_NAME"]]
print("Banco:", os.environ["DB_NAME"])
print("Usuários por papel:", {r["_id"]: r["n"] for r in db.users.aggregate([{"$group": {"_id": "$role", "n": {"$sum": 1}}}])})
for e in sys.argv[1:]:
    u = db.users.find_one({"email": e.lower().strip()}, {"_id": 0, "password_hash": 0})
    print(f"\n== {e}:", "NÃO ENCONTRADO" if not u else {k: u.get(k) for k in ("name", "role", "unit_id", "source", "created_at")})
    if u:
        b = db.barbers.find_one({"user_id": u["id"]}, {"_id": 0, "name": 1})
        print("   perfil de barbeiro ligado:", b)
print("\nBarbeiros:", [(b["name"], b.get("unit_id"), bool(b.get("user_id")), (b.get("bio") or "")[:20]) for b in db.barbers.find({}, {"_id": 0})])
subs = {r["_id"]: r["n"] for r in db.subscriptions.aggregate([{"$group": {"_id": "$status", "n": {"$sum": 1}}}])}
print("Planos por situação:", subs)
print("Planos com pagamento registrado:", db.subscriptions.count_documents({"last_paid_at": {"$exists": True}}))
print("Lançamentos de mensalidade no caixa:", db.finance.count_documents({"category": "Assinatura"}))
for f in db.finance.find({"category": "Assinatura"}, {"_id": 0}).sort("created_at", -1).limit(5):
    print("  ", f.get("date"), f.get("amount"), f.get("method"), f.get("description"))
imp = db.settings.find_one({"id": "import_site_antigo"}, {"_id": 0})
print("Última importação de clientes:", imp)
print("Histórico (últimos 10):")
for a in db.audit_log.find({}, {"_id": 0, "snapshot": 0, "snapshot_antes": 0, "itens": 0}).sort("at", -1).limit(10):
    print("  ", a)
