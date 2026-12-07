#!/usr/bin/env python3
"""
Vitrinezap · gera de uma vez todos os exemplos da galeria (vitrinezap-recife.vercel.app/modelos).

    python3 modelos/gerar-exemplos.py

Lê cada arquivo de modelos/exemplos/, gera o site com o gerar.py e copia para site/modelos/<apelido>/.
Rode depois de mudar um layout (boutique.html, cardapio.html...) ou um exemplo.
"""
import shutil
import subprocess
import sys
from pathlib import Path

AQUI = Path(__file__).resolve().parent
SITE = AQUI.parent / "site" / "modelos"

for arq in sorted((AQUI / "exemplos").glob("*.json")):
    r = subprocess.run([sys.executable, str(AQUI / "gerar.py"), str(arq)], capture_output=True, text=True)
    if r.returncode:
        print(f"ERRO em {arq.name}:{r.stderr}")
        sys.exit(1)
    apelido = next(l.split("/")[2] for l in r.stdout.splitlines() if "modelos/saida/" in l)
    destino = SITE / apelido
    destino.mkdir(parents=True, exist_ok=True)
    shutil.copy(AQUI / "saida" / apelido / "index.html", destino / "index.html")
    print(f"ok  {arq.name:34} -> site/modelos/{apelido}/")
