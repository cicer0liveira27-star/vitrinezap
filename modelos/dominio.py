"""Passa o site de uma cliente para o domínio próprio dela.

Uso: python3 modelos/dominio.py modelos/clientes/thayanycosta.json psithayanycosta.com.br

Rode só depois que o domínio abrir o site com cadeado: o endereço antigo passa a levar ao novo.
Depois: commit, push e publicar na Vercel.
"""
import json, re, sys
from pathlib import Path

RAIZ = Path(__file__).resolve().parent.parent
if len(sys.argv) != 3:
    sys.exit(__doc__)
arq, dom = Path(sys.argv[1]), sys.argv[2].lower()
if not re.fullmatch(r"(?!www\.)[a-z0-9-]+(\.[a-z0-9-]+)+", dom):
    sys.exit("Escreva só o domínio, sem https:// e sem www. Exemplo: psithayanycosta.com.br")
d = json.loads(arq.read_text(encoding="utf-8"))
ap = d["apelido"]
pasta = RAIZ / "site" / "clientes" / ap
mid = (RAIZ / "site" / "middleware.js").read_text(encoding="utf-8")
if not any(dom.startswith(n + ".") for n, a in re.findall(r"\(www\\\.\)\?([a-z0-9-]+)\\\.\/, '/clientes/([a-z0-9-]+)'", mid) if a == ap):
    sys.exit(f"O site/middleware.js não reconhece {dom} para {ap}. Ajuste lá, no vercel.json e no comum.js antes.")

velho = f"https://{d['dominio']}/" if d.get("dominio") else f"https://vitrinezap-hub.vercel.app/{ap}/"
novo = f"https://{dom}/"
for f in (pasta / "index.html", pasta / "bio" / "index.html", pasta / "comum.js"):
    t = f.read_text(encoding="utf-8")
    print(f"{f.relative_to(RAIZ)}: {t.count(velho)} endereço(s)")
    t = t.replace('<meta name="robots" content="noindex">', '')  # no domínio próprio, o Google pode achar
    f.write_text(t.replace(velho, novo), encoding="utf-8")

d["dominio"] = dom
arq.write_text(json.dumps(d, ensure_ascii=False, indent=2), encoding="utf-8")
(pasta / "robots.txt").write_text(f"User-agent: *\nDisallow: /painel/\nSitemap: {novo}sitemap.xml\n", encoding="utf-8")
(pasta / "sitemap.xml").write_text(
    '<?xml version="1.0" encoding="UTF-8"?>\n<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">'
    f"<url><loc>{novo}</loc></url><url><loc>{novo}bio/</loc></url></urlset>\n", encoding="utf-8")

# endereço antigo -> novo, só nos endereços públicos da Vitrinezap. fotos/ fica de fora: prévias já enviadas usam a capa.
vj = RAIZ / "site" / "vercel.json"
v = json.loads(vj.read_text(encoding="utf-8"))
hub = [{"type": "host", "value": r"vitrinezap-(?:hub|recife|ivory)\.vercel\.app"}]
regras = []
for base in (f"/{ap}", f"/clientes/{ap}"):
    regras += [{"source": f"{base}/", "has": hub, "destination": novo, "permanent": False},
               {"source": f"{base}/:pagina(bio|painel)/", "has": hub, "destination": novo + ":pagina/", "permanent": False}]
fontes = {r["source"] for r in regras}
v["redirects"] = [r for r in v.get("redirects", []) if r["source"] not in fontes] + regras
vj.write_text(json.dumps(v, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print(f"Pronto: {novo}\nAgora: commit, push e publicar na Vercel.")
