"""Cria (ou renova) o acesso ao painel de uma loja.

Uso:
    python3 modelos/convite.py modelos/clientes/<apelido>.json

Gera um código de convite novo, grava lojas-api/lojas/<apelido>.json (só com o hash do código)
e mostra a mensagem para mandar à dona. Depois: commit, push e publicar na Vercel.
Rodar de novo gera outro código: serve para quando a dona esquece a senha.
"""
import hashlib, json, secrets, sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
arq = Path(sys.argv[1]) if len(sys.argv) > 1 else None
if not arq or not arq.exists():
    sys.exit("use: python3 modelos/convite.py modelos/clientes/<apelido>.json")
d = json.loads(arq.read_text(encoding="utf-8"))
ap = d["apelido"]
d.setdefault("api", "https://vitrinezaphub.com.br/api")
arq.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding="utf-8")
alf = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
pre = "".join(c for c in ap.upper() if c.isalnum())[:3] or "VZ"
cod = pre + "-" + "-".join("".join(secrets.choice(alf) for _ in range(4)) for _ in range(3))
s = dict(d, conviteHash=hashlib.sha256(cod.encode()).hexdigest())
for destino in (RAIZ / "lojas-api" / "lojas" / f"{ap}.json", RAIZ / "site" / "api" / "_lojas" / f"{ap}.json"):
    if destino.parent.parent.exists():
        destino.parent.mkdir(parents=True, exist_ok=True)
        destino.write_text(json.dumps(s, ensure_ascii=False, indent=1), encoding="utf-8")
painel = f"https://{d['dominio']}/painel/?primeiro=1" if d.get("dominio") else f"https://vitrinezaphub.com.br/{ap}/painel/?primeiro=1" if d.get("tipo") in ("psi", "atleta") else "https://vitrinezaphub.com.br/eje-painel/?primeiro=1" if ap == "ejemodafitness" else f"https://vitrinezaphub.com.br/painel/?primeiro=1&loja={ap}"
oque = "os cupons das parcerias" if d.get("tipo") == "atleta" else "fotos, textos, histórias, cupons e lê as opiniões" if d.get("tipo") == "psi" else "fotos, preços, tamanhos, endereço e liga o pagamento pela InfinitePay"
print(f"""Convite criado para {d['nome']}: {cod}

Mensagem para a dona:
Oi! Seu painel da Vitrinezap está pronto.
1. Abra {painel}
2. Digite o código {cod}, seu e-mail e crie uma senha.
Por lá você muda {oque}.
""")
