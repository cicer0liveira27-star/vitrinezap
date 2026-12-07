"""Restaura o backup baixado do painel (Equipe -> Backup completo) no banco da VPS.
Uso (feito pelo restaurar.sh): python /restaurar.py /backup.json
"""
import os
import sys

from bson import json_util
from pymongo import MongoClient

path = sys.argv[1]
with open(path, "r", encoding="utf-8") as f:
    data = json_util.loads(f.read())

meta = data.pop("_meta", {})
db = MongoClient(os.environ.get("MONGO_URL", "mongodb://mongo:27017"))[os.environ["DB_NAME"]]
print(f"Backup de {meta.get('exported_at', '?')} (banco de origem: {meta.get('db', '?')})")
total = 0
for name, docs in data.items():
    if not isinstance(docs, list):
        continue
    db[name].drop()
    if docs:
        db[name].insert_many(docs, ordered=False)
    total += len(docs)
    print(f"  {name}: {len(docs)}")
print(f"Pronto: {total} registros restaurados.")
